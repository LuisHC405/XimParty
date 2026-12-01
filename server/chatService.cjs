const ROOM_NAME = /^[a-z0-9-]{1,40}$/;
const MESSAGE_ID = /^[a-f0-9-]{36}$/i;
const MAX_MESSAGES_PER_ROOM = 500;
const MAX_MEDIA_LENGTH = 1_500_000;
const fs = require("node:fs");
const path = require("node:path");

class ChatService {
  constructor({readJson, sendJson}) {
    this.readJson = readJson;
    this.sendJson = sendJson;
    this.rooms = new Map();
    this.filePath = process.env.CHAT_DATA_FILE || "";
    this.load();
  }

  load() {
    if (!this.filePath) return;
    try {
      const storedRooms = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
      for (const [name, stored] of Object.entries(storedRooms)) {
        if (ROOM_NAME.test(name) && stored && Array.isArray(stored.messages)) {
          this.rooms.set(name, {messages: stored.messages.slice(-MAX_MESSAGES_PER_ROOM), events: [], cursor: Number(stored.cursor) || 0});
        }
      }
    } catch (error) {
      if (error.code !== "ENOENT") console.error("Não foi possível carregar o histórico do chat:", error);
    }
  }

  persist() {
    if (!this.filePath) return;
    const storedRooms = Object.fromEntries([...this.rooms].map(([name, room]) => [name, {messages: room.messages, cursor: room.cursor}]));
    const temporaryPath = `${this.filePath}.tmp`;
    fs.mkdirSync(path.dirname(this.filePath), {recursive: true});
    fs.writeFileSync(temporaryPath, JSON.stringify(storedRooms), {mode: 0o600});
    fs.renameSync(temporaryPath, this.filePath);
  }

  roomFor(name) {
    if (!this.rooms.has(name)) this.rooms.set(name, {messages: [], events: [], cursor: 0});
    return this.rooms.get(name);
  }

  publish(room, event) {
    room.events.push({...event, cursor: ++room.cursor});
    if (room.events.length > 2000) room.events.splice(0, room.events.length - 1500);
  }

  async handle(request, response, url) {
    if (request.method === "GET" && url.pathname === "/api/chat/messages") return this.list(response, url);
    if (request.method === "GET" && url.pathname === "/api/chat/poll") return this.poll(response, url);
    if (request.method === "POST" && url.pathname === "/api/chat/messages") return this.create(request, response);
    if (request.method === "POST" && url.pathname === "/api/chat/update") return this.update(request, response);
    if (request.method === "POST" && url.pathname === "/api/chat/delete") return this.delete(request, response);
    return this.sendJson(response, 404, {error: "Rota de mensagens não encontrada."});
  }

  list(response, url) {
    const name = url.searchParams.get("room");
    if (!ROOM_NAME.test(name || "")) return this.sendJson(response, 400, {error: "Sala inválida."});
    const room = this.roomFor(name);
    return this.sendJson(response, 200, {messages: room.messages.slice(-100), cursor: room.cursor});
  }

  poll(response, url) {
    const name = url.searchParams.get("room"), after = Number(url.searchParams.get("after") || 0);
    if (!ROOM_NAME.test(name || "") || !Number.isSafeInteger(after) || after < 0) {
      return this.sendJson(response, 400, {error: "Sala ou cursor inválido."});
    }
    const room = this.roomFor(name);
    return this.sendJson(response, 200, {events: room.events.filter(event => event.cursor > after), cursor: room.cursor});
  }

  async create(request, response) {
    const body = await this.readJson(request);
    if (!ROOM_NAME.test(body.room || "") || typeof body.text !== "string" || body.text.length > 1000
      || typeof body.nick !== "string" || !body.nick.trim() || body.nick.length > 30
      || typeof body.uid !== "string" || body.uid.length > 100) {
      return this.sendJson(response, 400, {error: "Mensagem inválida."});
    }
    let media;
    if (body.media !== undefined) {
      const kind = body.media && body.media.kind;
      const data = body.media && body.media.url;
      if (!['image', 'video'].includes(kind) || typeof data !== "string" || data.length > MAX_MEDIA_LENGTH
        || !data.startsWith(`data:${kind}/`)) return this.sendJson(response, 400, {error: "Anexo inválido ou muito grande."});
      media = {kind, url: data};
    }
    if (!body.text.trim() && !media) return this.sendJson(response, 400, {error: "A mensagem está vazia."});
    const room = this.roomFor(body.room);
    const message = {id: require("node:crypto").randomUUID(), text: body.text.trim(), nick: body.nick.trim(), uid: body.uid, ts: Date.now(), ...(media ? {media} : {})};
    room.messages.push(message);
    if (room.messages.length > MAX_MESSAGES_PER_ROOM) room.messages.splice(0, room.messages.length - MAX_MESSAGES_PER_ROOM);
    this.publish(room, {type: "created", message});
    this.persist();
    return this.sendJson(response, 201, {message});
  }

  async update(request, response) {
    const body = await this.readJson(request);
    const found = this.findMessage(body);
    if (!found) return this.sendJson(response, 404, {error: "Mensagem não encontrada."});
    const {room, message} = found;
    if (body.uid !== message.uid && body.isAdmin !== true) return this.sendJson(response, 403, {error: "Você não pode editar esta mensagem."});
    if (typeof body.text !== "string" || !body.text.trim() || body.text.length > 1000) return this.sendJson(response, 400, {error: "Texto inválido."});
    message.text = body.text.trim();
    message.updatedAt = Date.now();
    this.publish(room, {type: "updated", message});
    this.persist();
    return this.sendJson(response, 200, {message});
  }

  async delete(request, response) {
    const body = await this.readJson(request);
    const found = this.findMessage(body);
    if (!found) return this.sendJson(response, 404, {error: "Mensagem não encontrada."});
    const {room, message} = found;
    if (body.uid !== message.uid && body.isAdmin !== true) return this.sendJson(response, 403, {error: "Você não pode apagar esta mensagem."});
    room.messages = room.messages.filter(current => current.id !== message.id);
    this.publish(room, {type: "deleted", id: message.id});
    this.persist();
    return this.sendJson(response, 200, {ok: true});
  }

  findMessage(body) {
    if (!ROOM_NAME.test(body.room || "") || !MESSAGE_ID.test(body.id || "") || typeof body.uid !== "string") return null;
    const room = this.rooms.get(body.room);
    const message = room && room.messages.find(item => item.id === body.id);
    return room && message ? {room, message} : null;
  }
}

module.exports = {ChatService};

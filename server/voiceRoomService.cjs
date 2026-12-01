const ROOM_NAME = /^[a-z0-9-]{1,40}$/;
const PEER_ID_MAX_LENGTH = 100;

class VoiceRoomService {
  constructor({readJson, safeProfilePhoto, sendJson}) {
    this.readJson = readJson;
    this.safeProfilePhoto = safeProfilePhoto;
    this.sendJson = sendJson;
    this.rooms = new Map();
    this.cleanupTimer = setInterval(() => this.removeStalePeers(), 10_000);
    this.cleanupTimer.unref();
  }

  roomFor(name) {
    if (!this.rooms.has(name)) this.rooms.set(name, {peers: new Map(), replacedPeers: new Set(), events: [], cursor: 0});
    return this.rooms.get(name);
  }

  publish(room, event) {
    room.events.push({...event, id: ++room.cursor});
    if (room.events.length > 2000) room.events.splice(0, room.events.length - 1500);
  }

  findPeer(body) {
    if (typeof body.room !== "string" || !ROOM_NAME.test(body.room)) return null;
    if (typeof body.peerId !== "string" || body.peerId.length > PEER_ID_MAX_LENGTH) return null;
    const room = this.rooms.get(body.room);
    const peer = room && room.peers.get(body.peerId);
    return room && peer ? {room, peer} : null;
  }

  async handle(request, response, url) {
    const route = url.pathname.slice("/api/voice".length);
    if (request.method === "POST" && route === "/join") return this.join(request, response);
    if (request.method === "GET" && route === "/poll") return this.poll(response, url);
    if (request.method === "POST" && route === "/presence") return this.updatePresence(request, response);
    if (request.method === "POST" && route === "/signal") return this.signal(request, response);
    if (request.method === "POST" && route === "/leave") return this.leave(request, response);
    return this.sendJson(response, 404, {error: "Rota de voz não encontrada."});
  }

  async join(request, response) {
    const body = await this.readJson(request);
    if (typeof body.room !== "string" || !ROOM_NAME.test(body.room)
      || typeof body.peerId !== "string" || body.peerId.length > PEER_ID_MAX_LENGTH) {
      return this.sendJson(response, 400, {error: "Sala ou participante inválido."});
    }
    const room = this.roomFor(body.room);
    const userId = typeof body.userId === "string" ? body.userId.slice(0, 100) : "";
    // O mesmo perfil pode tentar entrar novamente após recarregar a página.
    // Remova a sessão anterior para evitar participantes e conexões WebRTC duplicados.
    if (userId) {
      for (const [existingPeerId, existingPeer] of room.peers) {
        if (existingPeer.userId === userId && existingPeerId !== body.peerId) {
          room.peers.delete(existingPeerId);
          room.replacedPeers.add(existingPeerId);
          this.publish(room, {type: "left", peerId: existingPeerId});
          this.publish(room, {type: "replaced", peerId: existingPeerId});
        }
      }
    }
    const peer = {
      peerId: body.peerId,
      userId,
      presence: {
        nick: typeof body.nick === "string" ? body.nick.slice(0, 30) : "Participante",
        photo: this.safeProfilePhoto(body.photo)
      },
      lastSeen: Date.now()
    };
    room.peers.set(peer.peerId, peer);
    const peers = [...room.peers.values()].map(({peerId, userId, presence}) => ({peerId, userId, presence}));
    this.publish(room, {type: "joined", peerInfo: {peerId: peer.peerId, userId: peer.userId, presence: peer.presence}});
    return this.sendJson(response, 200, {peers, cursor: room.cursor});
  }

  poll(response, url) {
    const roomName = url.searchParams.get("room");
    const peerId = url.searchParams.get("peer");
    const after = Number(url.searchParams.get("after") || 0);
    const room = this.rooms.get(roomName);
    const peer = room && room.peers.get(peerId);
    if (!peer && room && room.replacedPeers.has(peerId)) {
      const replacedEvents = room.events.filter(event => event.type === "replaced" && event.peerId === peerId && event.id > after);
      return this.sendJson(response, 200, {cursor: room.cursor, events: replacedEvents});
    }
    if (!peer) return this.sendJson(response, 404, {error: "Participante não está conectado à sala."});
    peer.lastSeen = Date.now();
    const events = room.events.filter(event => event.id > after && (
      event.type === "signal" ? event.to === peerId : event.peerId !== peerId
    ));
    return this.sendJson(response, 200, {cursor: room.cursor, events});
  }

  async updatePresence(request, response) {
    const body = await this.readJson(request);
    const found = this.findPeer(body);
    if (!found) return this.sendJson(response, 404, {error: "Participante não encontrado."});
    const {room, peer} = found;
    peer.lastSeen = Date.now();
    const update = body.presence && typeof body.presence === "object" ? body.presence : {};
    peer.presence = {...peer.presence, ...update};
    if (Object.hasOwn(update, "photo")) peer.presence.photo = this.safeProfilePhoto(update.photo);
    this.publish(room, {type: "presence", peerId: peer.peerId, presence: peer.presence});
    return this.sendJson(response, 200, {ok: true});
  }

  async signal(request, response) {
    const body = await this.readJson(request);
    const found = this.findPeer(body);
    if (!found) return this.sendJson(response, 404, {error: "Participante não encontrado."});
    if (typeof body.to !== "string" || !found.room.peers.has(body.to)) {
      return this.sendJson(response, 404, {error: "Destinatário não está na sala."});
    }
    found.peer.lastSeen = Date.now();
    this.publish(found.room, {type: "signal", peerId: found.peer.peerId, to: body.to, data: body.data});
    return this.sendJson(response, 200, {ok: true});
  }

  async leave(request, response) {
    const body = await this.readJson(request);
    const found = this.findPeer(body);
    if (!found) return this.sendJson(response, 200, {ok: true});
    found.room.peers.delete(found.peer.peerId);
    this.publish(found.room, {type: "left", peerId: found.peer.peerId});
    if (!found.room.peers.size) this.rooms.delete(body.room);
    return this.sendJson(response, 200, {ok: true});
  }

  removeStalePeers() {
    const now = Date.now();
    for (const [name, room] of this.rooms) {
      for (const [peerId, peer] of room.peers) {
        if (now - peer.lastSeen > 35_000) {
          room.peers.delete(peerId);
          this.publish(room, {type: "left", peerId});
        }
      }
      if (!room.peers.size) this.rooms.delete(name);
    }
  }
}

module.exports = {VoiceRoomService};

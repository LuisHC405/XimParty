const PAGE_SESSION_TTL = 35_000;

class PagePresenceService {
  constructor({readJson, safeProfilePhoto, sendJson}) {
    this.readJson = readJson;
    this.safeProfilePhoto = safeProfilePhoto;
    this.sendJson = sendJson;
    this.sessions = new Map();
  }

  async handle(request, response, url) {
    if (request.method === "POST" && url.pathname === "/api/presence/heartbeat") {
      return this.heartbeat(request, response);
    }
    if (request.method === "GET" && url.pathname === "/api/presence") {
      return this.list(response);
    }
    if (request.method === "POST" && url.pathname === "/api/presence/leave") {
      return this.leave(request, response);
    }
    return this.sendJson(response, 404, {error: "Rota de presença não encontrada."});
  }

  async heartbeat(request, response) {
    const body = await this.readJson(request);
    if (typeof body.sessionId !== "string" || body.sessionId.length > 100
      || typeof body.userId !== "string" || body.userId.length > 100) {
      return this.sendJson(response, 400, {error: "Sessão ou usuário inválido."});
    }
    this.sessions.set(body.sessionId, {
      sessionId: body.sessionId,
      userId: body.userId,
      nick: typeof body.nick === "string" ? body.nick.trim().slice(0, 30) || "Participante" : "Participante",
      color: typeof body.color === "string" && /^#[0-9a-f]{6}$/i.test(body.color) ? body.color : "#888888",
      photo: this.safeProfilePhoto(body.photo),
      where: typeof body.where === "string" ? body.where.slice(0, 40) : "",
      lastSeen: Date.now()
    });
    return this.sendJson(response, 200, {ok: true});
  }

  list(response) {
    const now = Date.now(), latestByUser = new Map();
    for (const [sessionId, session] of this.sessions) {
      if (now - session.lastSeen > PAGE_SESSION_TTL) {
        this.sessions.delete(sessionId);
        continue;
      }
      const previous = latestByUser.get(session.userId);
      if (!previous || session.lastSeen > previous.lastSeen) latestByUser.set(session.userId, session);
    }
    const people = [...latestByUser.values()].map(({userId, nick, color, photo, where, lastSeen}) => ({userId, nick, color, photo, where, lastSeen}));
    return this.sendJson(response, 200, people);
  }

  async leave(request, response) {
    const body = await this.readJson(request);
    if (typeof body.sessionId === "string") this.sessions.delete(body.sessionId);
    return this.sendJson(response, 200, {ok: true});
  }
}

module.exports = {PagePresenceService};

const crypto = require("node:crypto");

const DEFAULT_ICE_SERVERS = [{urls: "stun:stun.l.google.com:19302"}];
const TURN_CREDENTIAL_LIFETIME_SECONDS = 6 * 60 * 60;

class IceConfigService {
  constructor({sendJson, env = process.env}) {
    this.sendJson = sendJson;
    this.turnUrls = String(env.TURN_URLS || "")
      .split(",")
      .map(url => url.trim())
      .filter(url => /^(turn|turns):/i.test(url));
    this.turnSharedSecret = String(env.TURN_SHARED_SECRET || "");
  }

  handle(request, response) {
    if (request.method !== "GET") {
      response.writeHead(405).end("Método não permitido");
      return;
    }

    const iceServers = [...DEFAULT_ICE_SERVERS];
    if (this.turnUrls.length && this.turnSharedSecret) {
      const expiresAt = Math.floor(Date.now() / 1000) + TURN_CREDENTIAL_LIFETIME_SECONDS;
      const username = `${expiresAt}:${crypto.randomUUID()}`;
      const credential = crypto.createHmac("sha1", this.turnSharedSecret).update(username).digest("base64");
      iceServers.push({urls: this.turnUrls, username, credential});
    }

    this.sendJson(response, 200, {iceServers});
  }
}

module.exports = {IceConfigService};

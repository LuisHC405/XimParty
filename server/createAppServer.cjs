const http = require("node:http");
const {PagePresenceService} = require("./pagePresenceService.cjs");
const {StaticFileService} = require("./staticFileService.cjs");
const {VoiceRoomService} = require("./voiceRoomService.cjs");
const {ChatService} = require("./chatService.cjs");
const {IceConfigService} = require("./iceConfigService.cjs");

function createAppServer({rootDirectory, readJson, safeProfilePhoto, sendJson}) {
  const voiceRooms = new VoiceRoomService({readJson, safeProfilePhoto, sendJson});
  const chat = new ChatService({readJson, sendJson});
  const pagePresence = new PagePresenceService({readJson, safeProfilePhoto, sendJson});
  const staticFiles = new StaticFileService(rootDirectory);
  const iceConfig = new IceConfigService({sendJson});

  const server = http.createServer(async (request, response) => {
    let url;
    try { url = new URL(request.url, `http://${request.headers.host || "localhost"}`); }
    catch { response.writeHead(400).end("URL inválida"); return; }

    if (url.pathname === "/api/ice-config") {
      iceConfig.handle(request, response);
      return;
    }
    if (url.pathname === "/api/chat" || url.pathname.startsWith("/api/chat/")) {
      try { await chat.handle(request, response, url); }
      catch (error) {
        if (!response.headersSent) sendJson(response, 400, {error: error.message || "Requisição inválida."});
      }
      return;
    }
    if (url.pathname === "/api/presence" || url.pathname.startsWith("/api/presence/")) {
      try { await pagePresence.handle(request, response, url); }
      catch (error) {
        if (!response.headersSent) sendJson(response, 400, {error: error.message || "Requisição inválida."});
      }
      return;
    }
    if (url.pathname.startsWith("/api/voice/")) {
      try { await voiceRooms.handle(request, response, url); }
      catch (error) {
        if (!response.headersSent) sendJson(response, 400, {error: error.message || "Requisição inválida."});
      }
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405).end("Método não permitido");
      return;
    }
    staticFiles.serve(request, response, url);
  });

  return server;
}

module.exports = {createAppServer};

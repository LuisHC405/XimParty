const fs = require("node:fs");
const path = require("node:path");

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon"
};

class StaticFileService {
  constructor(rootDirectory) {
    this.rootDirectory = path.resolve(rootDirectory);
  }

  serve(request, response, url) {
    let pathname;
    try { pathname = decodeURIComponent(url.pathname); }
    catch { response.writeHead(400).end("URL inválida"); return; }
    if (pathname === "/") pathname = "/salas.html";
    const filePath = path.resolve(this.rootDirectory, "." + pathname);
    if (filePath !== this.rootDirectory && !filePath.startsWith(this.rootDirectory + path.sep)) {
      response.writeHead(403).end("Acesso negado");
      return;
    }
    fs.readFile(filePath, (error, contents) => {
      if (error) { response.writeHead(404).end("Arquivo não encontrado"); return; }
      response.writeHead(200, {
        "Content-Type": CONTENT_TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream",
        "Cache-Control": "no-store"
      });
      if (request.method === "HEAD") response.end();
      else response.end(contents);
    });
  }
}

module.exports = {StaticFileService};

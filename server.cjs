const {readJson, safeProfilePhoto, sendJson} = require("./server/httpUtils.cjs");
const {createAppServer} = require("./server/createAppServer.cjs");

const PORT = Number(process.env.PORT || 8000);
const HOST = process.env.HOST || "127.0.0.1";
const app = createAppServer({
  rootDirectory: __dirname,
  readJson,
  safeProfilePhoto,
  sendJson
});

app.listen(PORT, HOST, () => {
  const displayedHost = HOST === "0.0.0.0" ? "localhost" : HOST;
  console.log(`Salas ativo em http://${displayedHost}:${PORT}/salas.html`);
  console.log(`Sinalizacao escutando em ${HOST}:${PORT}.`);
});

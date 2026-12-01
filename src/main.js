import { createLocalDatabase } from "./storage/localDatabase.js";
import { createMessageCrud } from "./messages/messageCrud.js";
import { createSharedChatDatabase } from "./messages/sharedChatDatabase.js";
import { createVoiceSignaling } from "./voice/voiceSignaling.js";
import { createSoundboard } from "./audio/soundboard.js";
import { createAccounts } from "./accounts/accounts.js";
import { createPreferences } from "./preferences/preferences.js";
import { createNavigation } from "./navigation/navigation.js";
import { createVideoTiles } from "./media/videoTiles.js";
import { createVoiceCall } from "./voice/voiceCall.js";
import { createMediaControls } from "./media/mediaControls.js";

const $ = s => document.querySelector(s);
const db = createLocalDatabase();
let vc = null;
const TEXT = ["geral", "jogos", "dev"], VOICE = ["voz-1", "voz-2", "voz-3"];
let R;
let voiceCall, media;
const accounts = createAccounts({
  $, db, getCall: () => vc, getSignaling: () => R, VOICE,
  renderVBar: () => renderVBar(),
  isPeerMuted: peerId => voiceCall ? voiceCall.isPeerMuted(peerId) : false,
  togglePeerMute: peerId => voiceCall ? voiceCall.togglePeerMute(peerId) : false
});
R = createVoiceSignaling(() => accounts.identity());
const preferences = createPreferences({$, getCall: () => vc});
const userPreferences = preferences.userPreferences;
const soundboard = createSoundboard({$, getCall: () => vc, addStream: (...args) => voiceCall.addStream(...args)});
const navigation = createNavigation({$, TEXT, VOICE, getCall: () => vc, openText, openVoice: id => voiceCall.openVoice(id)});
const tiles = createVideoTiles({$, getCall: () => vc, getCameraMirror: () => userPreferences.cameraMirror, relabelPeers: () => relabel(), note});
/* ---------- contas e pessoas ---------- */
async function copyRoomInvite() {
  const room = (vc && vc.id) || window._room || "geral";
  const url = new URL(location.href); url.search = ""; url.searchParams.set("room", room);
  try {
    if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(url.href);
    else { const field = document.createElement("textarea"); field.value = url.href; field.style.position = "fixed"; field.style.opacity = "0"; document.body.append(field); field.select(); const copied = document.execCommand("copy"); field.remove(); if (!copied) throw new Error("clipboard unavailable"); }
    const button = $("#bcopy"), old = button.textContent; button.textContent = "Convite copiado!"; window.setTimeout(() => { button.textContent = old; }, 1800);
  } catch (error) { alert("Nao foi possivel copiar o convite. Copie o endereco da pagina manualmente."); }
}
$("#bcopy").onclick = copyRoomInvite;
$("#vgo").onclick = () => { if (vc) voiceCall.openVoice(vc.id); };
$("#vmic").onclick = () => $("#bmic").click();
$("#vleave").onclick = () => { const inVoice = !$(".vc").classList.contains("hide"); media.leave(); if (inVoice) openText(window._room || "geral"); };

/* ---------- navegação ---------- */
const messageCrud = createMessageCrud({
  db: createSharedChatDatabase(() => accounts.identity()),
  getIdentity: () => accounts.identity(),
  setRoom: room => { window._room = room; },
  requireProfile: () => accounts.showGate(false)
});
function openText(id) {
  navigation.mark(id); $("#title").textContent = "# " + id;
  $(".vc").classList.add("hide");
  show("text");
  messageCrud.open(id);
  accounts.setWhere(vc ? vc.id : "");
}
function show(kind) {
  const t = kind === "text";
  $("#msgs").classList.toggle("hide", !t); $("#send").classList.toggle("hide", !t);
  $("#grid").classList.toggle("hide", t); $("#stat").classList.toggle("hide", t);
  $("#vbar").classList.toggle("hide", t); if (t) note("");
}
voiceCall = createVoiceCall({
  $, signaling: R, getCall: () => vc, setCall: call => { vc = call; }, messageCrud, navigation, show, note,
  accounts, tiles, soundboard, getCameraStream: () => media.cameraStreamForPeers(), getMic: () => media.getMic(), leave: () => media.leave(),
  relabel: () => relabel(), stats: () => stats(), openText: id => openText(id)
});
media = createMediaControls({$, getCall: () => vc, setCall: call => { vc = call; }, preferences, voice: voiceCall, tiles, accounts, soundboard, note, openText});

/* ---------- voz (WebRTC em malha, sinalização via room) ---------- */
/* ---------- câmera, tela, mic ---------- */
let notificationTimeout = null;
function note(message) {
  const notification = $("#vmsg"), text = $("#vmsgText");
  window.clearTimeout(notificationTimeout);
  text.textContent = message;
  notification.classList.toggle("hide", !message);
  if (message) notificationTimeout = window.setTimeout(() => note(""), 8000);
}
$("#vmsgClose").onclick = () => note("");
function renderVBar() {
  const bar = $("#vbar"); if (!vc) { bar.replaceChildren(); return; }
  const seen = new Set(), rows = [];
  vc.r.peers().forEach(participant => {
    if (participant.kind !== "viewer" || seen.has(participant.peer)) return; seen.add(participant.peer);
    const presence = participant.presence || {}, participantProfile = accounts.profileForPeer(participant, presence);
    const c = document.createElement("div"); c.className = "chip";
    const participantName = document.createElement("span"); participantName.textContent = String(participantProfile.name || presence.nick || "Participante") + (participant.isMe ? " (você)" : "");
    const mediaStatus = document.createElement("em"); mediaStatus.textContent = (presence.mic === false ? "🔇" : "🎙️") + (presence.cam ? " 📷" : "") + (presence.scr ? " 🖥️" : "");
    c.append(avEl(participantProfile), participantName, mediaStatus); rows.push(c);
  });
  bar.replaceChildren(...rows);
}
function relabel() {
  renderVBar();
  if (!vc) return;
  const participants = vc.r.peers();
  Object.entries(vc.tiles).forEach(([id, t]) => {
    if (t.local) return;
    const participant = participants.find(currentParticipant => currentParticipant.peer === t.peer);
    const presence = participant ? participant.presence : {};
    t.label.textContent = String(presence.nick || "Participante") + (presence.scr === id ? " (tela)" : " (câmera)");
  });
}

/* ---------- estatísticas locais de envio ---------- */
async function stats() {
  if (!vc) return;
  const remoteParticipants = vc.r.peers().filter(participant => participant.kind === "viewer" && !participant.isMe);
  const peerConnections = Object.values(vc.pcs);
  if (remoteParticipants.length === 0) { $("#stat").textContent = "Aguardando outros participantes…"; return; }
  if (peerConnections.length === 0) {
    $("#stat").textContent = `${remoteParticipants.length} participante(s) na sala · estabelecendo conexão…`;
    return;
  }
  try {
    let bytes = 0, fps = 0, width = 0, height = 0, inboundBytes = 0, inboundFramesDecoded = 0, inboundFramesReceived = 0;
    const reports = await Promise.all(peerConnections.map(peerConnection => peerConnection.getStats()));
    reports.forEach(report => report.forEach(stat => {
      const mediaKind = stat.kind || stat.mediaType;
      if (stat.type === "outbound-rtp" && mediaKind === "video") {
        bytes += stat.bytesSent || 0;
        fps = Math.max(fps, stat.framesPerSecond || 0);
        width = Math.max(width, stat.frameWidth || 0);
        height = Math.max(height, stat.frameHeight || 0);
      } else if (stat.type === "inbound-rtp" && mediaKind === "video") {
        inboundBytes += stat.bytesReceived || 0;
        inboundFramesDecoded += stat.framesDecoded || 0;
        inboundFramesReceived += stat.framesReceived || 0;
      }
    }));
    if (width === 0 || height === 0) {
      const connectedPeers = peerConnections.filter(peerConnection => peerConnection.connectionState === "connected").length;
      const remoteVideoTiles = Object.values(vc.tiles).filter(tile => !tile.local && tile.video.srcObject).length;
      if (!connectedPeers) {
        $("#stat").textContent = `${remoteParticipants.length} participante(s) na sala · estabelecendo conexão…`;
      } else if (inboundFramesDecoded > 0) {
        $("#stat").textContent = `Vídeo recebido dos participantes · sua câmera e tela não estão transmitindo`;
      } else if (inboundBytes > 0 || inboundFramesReceived > 0) {
        $("#stat").textContent = `Dados de vídeo chegaram, mas nenhum quadro foi decodificado neste navegador`;
      } else if (remoteVideoTiles > 0) {
        $("#stat").textContent = `Conectado, mas sem dados de vídeo · confira se a câmera/tela do remetente está ativa; algumas redes precisam de TURN`;
      } else {
        $("#stat").textContent = `Conectado a ${remoteParticipants.length} participante(s) · aguardando câmera ou tela dos outros`;
      }
      return;
    }
    const now = performance.now(), previousStats = vc.stats.previous;
    vc.stats.previous = {bytes, now};
    const bitrate = previousStats ? ((bytes - previousStats.bytes) * 8 / ((now - previousStats.now) / 1000) / 1e6).toFixed(1) : "0.0";
    $("#stat").textContent = `Envio: ${width}×${height} · ${Math.round(fps)} fps · ${bitrate} Mbps · ${remoteParticipants.length} participante(s)`;
  } catch (e) {}
}

/* ---------- início ---------- */
navigation.buildNav();
const requestedRoom = new URLSearchParams(location.search).get("room");
if (VOICE.includes(requestedRoom)) void voiceCall.openVoice(requestedRoom);
else openText(TEXT.includes(requestedRoom) ? requestedRoom : "geral");
accounts.initAccount();
accounts.startPagePresence();
window.addEventListener("beforeunload", () => media.leave());



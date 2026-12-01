import { createLocalDatabase } from "./storage/localDatabase.js";
import { createMessageCrud } from "./messages/messageCrud.js";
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
const accounts = createAccounts({$, db, getCall: () => vc, getSignaling: () => R, VOICE, renderVBar: () => renderVBar()});
R = createVoiceSignaling(() => accounts.identity());
const preferences = createPreferences({$, getCall: () => vc});
const userPreferences = preferences.userPreferences;
let voiceCall, media;
const soundboard = createSoundboard({$, getCall: () => vc, addStream: (...args) => voiceCall.addStream(...args), closeSettings: () => media.closeSettings()});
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
  db,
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
function note(t) { const el = $("#vmsg"); el.textContent = t; el.classList.toggle("hide", !t); }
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
  const pc = Object.values(vc.pcs)[0]; if (!pc) { $("#stat").textContent = "Aguardando outros participantes…"; return; }
  try {
    let bytes = 0, fps = 0, w = 0, h = 0, codec = "";
    (await pc.getStats()).forEach(r => {
      if (r.type === "outbound-rtp" && r.kind === "video") { bytes += r.bytesSent; fps = Math.max(fps, r.framesPerSecond || 0); w = Math.max(w, r.frameWidth || 0); h = Math.max(h, r.frameHeight || 0); }
    });
    const now = performance.now(), previousStats = vc.stats.previous;
    vc.stats.previous = {bytes, now};
    if (previousStats && w) $("#stat").textContent = `Envio: ${w}×${h} · ${Math.round(fps)} fps · ${((bytes - previousStats.bytes) * 8 / ((now - previousStats.now) / 1000) / 1e6).toFixed(1)} Mbps · ${Object.keys(vc.pcs).length} conexão(ões)`;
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



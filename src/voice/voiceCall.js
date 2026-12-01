export function createVoiceCall({$, signaling, getCall, setCall, messageCrud, navigation, show, note, accounts, tiles, soundboard, getCameraStream, getMic, leave, relabel, stats, openText}) {
const ICE = {iceServers: [{urls: "stun:stun.l.google.com:19302"}]};
function q() {
  const h = +$("#res").value, w = Math.round(h * 16 / 9), fps = +$("#fps").value;
  let br = +$("#br").value * 1e6;
  if (!br) br = Math.max(5e5, Math.round(w * h * fps * 0.065 / 1e5) * 1e5);
  return {w, h, fps, br};
}

async function openVoice(id) {
  if (!signaling) { alert("A conversa por voz precisa de um servidor de sinalizacao para conectar outras pessoas. Este modo local oferece salas de texto neste navegador."); return; }
  if (getCall() && getCall().id === id) {
    navigation.mark(id); $("#title").textContent = "🔊 " + id.replace("-", " "); $(".vc").classList.remove("hide"); show("voice");
    messageCrud.close();
    relabel(); return;
  }
  if (getCall()) leave();
  let r;
  try {
    r = await signaling.join(id);
  } catch (error) {
    console.error("Falha ao conectar ao servidor de voz:", error);
    alert("Não consegui conectar ao servidor de voz. Inicie o servidor com node server.cjs e tente novamente.");
    openText(window._room || "geral");
    return;
  }
  messageCrud.close();
  navigation.mark(id); $("#title").textContent = "🔊 " + id.replace("-", " ");
  $(".vc").classList.remove("hide"); show("voice");
  $("#grid").innerHTML = '<div class="hint">Conectando…</div>';
  const mic = null;
  setCall({id, r, me: null, pcs: {}, buf: {}, mic, micOn: true, cam: null, scr: null, tiles: {}, focusedTileId: null, stats: {}});
  $("#grid").replaceChildren();
  if (mic) tiles.addTile(mic, "Você (mic)", true, true);
  getCall().offs = [
    r.onPeers(ch => {
      ch.joined.forEach(participant => { if (participant.isMe) { if (participant.sameTab) getCall().me = participant.peer; } else getPc(participant.peer); });
      ch.left.forEach(participant => dropPeer(participant.peer));
      accounts.renderVoiceRoomMembers();
      relabel();
    }),
    r.on("sig", onSig)
  ];
  pres();
  getCall().timer = setInterval(stats, 2000);
  accounts.setWhere(id); getMic();
  if (soundboard.isPlaying()) void soundboard.attachToCall();
  $("#vmini").classList.remove("hide"); $("#vgo").textContent = "🔊 " + id.replace("-", " ") + " · voltar à chamada";
  document.querySelectorAll(".ch").forEach(b => b.classList.toggle("live", b.dataset.id === id));
}
function pres() {
  if (!getCall()) return;
  getCall().r.presence({nick: accounts.nick, photo: accounts.profile && accounts.profile.photo ? accounts.profile.photo : "", cam: getCall().cam ? getCall().cam.id : null, scr: getCall().scr ? getCall().scr.id : null, mic: !!getCall().mic && getCall().micOn}).catch(() => {});
}

function getPc(peer) {
  if (getCall().pcs[peer]) return getCall().pcs[peer];
  const pc = new RTCPeerConnection(ICE);
  pc._peer = peer; pc._snd = {}; pc._q = [];
  pc._polite = !!getCall().me && getCall().me < peer;
  getCall().pcs[peer] = pc;
  pc.onicecandidate = e => { if (e.candidate) sig(peer, {ice: e.candidate.toJSON()}); };
  pc.onnegotiationneeded = async () => {
    try { pc._making = true; await pc.setLocalDescription(); sendDesc(peer, pc.localDescription); }
    catch (e) { console.error(e); } finally { pc._making = false; }
  };
  pc.onsignalingstatechange = () => { if (pc.signalingState === "stable") tune(pc); };
  pc.ontrack = e => {
    const st = e.streams[0]; if (!st) return;
    if (e.track.kind === "audio") {
      let a = document.getElementById("a" + st.id);
      if (!a) { a = document.createElement("audio"); a.id = "a" + st.id; a.autoplay = true; document.body.append(a); }
      a.srcObject = st;
    } else tiles.addTile(st, "", false, false, peer);
    st.onremovetrack = () => { if (!st.getVideoTracks().length) tiles.removeTile(st.id); };
  };
  [getCall().mic, getCameraStream(), getCall().scr, getCall().soundStream].forEach(s => s && addStream(pc, s));
  return pc;
}
function addStream(pc, s) {
  s.getTracks().forEach(t => {
    const snd = pc.addTrack(t, s); pc._snd[t.id] = snd;
    if (t.kind === "video") {
      try {
        const tr = pc.getTransceivers().find(x => x.sender === snd);
        const pref = ["video/AV1", "video/VP9", "video/H264", "video/VP8"];
        const cs = RTCRtpSender.getCapabilities("video").codecs;
        cs.sort((a, b) => (pref.indexOf(a.mimeType) + 9) % 9 - (pref.indexOf(b.mimeType) + 9) % 9);
        tr.setCodecPreferences(cs);
      } catch (e) {}
    }
  });
}
function tune(pc) {
  const qualitySettings = q();
  pc.getSenders().forEach(s => {
    if (!s.track || s.track.kind !== "video") return;
    const isScr = getCall().scr && getCall().scr.getTracks().includes(s.track);
  const senderParameters = s.getParameters(); if (!senderParameters.encodings || !senderParameters.encodings.length) senderParameters.encodings = [{}];
    senderParameters.encodings[0].maxBitrate = qualitySettings.br; senderParameters.encodings[0].maxFramerate = qualitySettings.fps;
    senderParameters.encodings[0].scaleResolutionDownBy = Math.max(1, (s.track.getSettings().height || qualitySettings.h) / qualitySettings.h);
    senderParameters.degradationPreference = (isScr && $("#hint").value === "detail") ? "maintain-resolution" : "maintain-framerate";
    s.setParameters(senderParameters).catch(() => {});
  });
}
function dropPeer(peer) {
  const pc = getCall().pcs[peer]; if (pc) { pc.close(); delete getCall().pcs[peer]; }
  Object.keys(getCall().tiles).forEach(id => { if (getCall().tiles[id].peer === peer) tiles.removeTile(id); });
}

/* sinalização: SDP em pedaços (limite de 4 KiB por mensagem) */
function sig(to, data) { return getCall().r.emit("sig", Object.assign({to}, data)).catch(() => {}); }
function sendDesc(to, desc) {
  const s = JSON.stringify(desc), id = Math.random().toString(36).slice(2, 8), n = Math.ceil(s.length / 2500);
  for (let i = 0; i < n; i++) sig(to, {id, i, n, part: s.slice(i * 2500, (i + 1) * 2500)});
}
async function onSig(m) {
  if (!getCall() || m.isMe || !m.data || m.data.to !== getCall().me) return;
  const d = m.data, pc = getPc(m.peer);
  try {
    if (d.part !== undefined) {
      const k = m.peer + d.id, b = getCall().buf[k] = getCall().buf[k] || [];
      b[d.i] = d.part;
      if (b.filter(Boolean).length < d.n) return;
      delete getCall().buf[k];
      const desc = JSON.parse(b.join(""));
      const clash = desc.type === "offer" && (pc._making || pc.signalingState !== "stable");
      pc._ignore = !pc._polite && clash; if (pc._ignore) return;
      await pc.setRemoteDescription(desc);
      while (pc._q.length) await pc.addIceCandidate(pc._q.shift()).catch(() => {});
      if (desc.type === "offer") { await pc.setLocalDescription(); sendDesc(m.peer, pc.localDescription); }
    } else if (d.ice) {
      if (!pc.remoteDescription) pc._q.push(d.ice);
      else await pc.addIceCandidate(d.ice).catch(e => { if (!pc._ignore) throw e; });
    }
  } catch (e) { console.error(e); }
}

  return {openVoice, q, updatePresence: pres, addStream, tune};
}

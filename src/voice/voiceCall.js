export function createVoiceCall({$, signaling, getCall, setCall, messageCrud, navigation, show, note, accounts, tiles, soundboard, getCameraStream, getMic, leave, relabel, stats, openText}) {
let iceServers = [{urls: "stun:stun.l.google.com:19302"}];
function q() {
  const h = +$("#res").value, w = Math.round(h * 16 / 9), fps = +$("#fps").value;
  let br = +$("#br").value * 1e6;
  if (!br) br = Math.min(20e6, Math.max(1e6, Math.round(w * h * fps * 0.085 / 1e5) * 1e5));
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
    iceServers = await signaling.getIceServers();
  } catch (error) {
    console.warn("Não foi possível carregar servidores ICE; usando STUN padrão.", error);
    iceServers = [{urls: "stun:stun.l.google.com:19302"}];
  }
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
  setCall({id, r, me: null, pcs: {}, buf: {}, mic, micOn: true, cam: null, scr: null, tiles: {}, mutedPeers: new Set(), focusedTileId: null, stats: {}});
  $("#grid").replaceChildren();
  if (mic) tiles.addTile(mic, "Você (mic)", true, true);
  getCall().offs = [
    r.onPeers(ch => {
      const localParticipant = ch.joined.find(participant => participant.isMe && participant.sameTab);
      if (localParticipant) getCall().me = localParticipant.peer;
      ch.joined.filter(participant => !participant.isMe).forEach(participant => getPc(participant.peer));
      ch.left.forEach(participant => dropPeer(participant.peer));
      Object.values(getCall().pcs).forEach(peerConnection => tune(peerConnection));
      accounts.renderVoiceRoomMembers();
      relabel();
      void stats();
    }),
    r.on("sig", onSig),
    r.on("replaced", () => {
      if (!getCall() || getCall().r !== r) return;
      note("Esta conta entrou na sala em outra aba. Esta conexão foi encerrada.");
      leave();
      openText(window._room || "geral");
    })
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
function isPeerMuted(peerId) {
  return !!(getCall() && getCall().mutedPeers.has(peerId));
}
function togglePeerMute(peerId) {
  const call = getCall();
  if (!call) return false;
  const shouldMute = !call.mutedPeers.has(peerId);
  if (shouldMute) call.mutedPeers.add(peerId);
  else call.mutedPeers.delete(peerId);
  document.querySelectorAll('audio[id^="a"]').forEach(audio => {
    if (audio.dataset.peerId === peerId) audio.muted = shouldMute;
  });
  return shouldMute;
}

function getPc(peer) {
  if (getCall().pcs[peer]) return getCall().pcs[peer];
  const pc = new RTCPeerConnection({iceServers});
  pc._peer = peer; pc._snd = {}; pc._q = [];
  pc._polite = !!getCall().me && getCall().me < peer;
  getCall().pcs[peer] = pc;
  pc.onicecandidate = e => { if (e.candidate) sig(peer, {ice: e.candidate.toJSON()}); };
  pc.oniceconnectionstatechange = () => {
    if (pc.iceConnectionState === "failed") {
      note("A rota de rede para um participante falhou. Um servidor TURN pode ser necessário para esta rede.");
      if (!pc._iceRestartAttempted && typeof pc.restartIce === "function") {
        pc._iceRestartAttempted = true;
        pc.restartIce();
      }
    } else if (pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed") {
      pc._iceRestartAttempted = false;
    }
    void stats();
  };
  pc.onnegotiationneeded = async () => {
    try { pc._making = true; await pc.setLocalDescription(); sendDesc(peer, pc.localDescription); }
    catch (e) { console.error(e); } finally { pc._making = false; }
  };
  pc.onsignalingstatechange = () => { if (pc.signalingState === "stable") tune(pc); };
  pc.ontrack = e => {
    // Alguns navegadores entregam faixas WebRTC sem associá-las a um MediaStream.
    // Crie um stream para essa faixa, em vez de descartar o vídeo remoto.
    const st = e.streams && e.streams[0] ? e.streams[0] : new MediaStream([e.track]);
    if (e.track.kind === "audio") {
      let a = document.getElementById("a" + st.id);
      if (!a) { a = document.createElement("audio"); a.id = "a" + st.id; a.autoplay = true; document.body.append(a); }
      a.dataset.peerId = peer;
      a.muted = isPeerMuted(peer);
      a.srcObject = st;
    } else {
      const participant = getCall().r.peers().find(currentParticipant => currentParticipant.peer === peer);
      const presence = participant && participant.presence ? participant.presence : {};
      const videoTrack = st.getVideoTracks()[0];
      const displaySurface = videoTrack && videoTrack.getSettings ? videoTrack.getSettings().displaySurface : "";
      const sourceType = presence.scr === st.id || displaySurface ? "scr" : "cam";
      tiles.addTile(st, "", false, false, peer, sourceType);
      const tile = getCall().tiles[st.id];
      if (tile) {
        const startPlayback = () => { void tile.video.play().catch(error => console.warn("A reprodução do vídeo remoto foi bloqueada pelo navegador:", error)); };
        e.track.addEventListener("unmute", startPlayback);
        e.track.addEventListener("ended", () => tiles.removeTile(st.id), {once: true});
        startPlayback();
      }
    }
    st.onremovetrack = () => {
      if (!st.getVideoTracks().some(track => track.readyState === "live")) tiles.removeTile(st.id);
    };
  };
  [getCall().mic, getCameraStream(), getCall().scr, getCall().soundStream].forEach(s => s && addStream(pc, s));
  return pc;
}
function addStream(pc, s) {
  s.getTracks().forEach(t => {
    const snd = pc.addTrack(t, s); pc._snd[t.id] = snd;
    if (t.kind === "video" && !t.contentHint) t.contentHint = "motion";
  });
}
function tune(pc) {
  const qualitySettings = q();
  const videoSenders = pc.getSenders().filter(sender => sender.track && sender.track.kind === "video");
  const participantCount = Math.max(1, Object.keys(getCall().pcs).length);
  videoSenders.forEach(s => {
    if (!s.track || s.track.kind !== "video") return;
    const isScr = getCall().scr && getCall().scr.getTracks().includes(s.track);
    const senderParameters = s.getParameters(); if (!senderParameters.encodings || !senderParameters.encodings.length) senderParameters.encodings = [{}];
    const streamShare = videoSenders.length > 1 ? (isScr ? 0.75 : 0.25 / (videoSenders.length - 1)) : 1;
    senderParameters.encodings[0].maxBitrate = Math.max(300_000, Math.floor(qualitySettings.br * streamShare / participantCount));
    senderParameters.encodings[0].maxFramerate = qualitySettings.fps;
    senderParameters.encodings[0].scaleResolutionDownBy = Math.max(1, (s.track.getSettings().height || qualitySettings.h) / qualitySettings.h);
    senderParameters.degradationPreference = (isScr && $("#hint").value === "detail") ? "maintain-resolution" : "maintain-framerate";
    s.setParameters(senderParameters).catch(() => {});
  });
}
function dropPeer(peer) {
  const pc = getCall().pcs[peer]; if (pc) { pc.close(); delete getCall().pcs[peer]; }
  document.querySelectorAll('audio[id^="a"]').forEach(audio => { if (audio.dataset.peerId === peer) audio.remove(); });
  getCall().mutedPeers.delete(peer);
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

  return {openVoice, q, updatePresence: pres, addStream, tune, isPeerMuted, togglePeerMute};
}

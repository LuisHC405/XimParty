export function createAccounts({$, db, getCall, getSignaling, VOICE, renderVBar, isPeerMuted = () => false, togglePeerMute = () => false}) {
  let nick = "Convidado" + (100 + Math.random() * 900 | 0);
const COLORS = ["#4f46e5", "#be185d", "#15803d", "#b45309", "#7e22ce", "#0369a1"];
let myId = localStorage.getItem("ximparty-user-id");
if (!myId) { myId = crypto.randomUUID(); localStorage.setItem("ximparty-user-id", myId); }
let prof = null, profs = {}, pagePresence = [], color = COLORS[0], seenSet = false;
const pagePresenceSessionId = crypto.randomUUID();
let isAdmin = false;
function avEl(profile) {
  const avatarElement = document.createElement("div"); avatarElement.className = "av"; avatarElement.style.background = profile.color || "#888";
  if (typeof profile.photo === "string" && /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(profile.photo)) {
    avatarElement.style.backgroundImage = 'url("' + profile.photo + '")'; avatarElement.style.backgroundSize = "cover"; avatarElement.style.backgroundPosition = "center";
  } else avatarElement.textContent = String(profile.name || "?").trim().charAt(0).toUpperCase();
  avatarElement.append(document.createElement("i")); return avatarElement;
}
function ago(t) {
  if (!t) return "offline";
  const m = Math.max(0, (Date.now() - t) / 6e4 | 0);
  if (m < 1) return "visto agora"; if (m < 60) return "visto há " + m + " min";
  const h = m / 60 | 0; return h < 24 ? "visto há " + h + " h" : "visto há " + (h / 24 | 0) + " d";
}
function renderPeople() {
  const onlineByUser = new Map();
  pagePresence.forEach(person => { if (person.userId) onlineByUser.set(person.userId, person); });
  if (myId && prof && !onlineByUser.has(myId)) {
    onlineByUser.set(myId, {userId: myId, nick: prof.name, color: prof.color, where: ""});
  }
  const online = [...onlineByUser.values()].sort((a, b) => String(a.nick).localeCompare(String(b.nick)));
  const offline = Object.keys(profs).filter(id => !onlineByUser.has(id)).sort((a, b) => (profs[b].seen || 0) - (profs[a].seen || 0));
  const box = $("#plist"); box.replaceChildren();
  const sec = (title, list, isOn) => {
    const h = document.createElement("h3"); h.textContent = title + " - " + list.length; box.append(h);
    list.forEach(person => {
      const id = isOn ? person.userId : person;
      const savedProfile = profs[id] || {};
      const personProfile = isOn ? {
        name: person.nick || savedProfile.name,
        color: person.color || savedProfile.color,
        photo: person.photo || savedProfile.photo || ""
      } : savedProfile;
      const personRow = document.createElement("div"); personRow.className = "pp" + (isOn ? "" : " off");
      const personInfo = document.createElement("div"), nameElement = document.createElement("div"), statusElement = document.createElement("small");
      nameElement.textContent = String(personProfile.name || person.nick || "Participante") + (id === myId ? " (voc\u00ea)" : "");
      const where = isOn && person.where ? String(person.where).replace("-", " ") : "";
      statusElement.textContent = isOn ? (where ? "\u{1F50A} " + where : "online") : ago(personProfile.seen);
      personInfo.append(nameElement, statusElement); personRow.append(avEl(personProfile), personInfo); box.append(personRow);
    });
  };
  sec("Online", online, true);
  sec("Offline", offline, false);
  renderVoiceRoomMembers();
  renderVBar();
}
async function refreshPagePresence() {
  const response = await fetch("/api/presence", {cache: "no-store"});
  if (!response.ok) return;
  const people = await response.json();
  if (!Array.isArray(people)) return;
  pagePresence = people;
  renderPeople();
}
async function sendPageHeartbeat() {
  try {
    const response = await fetch("/api/presence/heartbeat", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      cache: "no-store",
      body: JSON.stringify({
        sessionId: pagePresenceSessionId,
        userId: myId,
        nick: prof && prof.name ? prof.name : nick,
        color: prof && prof.color ? prof.color : color,
        photo: prof && prof.photo ? prof.photo : "",
        where: getCall() ? getCall().id : (window._room || "")
      })
    });
    if (response.ok) await refreshPagePresence();
  } catch (error) {
    console.warn("Falha ao atualizar pessoas online.", error);
  }
}
function startPagePresence() {
  void sendPageHeartbeat();
  const timer = setInterval(sendPageHeartbeat, 10000);
  const rosterTimer = setInterval(refreshPagePresence, 5000);
  window.addEventListener("pagehide", () => {
    clearInterval(timer);
    clearInterval(rosterTimer);
    const body = new Blob([JSON.stringify({sessionId: pagePresenceSessionId})], {type: "application/json"});
    navigator.sendBeacon("/api/presence/leave", body);
  }, {once: true});
}
function profileForPeer(peer, presence = {}) {
  const live = pagePresence.find(person => person.userId && person.userId === peer.by) || {};
  const saved = profs[peer.by] || {};
  return {
    name: live.nick || presence.nick || saved.name || "Participante",
    color: live.color || presence.color || saved.color || "#888",
    photo: presence.photo || live.photo || saved.photo || ""
  };
}
function renderVoiceRoomMembers() {
  VOICE.forEach(roomId => {
    const list = $("#vm-" + roomId); if (!list) return;
    list.replaceChildren();
    const isCurrentRoom = getCall() && getCall().id === roomId;
    const participants = isCurrentRoom
      ? getCall().r.peers()
      : pagePresence.filter(person => person.where === roomId).map(person => ({
        kind: "viewer",
        peer: person.userId,
        by: person.userId,
        isMe: person.userId === myId,
        presence: {nick: person.nick, color: person.color, photo: person.photo}
      }));

    const seen = new Set();
    participants.forEach(participant => {
      const participantKey = participant.by || participant.peer;
      if (participant.kind !== "viewer" || seen.has(participantKey)) return;
      seen.add(participantKey);
      const presence = participant.presence || {};
      const profile = profileForPeer(participant, presence);
      const row = document.createElement("div"); row.className = "voice-member";
      const name = document.createElement("span"); name.className = "voice-member-name";
      name.textContent = String(profile.name || presence.nick || "Participante") + (participant.isMe ? " (voc\u00ea)" : "");
      row.title = name.textContent;
      row.append(avEl(profile), name);
      if (isCurrentRoom && !participant.isMe) {
        const muteButton = document.createElement("button");
        muteButton.type = "button";
        muteButton.className = "voice-member-mute";
        const updateMuteButton = muted => {
          muteButton.textContent = muted ? "🔇" : "🔊";
          muteButton.title = muted ? "Ativar áudio deste participante" : "Silenciar este participante";
          muteButton.setAttribute("aria-label", muteButton.title);
          muteButton.setAttribute("aria-pressed", String(muted));
        };
        updateMuteButton(isPeerMuted(participant.peer));
        muteButton.onclick = () => updateMuteButton(togglePeerMute(participant.peer));
        row.append(muteButton);
      }
      list.append(row);
    });
    if (!seen.size) {
      const empty = document.createElement("span");
      empty.className = "voice-member-empty";
      empty.textContent = "Ninguém na chamada";
      list.append(empty);
    }
  });
}
function renderMe() {
  const b = $("#meinfo"); b.replaceChildren();
  if (prof) { const s = document.createElement("span"); s.textContent = prof.name; b.append(avEl(prof), s); }
  else b.textContent = myId ? "Criar conta" : "Convidado";
}
$("#meinfo").onclick = () => { if (db && myId) showGate(!!prof); };
function swatches() {
  $("#sw").replaceChildren(...COLORS.map(c => {
    const b = document.createElement("button"); b.type = "button"; b.style.background = c; b.setAttribute("aria-label", c);
    b.className = c === color ? "on" : ""; b.onclick = () => { color = c; swatches(); gPrev(); }; return b;
  }));
}
function showGate(edit) {
  $("#gt").textContent = edit ? "Editar perfil" : "Criar sua conta";
  $("#gok").textContent = edit ? "Salvar" : "Criar conta";
  $("#gcancel").classList.toggle("hide", !edit); $("#gerr").textContent = "";
  $("#gname").value = edit && prof ? prof.name : "";
  color = edit && prof ? prof.color : COLORS[Math.random() * COLORS.length | 0];
  swatches(); photo = edit && prof && prof.photo ? prof.photo : null; gPrev(); $("#gate").classList.remove("hide"); $("#gname").focus();
}
$("#gcancel").onclick = () => $("#gate").classList.add("hide");
$("#gform").addEventListener("submit", async e => {
  e.preventDefault();
  const name = $("#gname").value.trim().slice(0, 20);
  if (name.length < 2 || !db || !myId) return;
  try {
    await db.doc("profiles/" + myId).set({name, color, photo: photo || "", created: (prof && prof.created) || Date.now(), seen: Date.now()});
    $("#gate").classList.add("hide");
  } catch (err) { $("#gerr").textContent = "Não foi possível salvar. Tente de novo."; }
});
let photo = null;
function gPrev() {
  const a = avEl({name: $("#gname").value || "?", color, photo});
  a.lastChild.remove(); a.style.width = a.style.height = "56px"; a.style.fontSize = "22px";
  $("#gprev").replaceChildren(a); $("#grm").classList.toggle("hide", !photo);
}
$("#gname").addEventListener("input", gPrev);
$("#gpick").onclick = () => $("#gfile").click();
$("#grm").onclick = () => { photo = null; gPrev(); };
$("#gfile").onchange = async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  try {
    const bmp = await createImageBitmap(f), S = 160, c = document.createElement("canvas");
    c.width = c.height = S; const x = c.getContext("2d"), s = Math.min(bmp.width, bmp.height);
    x.fillStyle = "#fff"; x.fillRect(0, 0, S, S);
    x.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, S, S);
    photo = c.toDataURL("image/jpeg", 0.82); $("#gerr").textContent = ""; gPrev();
  } catch (err) { $("#gerr").textContent = "Não foi possível ler essa imagem."; }
};
function setWhere(w) {
  const signaling = getSignaling();
  if (signaling && signaling.presence) signaling.presence({where: w}).catch(() => {});
  void sendPageHeartbeat();
}
async function initAccount() {
  db.collection("profiles").onSnapshot(snapshot => {
    profs = {}; snapshot.docs.forEach(d => profs[d.id] = d.data());
    prof = profs[myId] || null;
    if (prof) nick = prof.name;
    else if ($("#gate").classList.contains("hide")) showGate(false);
    void sendPageHeartbeat();
    renderMe(); renderPeople();
  });
  renderMe(); renderPeople();
}
renderMe();

/* ---------- preferências do usuário ---------- */
  function identity() {
    return {myId, nick: prof && prof.name ? prof.name : nick, photo: prof && prof.photo ? prof.photo : "", profile: prof, isAdmin};
  }
  return {
    get myId() { return myId; },
    get nick() { return prof && prof.name ? prof.name : nick; },
    get profile() { return prof; },
    identity,
    setWhere,
    showGate,
    profileForPeer,
    renderPeople,
    renderVoiceRoomMembers,
    initAccount,
    startPagePresence
  };
}

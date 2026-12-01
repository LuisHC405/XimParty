export function createNavigation({$, TEXT, VOICE, getCall, openText, openVoice}) {
function setPeople(open) {
  $("#people").classList.toggle("hide", !open); $("#bpeople").classList.toggle("on", open);
  $("#bpeople").setAttribute("aria-expanded", String(open));
  $("#bpeople").textContent = open ? "»" : "«";
  try { localStorage.setItem("people", open ? "1" : "0"); } catch (e) {}
}
let peoplePanelOpen = innerWidth > 700;
try { const savedPeoplePanelState = localStorage.getItem("people"); if (savedPeoplePanelState !== null) peoplePanelOpen = savedPeoplePanelState === "1"; } catch (e) {}
setPeople(peoplePanelOpen);
$("#bpeople").onclick = () => setPeople($("#people").classList.contains("hide"));
function setNavigationCollapsed(collapsed) {
  $("#app").classList.toggle("nav-collapsed", collapsed);
  const button = $("#bnav");
  const label = collapsed ? "Mostrar menu de salas" : "Recolher menu de salas";
  button.textContent = collapsed ? "\u203A" : "\u2039";
  button.title = label;
  button.setAttribute("aria-label", label);
  button.setAttribute("aria-expanded", String(!collapsed));
  try { localStorage.setItem("navCollapsed", collapsed ? "1" : "0"); } catch (e) {}
}
let navCollapsed = false;
try { navCollapsed = localStorage.getItem("navCollapsed") === "1"; } catch (e) {}
setNavigationCollapsed(navCollapsed);
$("#bnav").onclick = () => setNavigationCollapsed(!$("#app").classList.contains("nav-collapsed"));
function buildNav() {
  $("#tl").replaceChildren(...TEXT.map(id => mk(id, "# " + id, () => openText(id))));
  $("#vl").replaceChildren(...VOICE.flatMap(id => { const participantList = document.createElement("div"); participantList.className = "vm"; participantList.id = "vm-" + id; return [mk(id, "🔊 " + id.replace("-", " "), () => openVoice(id)), participantList]; }));
}
function mk(id, label, fn) { const b = document.createElement("button"); b.className = "ch"; b.dataset.id = id; b.textContent = label; b.onclick = fn; return b; }
function mark(id) { document.querySelectorAll(".ch").forEach(b => { const on = b.dataset.id === id; b.classList.toggle("on", on); b.classList.toggle("live", !!getCall() && b.dataset.id === getCall().id); if (b.dataset.id) b.setAttribute("aria-current", on ? "true" : "false"); }); }

  return {mark, buildNav};
}

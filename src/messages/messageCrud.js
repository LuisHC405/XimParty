// Funções responsáveis pelo CRUD (criar, ler, atualizar e apagar mensagens).
export function createMessageCrud({ db, getIdentity, setRoom, requireProfile }) {
  const $ = selector => document.querySelector(selector);
  let unsubscribe = null;
  let uploadInProgress = false;

  function close() {
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
  }

  // READ: assina a sala e desenha as mensagens retornadas pelo banco local.
  function open(room) {
    close();
    setRoom(room);
    const box = $("#msgs");
    box.replaceChildren();

    unsubscribe = db.collection("chat-" + room)
      .orderBy("ts", "desc")
      .limit(100)
      .onSnapshot(snapshot => {
        const { myId, isAdmin } = getIdentity();
        const messages = snapshot.docs.slice().reverse().map(messageDoc => {
          const message = messageDoc.data();
          const row = document.createElement("div");
          row.className = "m";
          const avatar = document.createElement("div");
          avatar.className = "m-avatar";
          avatar.textContent = String(message.nick || "?").trim().charAt(0).toUpperCase();
          const content = document.createElement("div");
          content.className = "m-content";
          const messageHeader = document.createElement("div");
          messageHeader.className = "m-head";

          const author = document.createElement("b");
          author.textContent = String(message.nick || "?");
          const time = document.createElement("small");
          time.textContent = new Date(message.ts).toLocaleTimeString([], {hour: "2-digit", minute: "2-digit"})
            + (message.updatedAt ? " (editada)" : "");
          messageHeader.append(author, time);
          content.append(messageHeader);
          row.append(avatar, content);

          if (myId && message.uid === myId) messageHeader.append(editButton(messageDoc, message, room));
          if (myId && (message.uid === myId || isAdmin)) messageHeader.append(deleteButton(messageDoc, room));

          if (message.text) {
            const text = document.createElement("div");
            text.textContent = String(message.text);
            content.append(text);
          }

          const media = message.media;
          if (media && typeof media.url === "string" && /^data:(image|video)\//.test(media.url)) {
            const element = document.createElement(media.kind === "video" ? "video" : "img");
            element.src = media.url;
            if (media.kind === "video") {
              element.controls = true;
              element.preload = "metadata";
              element.playsInline = true;
            } else {
              element.loading = "lazy";
              element.alt = "";
            }
            content.append(element);
          }
          return row;
        });
        box.replaceChildren(...messages);
        box.scrollTop = 1e9;
      }, () => { box.textContent = "Erro ao carregar mensagens."; });
  }

  // CREATE: valida o texto e salva uma mensagem nova na sala atual.
  function create() {
    const value = $("#txt").value.trim();
    const { myId, nick, profile } = getIdentity();
    const room = window._room;
    if (!value || !room) return;
    if (myId && !profile) { requireProfile(); return; }

    $("#txt").value = "";
    db.collection("chat-" + room).add({
      text: value.slice(0, 1000),
      nick,
      uid: myId || "",
      ts: Date.now()
    }).catch(() => showHint("Não foi possível enviar a mensagem."));
  }

  // UPDATE: só o autor pode alterar a própria mensagem.
  function editButton(messageDoc, message, room) {
    const button = window.document.createElement("button");
    button.className = "del";
    button.textContent = "Editar";
    button.setAttribute("aria-label", "Editar mensagem");
    button.onclick = async () => {
      const value = prompt("Edite sua mensagem:", String(message.text || ""));
      if (value === null) return;
      const text = value.trim().slice(0, 1000);
      if (!text && !message.media) {
        alert("A mensagem precisa ter texto ou um anexo.");
        return;
      }
      try {
        await db.collection("chat-" + room).doc(messageDoc.id).update({text, updatedAt: Date.now()});
      } catch (error) {
        alert("Não foi possível atualizar a mensagem.");
      }
    };
    return button;
  }

  // DELETE: pede confirmação e apaga o registro selecionado pelo ID.
  function deleteButton(messageDoc, room) {
    const button = window.document.createElement("button");
    button.className = "del";
    button.textContent = "Apagar";
    button.setAttribute("aria-label", "Apagar mensagem");
    let confirmed = false;
    let timer = 0;

    button.onclick = async () => {
      if (!confirmed) {
        confirmed = true;
        button.classList.add("arm");
        button.textContent = "Confirmar";
        timer = setTimeout(() => {
          confirmed = false;
          button.classList.remove("arm");
          button.textContent = "Apagar";
        }, 3000);
        return;
      }
      clearTimeout(timer);
      try {
        await db.collection("chat-" + room).doc(messageDoc.id).delete();
      } catch (error) {
        button.textContent = "Erro";
      }
    };
    return button;
  }

  function showHint(text) {
    $("#txt").placeholder = text;
    setTimeout(() => { $("#txt").placeholder = "Escreva uma mensagem"; }, 4000);
  }

  function bindForm() {
    $("#bsend").onclick = create;
    $("#txt").onkeydown = event => { if (event.key === "Enter") create(); };
    $("#battach").onclick = () => {
      const { myId, profile } = getIdentity();
      if (!window._room) return;
      if (myId && !profile) { requireProfile(); return; }
      $("#mfile").click();
    };

    $("#mfile").onchange = async event => {
      const file = event.target.files[0];
      event.target.value = "";
      if (!file || uploadInProgress) return;
      const kind = file.type.startsWith("video/") ? "video" : file.type.startsWith("image/") ? "image" : null;
      if (!kind) return showHint("Escolha uma foto ou um vídeo.");
      if (file.size > 1 * 1048576) return showHint("No modo local, escolha um arquivo de até 1 MB.");

      const room = window._room;
      const { myId, nick } = getIdentity();
      uploadInProgress = true;
      $("#txt").placeholder = "Enviando…";
      try {
        const url = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
        await db.collection("chat-" + room).add({
          text: $("#txt").value.trim().slice(0, 1000),
          media: {url, kind},
          nick,
          uid: myId || "",
          ts: Date.now()
        });
        $("#txt").value = "";
        $("#txt").placeholder = "Escreva uma mensagem";
      } catch (error) {
        showHint("Não foi possível salvar o anexo. O armazenamento local pode estar cheio.");
      } finally {
        uploadInProgress = false;
      }
    };
  }

  bindForm();
  return {open, close};
}

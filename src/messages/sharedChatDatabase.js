// Adapter HTTP para compartilhar mensagens entre navegadores e salvar o histórico no servidor.
export function createSharedChatDatabase(getIdentity) {
  async function request(path, options = {}) {
    const response = await fetch(path, {
      ...options,
      headers: options.body ? {"Content-Type": "application/json", ...options.headers} : options.headers,
      cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Não foi possível acessar o chat.");
    return result;
  }

  function collection(collectionName) {
    const room = collectionName.startsWith("chat-") ? collectionName.slice(5) : "";
    let sortField = null;
    let maxResults = Infinity;
    const query = {
      orderBy(field) { sortField = field; return query; },
      limit(count) { maxResults = count; return query; },
      onSnapshot(callback, onError) {
        let active = true;
        let cursor = 0;
        const messages = new Map();

        function emit() {
          let documents = [...messages.values()];
          if (sortField) documents.sort((left, right) => (right[sortField] || 0) - (left[sortField] || 0));
          documents = documents.slice(0, maxResults).map(message => ({id: message.id, data: () => message}));
          callback({docs: documents});
        }

        async function poll() {
          if (!active) return;
          let delay = 800;
          try {
            if (!cursor) {
              const snapshot = await request(`/api/chat/messages?room=${encodeURIComponent(room)}`);
              if (!active) return;
              snapshot.messages.forEach(message => messages.set(message.id, message));
              cursor = snapshot.cursor;
            } else {
              const snapshot = await request(`/api/chat/poll?room=${encodeURIComponent(room)}&after=${cursor}`);
              if (!active) return;
              snapshot.events.forEach(event => {
                if (event.type === "created" || event.type === "updated") messages.set(event.message.id, event.message);
                else if (event.type === "deleted") messages.delete(event.id);
              });
              cursor = snapshot.cursor;
            }
            emit();
          } catch (error) {
            delay = 2000;
            if (onError) onError(error);
          }
          if (active) window.setTimeout(poll, delay);
        }

        void poll();
        return () => { active = false; };
      },
      async add(value) {
        const identity = getIdentity();
        const result = await request("/api/chat/messages", {
          method: "POST",
          body: JSON.stringify({room, text: value.text || "", nick: identity.nick || "Participante", uid: identity.myId || "", media: value.media})
        });
        return {id: result.message.id};
      },
      doc(id) {
        return {
          async update(value) {
            const identity = getIdentity();
            await request("/api/chat/update", {method: "POST", body: JSON.stringify({room, id, uid: identity.myId || "", isAdmin: identity.isAdmin === true, text: value.text})});
          },
          async delete() {
            const identity = getIdentity();
            await request("/api/chat/delete", {method: "POST", body: JSON.stringify({room, id, uid: identity.myId || "", isAdmin: identity.isAdmin === true})});
          }
        };
      }
    };
    return query;
  }

  return {collection};
}

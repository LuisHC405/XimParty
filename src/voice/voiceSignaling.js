// Cliente de sinalização: encaminha ofertas WebRTC entre participantes pela API local.
export function createVoiceSignaling(getIdentity = () => ({})) {
  let activeRoom = null;

  async function request(path, body) {
    const response = await fetch("/api/voice" + path, {
      method: body ? "POST" : "GET",
      headers: body ? {"Content-Type": "application/json"} : undefined,
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store"
    });
    const result = await response.json();
    if (!response.ok) {
      const error = new Error(result.error || "Falha no servidor de voz.");
      error.status = response.status;
      throw error;
    }
    return result;
  }

  function toPeer(record, ownId) {
    return {
      kind: "viewer",
      peer: record.peerId,
      by: record.userId || record.peerId,
      presence: record.presence || {},
      isMe: record.peerId === ownId,
      sameTab: record.peerId === ownId
    };
  }

  return {
    async getIceServers() {
      const response = await fetch("/api/ice-config", {cache: "no-store"});
      const config = await response.json();
      if (!response.ok || !Array.isArray(config.iceServers)) throw new Error("Configuração ICE inválida.");
      return config.iceServers;
    },
    async join(roomId) {
      if (activeRoom) await activeRoom.leave();
      const peerId = crypto.randomUUID();
      const identity = getIdentity();
      const joined = await request("/join", {
        room: roomId,
        peerId,
        userId: identity.myId || "",
        nick: identity.nick || "Participante",
        photo: identity.photo || ""
      });
      const peers = new Map(joined.peers.map(peer => [peer.peerId, toPeer(peer, peerId)]));
      const peerListeners = new Set();
      const eventListeners = new Map();
      let cursor = joined.cursor;
      let connected = true;

      function peerList() { return [...peers.values()]; }
      function notifyPeers(joinedPeers = [], leftPeers = []) {
        const state = {joined: joinedPeers, left: leftPeers, peers: peerList()};
        peerListeners.forEach(callback => callback(state));
      }

      async function poll() {
        while (connected) {
          try {
            const result = await request(`/poll?room=${encodeURIComponent(roomId)}&peer=${encodeURIComponent(peerId)}&after=${cursor}`);
            cursor = result.cursor;
            for (const event of result.events) {
              if (event.type === "joined") {
                const peer = toPeer(event.peerInfo, peerId);
                peers.set(peer.peer, peer);
                if (!peer.isMe) notifyPeers([peer]);
              } else if (event.type === "left") {
                const peer = peers.get(event.peerId) || {peer: event.peerId, kind: "viewer"};
                peers.delete(event.peerId);
                notifyPeers([], [peer]);
              } else if (event.type === "presence") {
                const peer = peers.get(event.peerId);
                if (peer) {
                  peer.presence = event.presence;
                  notifyPeers();
                }
              } else if (event.type === "signal") {
                const listeners = eventListeners.get("sig") || [];
                listeners.forEach(callback => callback({peer: event.peerId, isMe: false, data: event.data}));
              } else if (event.type === "replaced" && event.peerId === peerId) {
                connected = false;
                if (activeRoom === session) activeRoom = null;
                const listeners = eventListeners.get("replaced") || [];
                listeners.forEach(callback => callback());
              }
            }
            await new Promise(resolve => setTimeout(resolve, 250));
          } catch (error) {
            if (!connected) break;
            if (error.status === 404) {
              connected = false;
              if (activeRoom === session) activeRoom = null;
              const listeners = eventListeners.get("replaced") || [];
              listeners.forEach(callback => callback());
              break;
            }
            console.warn("Voz: conexão com o servidor interrompida; tentando novamente.", error);
            await new Promise(resolve => setTimeout(resolve, 1500));
          }
        }
      }

      const session = {
        onPeers(callback) {
          peerListeners.add(callback);
          queueMicrotask(() => {
            if (peerListeners.has(callback)) callback({joined: peerList(), left: [], peers: peerList()});
          });
          return () => peerListeners.delete(callback);
        },
        on(eventName, callback) {
          if (!eventListeners.has(eventName)) eventListeners.set(eventName, new Set());
          eventListeners.get(eventName).add(callback);
          return () => eventListeners.get(eventName).delete(callback);
        },
        peers: peerList,
        async emit(eventName, data) {
          if (eventName !== "sig") return;
          return request("/signal", {room: roomId, peerId, to: data.to, data});
        },
        async presence(presence) {
          const ownPeer = peers.get(peerId);
          if (ownPeer) ownPeer.presence = {...ownPeer.presence, ...presence};
          notifyPeers();
          return request("/presence", {room: roomId, peerId, presence});
        },
        async leave() {
          if (!connected) return;
          connected = false;
          if (activeRoom === session) activeRoom = null;
          try {
            await request("/leave", {room: roomId, peerId});
          } catch (error) {
            // O servidor remove sessões antigas automaticamente se a conexão cair.
          }
        }
      };

      activeRoom = session;
      void poll();
      return session;
    },
    presence(value) {
      return activeRoom ? activeRoom.presence(value) : Promise.resolve();
    }
  };
}

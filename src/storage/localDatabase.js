// Adaptador que oferece operações de banco simples sobre o localStorage.
// Em uma versão com servidor, este módulo poderia ser trocado por chamadas HTTP.
export function createLocalDatabase() {
  const KEY = "ximparty-local-db-v1";
  const listeners = new Set();

  function read() {
    try { return JSON.parse(localStorage.getItem(KEY) || "{}"); }
    catch { return {}; }
  }

  function notify() {
    for (const listener of listeners) listener();
  }

  function write(data) {
    localStorage.setItem(KEY, JSON.stringify(data));
    notify();
  }

  addEventListener("storage", event => {
    if (event.key === KEY) notify();
  });

  function documentReference(collectionName, id) {
    return {
      set: async value => {
        const data = read();
        data[collectionName] ||= {};
        data[collectionName][id] = value;
        write(data);
      },
      update: async value => {
        const data = read();
        if (!data[collectionName] || !data[collectionName][id]) {
          throw new Error("Registro não encontrado.");
        }
        data[collectionName][id] = {...data[collectionName][id], ...value};
        write(data);
      },
      delete: async () => {
        const data = read();
        if (data[collectionName]) delete data[collectionName][id];
        write(data);
      }
    };
  }

  return {
    doc(path) {
      const [collectionName, id] = path.split("/");
      return documentReference(collectionName, id);
    },
    collection(collectionName) {
      let sortField = null;
      let maxResults = Infinity;
      const query = {
        orderBy(field) { sortField = field; return query; },
        limit(count) { maxResults = count; return query; },
        onSnapshot(callback, onError) {
          const emit = () => {
            try {
              const entries = Object.entries(read()[collectionName] || {});
              const documents = entries.map(([id, value]) => ({id, data: () => value}));
              if (sortField) {
                documents.sort((left, right) =>
                  (right.data()[sortField] || 0) - (left.data()[sortField] || 0));
              }
              callback({docs: documents.slice(0, maxResults)});
            } catch (error) {
              if (onError) onError(error);
            }
          };
          listeners.add(emit);
          emit();
          return () => listeners.delete(emit);
        },
        async add(value) {
          const id = crypto.randomUUID();
          const data = read();
          data[collectionName] ||= {};
          data[collectionName][id] = value;
          write(data);
          return {id};
        },
        doc(id) { return documentReference(collectionName, id); }
      };
      return query;
    }
  };
}

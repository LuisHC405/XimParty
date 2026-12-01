const DB_NAME = "ximparty-audio-library";
const STORE_NAME = "tracks";

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME, {keyPath: "id"});
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Falha ao abrir biblioteca de áudio."));
  });
}

async function run(mode, action) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, mode);
      const request = action(tx.objectStore(STORE_NAME));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Falha ao acessar biblioteca de áudio."));
      tx.onabort = () => reject(tx.error || new Error("Operação de áudio cancelada."));
    });
  } finally {
    db.close();
  }
}

export function createAudioLibrary() {
  return {
    list: () => run("readonly", store => store.getAll()),
    save: record => run("readwrite", store => store.put(record)),
    remove: id => run("readwrite", store => store.delete(id))
  };
}

export function createToolsStore(indexedDB) {
  let database;

  function open() {
    if (!database) {
      database = new Promise((resolve, reject) => {
        const request = indexedDB.open("centrum-narzedzia", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("tools", { keyPath: "id" });
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    }
    return database;
  }

  async function run(mode, operation) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction("tools", mode);
      const request = operation(transaction.objectStore("tools"));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  }

  return {
    list: () => run("readonly", store => store.getAll()),
    save: tool => run("readwrite", store => store.add(tool)),
    remove: id => run("readwrite", store => store.delete(id)),
    close: () => database?.then(db => db.close()).catch(() => {}),
  };
}

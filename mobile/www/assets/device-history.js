// The server supplies a bounded page with increasing IDs. Older rows stay in this origin.
window.EduDeviceHistory = async function (server, sessionId, page, before = null) {
  const incoming = page?.messages || [];
  if (!page?.generation || !window.indexedDB) return incoming;
  const key = JSON.stringify([server, sessionId]);
  return new Promise((resolve) => {
    const open = indexedDB.open('edupilot-device-history', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('threads');
    open.onerror = open.onblocked = () => resolve(incoming);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('threads', 'readwrite');
      const threads = tx.objectStore('threads');
      const read = threads.get(key);
      let messages = incoming;
      read.onsuccess = () => {
        const saved = read.result;
        const prior = saved?.generation === page.generation ? saved.messages : [];
        // Rewind replaces the overlapping tail. A course reset changes the generation.
        const cutoff = before ?? incoming[0]?.id;
        messages = prior.filter(m => m.id < cutoff).concat(incoming);
        threads.put({ generation: page.generation, messages }, key);
      };
      tx.oncomplete = () => { db.close(); resolve(messages); };
      tx.onabort = () => { db.close(); resolve(incoming); };
    };
  });
};

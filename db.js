// The last 100 alerts, kept on the phone so the app can show them. Used by both the page and the service worker.
(function (root) {
  const open = () => new Promise((resolve, reject) => {
    const r = indexedDB.open('cricanalytica', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('alerts', { keyPath: 'id' });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  const tx = async (mode, fn) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction('alerts', mode);
      const out = fn(t.objectStore('alerts'));
      t.oncomplete = () => resolve(out && 'result' in out ? out.result : undefined);
      t.onerror = () => reject(t.error);
    });
  };
  async function add(a) {
    await tx('readwrite', (s) => s.put({ ...a, read: false }));
    const all = await list();
    if (all.length > 100) await tx('readwrite', (s) => all.slice(100).forEach((x) => s.delete(x.id)));
  }
  async function list() {
    const all = (await tx('readonly', (s) => s.getAll())) || [];
    return all.sort((a, b) => (b.at || 0) - (a.at || 0));
  }
  const markRead = (id) => tx('readwrite', (s) => {
    const g = s.get(id);
    g.onsuccess = () => { if (g.result) s.put({ ...g.result, read: true }); };
  });
  const clear = () => tx('readwrite', (s) => s.clear());
  root.CricDB = { add, list, markRead, clear };
})(self);

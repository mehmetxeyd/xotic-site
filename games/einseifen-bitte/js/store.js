// Settings and career in localStorage, painted trains in IndexedDB. Everything stays in this browser.
const KEY = 'einseifen', DEF = { quality: 'auto', all: .9, voice: 1, amb: .8, sens: 1, fov: 74, invert: false, train: true, hints: true, bend: true, lang: 0, career: null, ducks: 0, best: {} };
let mem = null; export const S = { ...DEF }; try { mem = JSON.parse(localStorage.getItem(KEY)); } catch { } Object.assign(S, mem || {});
export const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { } };
export const fresh = () => ({ money: 0, level: 0, own: {}, washed: 0, pfand: 0, litres: 0, time: 0 }); S.career ||= fresh();
let db = null; const ram = new Map(); export let lasting = true;
const open = () => db ||= new Promise((ok, no) => { try { const r = indexedDB.open(KEY, 1); r.onupgradeneeded = () => { r.result.createObjectStore('builds', { keyPath: 'id' }); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked')); } catch (e) { no(e); } });
const run = (mode, f) => open().then(d => new Promise((ok, no) => { const t = d.transaction('builds', mode), q = f(t.objectStore('builds')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }));
// private windows and some embeds have no database: keep pieces for this visit instead
export async function put(b) { try { await run('readwrite', s => s.put(b)); } catch { lasting = false; ram.set(b.id, b); } return b; }
export async function get(id) { if (ram.has(id)) return ram.get(id); try { return await run('readonly', s => s.get(id)); } catch { lasting = false; return null; } }
export async function del(id) { ram.delete(id); try { await run('readwrite', s => s.delete(id)); } catch { lasting = false; } }
export async function all() { let l = []; try { l = await run('readonly', s => s.getAll()); } catch { lasting = false; } return [...l, ...ram.values()].filter(b => b.id !== 'job').sort((a, b) => b.date - a.date); }

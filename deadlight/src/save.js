// Saves live in IndexedDB and localStorage, and never throw.
const DB = 'deadlight', ST = 'saves';
const open = () => new Promise((ok, no) => { try { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); } catch (e) { no(e); } });
const tx = async (m, f) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction(ST, m), q = f(t.objectStore(ST)); t.oncomplete = () => { ok(q.result); d.close(); }; t.onerror = t.onabort = () => { no(t.error); d.close(); }; }); };
// Every value carries the time it was written and goes to both stores. localStorage is written at once, so it holds even when the page is closing and IndexedDB has no time to finish; reading takes the newer of the two.
export async function put(k, v) { const s = JSON.stringify({ at: Date.now(), v }); let ok = false; try { localStorage.setItem(DB + k, s); ok = true; } catch { } try { await tx('readwrite', o => o.put(s, k)); ok = true; } catch { } return ok; }
const read = s => { try { const o = s ? JSON.parse(s) : null; return o && (o.at && 'v' in o ? o : { at: 0, v: o }); } catch { return null; } };
export async function get(k) { let a = null, b = null; try { a = read(await tx('readonly', o => o.get(k))); } catch { } try { b = read(localStorage.getItem(DB + k)); } catch { } return (b && (!a || b.at > a.at) ? b : a)?.v ?? null; }
export async function del(k) { try { await tx('readwrite', o => o.delete(k)); } catch { } try { localStorage.removeItem(DB + k); } catch { } }
export const b64 = { to: a => { let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s); }, from: s => Uint8Array.from(atob(s), c => c.charCodeAt(0)) };
export const pack = bits => { const o = new Uint8Array(Math.ceil(bits.length / 8)); for (let i = 0; i < bits.length; i++) if (bits[i]) o[i >> 3] |= 1 << (i & 7); return b64.to(o); }, unpack = (s, n) => { const a = b64.from(s), o = new Uint8Array(n); for (let i = 0; i < n; i++) o[i] = a[i >> 3] >> (i & 7) & 1; return o; };

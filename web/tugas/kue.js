// Sesi login dari cookie Business Manager (sama dengan Raksa & Stock Opname).
import { createClient } from "@supabase/supabase-js";
export const SB_URL = "https://huewrdenasnocclygtwv.supabase.co";
const SB_KEY = "sb_publishable_Z3O0eB9HC7meiIcgyb7qlg_tbt6V8d5";
const kue = (() => {
  const MAX = 3180, PRE = "base64-";
  const semua = () => { const o = {}; document.cookie.split("; ").forEach((c) => { if (!c) return; const i = c.indexOf("="); try { o[decodeURIComponent(c.slice(0, i))] = decodeURIComponent(c.slice(i + 1)); } catch {} }); return o; };
  const keB64 = (t) => { const b = new TextEncoder().encode(t); let bin = ""; for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  const dariB64 = (t) => { const s = t.replace(/-/g, "+").replace(/_/g, "/"), bin = atob(s + "===".slice((s.length + 3) % 4)); return new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0))); };
  const tulis = (n, v, umur) => { document.cookie = `${encodeURIComponent(n)}=${encodeURIComponent(v)}; Path=/; Max-Age=${umur}; SameSite=Lax; Secure`; };
  const potongan = (c, k) => Object.keys(c).filter((n) => n.indexOf(k + ".") === 0 && /^\d+$/.test(n.slice(k.length + 1)));
  return {
    getItem(k) { const c = semua(); let v = c[k]; if (!v) { const ps = []; for (let i = 0; c[k + "." + i]; i++) ps.push(c[k + "." + i]); v = ps.join(""); }
      if (!v) return null; try { return v.indexOf(PRE) === 0 ? dariB64(v.slice(PRE.length)) : v; } catch { return null; } },
    setItem(k, nilai) { const isi = PRE + keB64(nilai), c = semua();
      if (isi.length <= MAX) { tulis(k, isi, 34560000); potongan(c, k).forEach((n) => tulis(n, "", 0)); return; }
      if (c[k] !== undefined) tulis(k, "", 0);
      const n = Math.ceil(isi.length / MAX); for (let i = 0; i < n; i++) tulis(k + "." + i, isi.slice(i * MAX, (i + 1) * MAX), 34560000);
      potongan(c, k).filter((x) => +x.slice(k.length + 1) >= n).forEach((x) => tulis(x, "", 0)); },
    removeItem(k) { const c = semua(); if (c[k] !== undefined) tulis(k, "", 0); potongan(c, k).forEach((n) => tulis(n, "", 0)); },
  };
})();
export const sb = createClient(SB_URL, SB_KEY, { auth: { storage: kue, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });

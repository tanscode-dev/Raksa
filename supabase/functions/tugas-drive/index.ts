// Edge Function "tugas-drive" — Tugas (Business Manager) <-> Google Drive pemilik usaha.
// File dikirim langsung dari HP/laptop ke Google (sesi unggah resumable); fungsi ini hanya menyiapkan folder, nama, dan izin.
// Rahasia: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET. Izin Google: drive.file (hanya file buatan aplikasi ini).
import { createClient } from "jsr:@supabase/supabase-js@2";

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const KUNCI_LAYANAN = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const KUNCI_ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const ID = Deno.env.get("GOOGLE_CLIENT_ID") ?? "", RAHASIA = Deno.env.get("GOOGLE_CLIENT_SECRET") ?? "";
const BM = "https://business-manager-tanscode.vercel.app";
const BALIK = `${URL_SB}/functions/v1/tugas-drive/callback`;
const G = "https://www.googleapis.com/drive/v3";
const CORS = { "Access-Control-Allow-Origin": BM, "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, range", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Expose-Headers": "content-range, accept-ranges, content-length", "Vary": "Origin" };
const balas = (status: number, isi: unknown) => new Response(JSON.stringify(isi), { status, headers: { ...CORS, "Content-Type": "application/json" } });
class Galat extends Error { constructor(pesan: string, public kode = 400) { super(pesan); } }
const admin = createClient(URL_SB, KUNCI_LAYANAN, { auth: { persistSession: false } });
// deno-lint-ignore no-explicit-any
type J = any;
async function svc(aksi: string, p: Record<string, unknown> = {}): Promise<J> {
  const { data, error } = await admin.rpc("tugas_svc", { p_aksi: aksi, p });
  if (error) throw new Error(error.message);
  return data;
}

// ------------------------------------------------------------------ token Google
const cadangan = new Map<string, { t: string; s: number }>();
async function token(c: string, baru = false): Promise<string> {
  const ada = cadangan.get(c);
  if (!baru && ada && ada.s > Date.now() + 60_000) return ada.t;
  const refresh = await svc("token", { company_id: c });
  if (!refresh) throw new Galat("Google Drive belum dihubungkan.", 409);
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ client_id: ID, client_secret: RAHASIA, refresh_token: refresh, grant_type: "refresh_token" }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (j.error === "invalid_grant") { await svc("galat", { company_id: c, putus: true, galat: "Izin Google dicabut atau kedaluwarsa." }); throw new Galat("Sambungan Google Drive terputus. Pemilik perlu menghubungkannya lagi di Pengaturan.", 409); }
    throw new Galat("Google sedang tidak bisa dihubungi. Coba lagi sebentar.", 502);
  }
  cadangan.set(c, { t: j.access_token, s: Date.now() + j.expires_in * 1000 });
  return j.access_token;
}
async function google(c: string, url: string, init: RequestInit = {}): Promise<Response> {
  for (let i = 0; ; i++) {
    const r = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${await token(c, i > 0)}` } });
    if (r.status === 401 && i === 0) { await r.body?.cancel(); continue; }
    if ((r.status === 429 || r.status >= 500) && i < 3) { await r.body?.cancel(); await new Promise((s) => setTimeout(s, 400 * 2 ** i)); continue; }
    return r;
  }
}
async function pesanGoogle(c: string, r: Response): Promise<Galat> {
  const j = await r.json().catch(() => ({})); const alasan = j?.error?.errors?.[0]?.reason ?? "";
  if (/storageQuota/i.test(alasan)) { await svc("galat", { company_id: c, galat: "Google Drive penuh." }); return new Galat("Google Drive penuh. Minta Pemilik mengosongkan atau menambah kapasitasnya.", 507); }
  console.error("google", r.status, alasan, j?.error?.message);
  return new Galat("Google Drive menolak permintaan. Coba lagi sebentar.", 502);
}

// ------------------------------------------------------------------ folder
const aman = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-").trim().slice(0, 110) || "Tanpa nama";
const JENIS: Record<string, string> = { FOTO_PRODUK: "Foto produk", UPLOAD_FOTO: "Upload foto", UPLOAD_PRODUK: "Upload produk", KONTEN: "Konten", LAINNYA: "Lainnya" };
const PASAR: Record<string, string> = { shopee: "Shopee", tiktok: "TikTok", lazada: "Lazada", tokopedia: "Tokopedia" };
const namaToko = (t: string) => { const i = t.indexOf("|"); return i < 0 ? t : `${PASAR[t.slice(0, i)] ?? t.slice(0, i)} ${t.slice(i + 1)}`; };
const sehat = new Map<string, number>();
async function folderSehat(c: string, id: string): Promise<boolean> {
  if ((sehat.get(id) ?? 0) > Date.now()) return true;
  const r = await google(c, `${G}/files/${id}?fields=id,trashed`);
  if (r.status === 404) { await r.body?.cancel(); return false; }
  if (!r.ok) throw await pesanGoogle(c, r);
  if ((await r.json()).trashed) return false;
  sehat.set(id, Date.now() + 60_000); return true;
}
async function satuFolder(c: string, jalur: string, nama: string, induk: string | null): Promise<string> {
  const ada = await svc("folder", { company_id: c, jalur });
  if (ada?.drive_id) { if (await folderSehat(c, ada.drive_id)) return ada.drive_id; await svc("folder_hapus", { company_id: c, jalur }); }
  const r = await google(c, `${G}/files?fields=id`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: nama, mimeType: "application/vnd.google-apps.folder", ...(induk ? { parents: [induk] } : {}) }) });
  if (!r.ok) throw await pesanGoogle(c, r);
  const id = (await r.json()).id as string;
  const menang = await svc("folder_simpan", { company_id: c, jalur, drive_id: id, nama });
  // dua unggahan bersamaan membuat folder yang sama: pakai yang pertama, hapus yang kosong
  if (menang !== id) { const h = await google(c, `${G}/files/${id}`, { method: "DELETE" }); await h.body?.cancel(); }
  sehat.set(menang, Date.now() + 300_000);
  return menang;
}
async function folderUntuk(f: J): Promise<string> {
  const c = f.company_id, panduanBersama = f.peran === "PANDUAN" && f.banyak;
  const urut: [string, string][] = [];
  if (f.susunan === "toko") urut.push([`toko:${f.toko}`, aman(namaToko(f.toko))]);
  if (f.susunan === "jenis") urut.push([`jenis:${f.jenis}`, JENIS[f.jenis] ?? f.jenis]);
  if (f.susunan === "orang") urut.push(panduanBersama ? ["orang:bersama", "Panduan bersama"] : [`orang:${f.orang}`, aman(f.orang)]);
  urut.push([`bulan:${f.bulan}`, f.bulan]);
  urut.push(panduanBersama ? [`grup:${f.grup_id}`, aman(`${f.judul} - Panduan (T${f.nomor})`)] : [`tugas:${f.tid}`, aman(`${f.judul} - ${f.orang} (T${f.nomor})`)]);
  if (!panduanBersama) urut.push(f.peran === "PANDUAN" ? ["atasan", "Dari atasan"] : ["hasil", "Hasil"]);
  let id = await satuFolder(c, "/", "BM Tugas", null), jalur = "";
  for (const [k, nama] of urut) { jalur += "/" + k; id = await satuFolder(c, jalur, nama, id); }
  return id;
}

// ------------------------------------------------------------------ tautan Drive: siapa saja yang punya tautannya bisa melihat, supaya foto & video tidak lewat Supabase
const dilarang = new Set<string>(); // Google menolak berbagi: file tetap dibuka lewat fungsi ini
async function catatPublik(p_ids: string[], p_tandai: string[] = [], p_nilai = true): Promise<J[]> {
  const { data, error } = await admin.rpc("svc_tugas_publik", { p_ids, p_tandai, p_nilai }); if (error) throw new Error(error.message); return data;
}
// kembalikan id file -> id Drive untuk yang sudah dibagikan; yang belum (file lama) dibagikan bertahap
async function bagikan(ids: string[]): Promise<Record<string, string>> {
  try {
    const f = await catatPublik(ids), baru: string[] = [];
    await Promise.all(f.filter((x) => !x.publik && !dilarang.has(x.id)).slice(0, 12).map(async (x) => {
      const r = await google(x.company_id, `${G}/files/${x.drive_id}/permissions?fields=id`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "anyone", role: "reader", allowFileDiscovery: false }) });
      await r.body?.cancel(); if (r.ok) { x.publik = true; baru.push(x.id); } else { dilarang.add(x.id); console.error("bagikan", r.status); }
    }));
    if (baru.length) await catatPublik([], baru);
    return Object.fromEntries(f.filter((x) => x.publik).map((x) => [x.id, x.drive_id]));
  } catch (e) { console.error("bagikan", (e as Error).message); return {}; }
}

// ------------------------------------------------------------------ tautan sementara bertanda tangan (untuk <img>, <video>, unduh)
let kunciT: CryptoKey | null = null;
async function tanda(isi: string): Promise<string> {
  kunciT ??= await crypto.subtle.importKey("raw", new TextEncoder().encode("berkas:" + await svc("kunci")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const b = new Uint8Array(await crypto.subtle.sign("HMAC", kunciT, new TextEncoder().encode(isi)));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
const sama = (a: string, b: string) => { if (a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; };

async function buka(req: Request, u: URL): Promise<Response> {
  const f = u.searchParams.get("f") ?? "", e = u.searchParams.get("e") ?? "", t = u.searchParams.get("t") ?? "", k = u.searchParams.get("k") ?? "mini";
  if (!/^[0-9a-f-]{36}$/.test(f) || Number(e) < Date.now() / 1000 || !sama(t, await tanda(`${f}|${e}`))) throw new Galat("Tautan sudah kedaluwarsa. Muat ulang halaman.", 403);
  const d = await svc("file", { id: f });
  if (!d?.drive_id || !["AKTIF", "ULANG"].includes(d.status)) throw new Galat("File tidak ditemukan.", 404);
  const c = d.company_id, simpan = { ...CORS, "Cache-Control": k === "asli" || k === "unduh" ? "private, no-cache" : "private, max-age=3000", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
  if (k === "mini" || k === "besar") {
    const r = await google(c, `${G}/files/${d.drive_id}?fields=thumbnailLink,trashed,mimeType,size`);
    if (r.status === 404) throw new Galat("File sudah dihapus dari Google Drive.", 410);
    if (!r.ok) throw await pesanGoogle(c, r);
    const m = await r.json();
    if (m.trashed) throw new Galat("File sudah dihapus dari Google Drive.", 410);
    if (m.thumbnailLink) {
      const g = await google(c, m.thumbnailLink.replace(/=s\d+$/, k === "mini" ? "=s400" : "=s1600"));
      if (g.ok) return new Response(g.body, { headers: { ...simpan, "Content-Type": g.headers.get("content-type") ?? "image/jpeg" } });
      await g.body?.cancel();
    }
    // gambar kecil dari Google belum siap: pakai aslinya bila tidak terlalu besar
    if (!/^image\/(jpeg|png|webp|gif)$/.test(m.mimeType) || Number(m.size) > 8_000_000) throw new Galat("Pratinjau belum siap.", 404);
  }
  if (!(await folderSehat(c, d.drive_id))) throw new Galat("File ini sudah dihapus dari Google Drive. Kalau belum 30 hari, masih bisa dipulihkan dari Sampah di Drive.", 410);
  const tampil = /^(image\/(jpeg|png|webp|gif|heic|heif)|video\/|audio\/|application\/pdf$)/.test(d.mime ?? "") && k !== "unduh";
  const rentang = req.headers.get("range");
  const r = await google(c, `${G}/files/${d.drive_id}?alt=media`, rentang ? { headers: { Range: rentang } } : {});
  if (r.status === 404) throw new Galat("File sudah dihapus dari Google Drive.", 410);
  if (!r.ok) throw await pesanGoogle(c, r);
  const h = new Headers({ ...simpan, "Content-Type": tampil ? d.mime : "application/octet-stream", "Accept-Ranges": "bytes", "Content-Disposition": `${tampil ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(d.nama)}` });
  for (const x of ["content-length", "content-range"]) { const v = r.headers.get(x); if (v) h.set(x, v); }
  return new Response(r.body, { status: r.status, headers: h });
}

async function callback(u: URL): Promise<Response> {
  const pulang = (h: string) => new Response(null, { status: 302, headers: { Location: `${BM}/raksa/tugas/#setelan/${h}` } });
  try {
    if (u.searchParams.get("error")) return pulang("batal");
    const state = u.searchParams.get("state") ?? "", kode = u.searchParams.get("code") ?? "";
    if (!/^[0-9a-f-]{36}$/.test(state) || !kode) return pulang("gagal");
    const st = await svc("state", { state });
    if (!st) return pulang("kedaluwarsa");
    const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ client_id: ID, client_secret: RAHASIA, code: kode, redirect_uri: BALIK, grant_type: "authorization_code" }) });
    const j = await r.json();
    if (!r.ok || !j.refresh_token) { console.error("tukar kode", j.error); return pulang("gagal"); }
    if (!String(j.scope ?? "").split(" ").includes("https://www.googleapis.com/auth/drive.file")) return pulang("izin");
    let email = ""; try { email = JSON.parse(atob(j.id_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).email ?? ""; } catch { /* tanpa email */ }
    await svc("sambung", { company_id: st.company_id, refresh_token: j.refresh_token, email });
    cadangan.delete(st.company_id);
    await satuFolder(st.company_id, "/", "BM Tugas", null);
    return pulang("terhubung");
  } catch (e) { console.error("callback", (e as Error).message); return pulang("gagal"); }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const u = new URL(req.url);
  try {
    if (req.method === "GET" && u.pathname.endsWith("/callback")) return await callback(u);
    if (req.method === "GET" && u.pathname.endsWith("/buka")) {
      try { return await buka(req, u); }
      catch (x) { if (x instanceof Galat && req.headers.get("sec-fetch-mode") === "navigate") return new Response(x.message, { status: x.kode, headers: { "Content-Type": "text/plain; charset=utf-8" } }); throw x; }
    }
    if (req.method !== "POST") return balas(405, { pesan: "Metode tidak didukung." });
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: { user } } = await admin.auth.getUser(jwt);
    if (!user) return balas(401, { pesan: "Silakan masuk dulu." });
    const saya = createClient(URL_SB, KUNCI_ANON, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${jwt}` } } });
    const rpc = async (nama: string, a: Record<string, unknown> = {}) => { const { data, error } = await saya.rpc(nama, a); if (error) throw new Galat(error.message, error.code === "42501" ? 403 : 400); return data as J; };
    const b = await req.json().catch(() => ({}));
    if (b.aksi === "status") return balas(200, { siap: !!(ID && RAHASIA), balik: BALIK });
    if (b.aksi === "hubungkan") {
      if (!ID || !RAHASIA) throw new Galat("Kunci Google belum dipasang di Supabase.", 409);
      const state = await rpc("tugas_drive_mulai");
      return balas(200, { url: "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({ client_id: ID, redirect_uri: BALIK, response_type: "code", scope: "openid email https://www.googleapis.com/auth/drive.file", access_type: "offline", prompt: "consent select_account", state }) });
    }
    if (b.aksi === "tautan") {
      const boleh = await rpc("tugas_file_boleh", { p_ids: (Array.isArray(b.ids) ? b.ids : []).slice(0, 600) }) as string[];
      const e = Math.floor(Date.now() / 1000) + 3600;
      return balas(200, { e, d: await bagikan(boleh), t: Object.fromEntries(await Promise.all(boleh.map(async (i) => [i, await tanda(`${i}|${e}`)]))) });
    }
    if (b.aksi === "mulai") {
      const s = await rpc("tugas_unggah_siap", { p: b.p });
      const f = await svc("file", { id: s.id });
      const folder = await folderUntuk(f);
      const r = await google(f.company_id, "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,size,mimeType", {
        method: "POST", headers: { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": f.mime || "application/octet-stream", "X-Upload-Content-Length": String(f.ukuran), Origin: BM },
        body: JSON.stringify({ name: f.nama, parents: [folder], appProperties: { bmf: f.id } }) });
      if (!r.ok) throw await pesanGoogle(f.company_id, r);
      await r.body?.cancel();
      return balas(200, { id: f.id, nama: f.nama, url: r.headers.get("location") });
    }
    if (b.aksi === "namai") {
      // kode SKU diganti: samakan nama file di Drive dengan nama di aplikasi
      const boleh = await rpc("tugas_file_boleh", { p_ids: (Array.isArray(b.ids) ? b.ids : []).slice(0, 200) }) as string[];
      let gagal = 0;
      for (let i = 0; i < boleh.length; i += 5) await Promise.all(boleh.slice(i, i + 5).map(async (id) => {
        const f = await svc("file", { id }); if (!f?.drive_id) return;
        const r = await google(f.company_id, `${G}/files/${f.drive_id}?fields=id`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: f.nama }) });
        if (!r.ok) gagal++; await r.body?.cancel();
      }));
      if (gagal) throw new Galat(`${gagal} nama file di Google Drive belum berubah. Ganti kodenya sekali lagi.`, 502);
      return balas(200, { ok: true });
    }
    if (b.aksi === "selesai" || b.aksi === "buang") {
      const f = /^[0-9a-f-]{36}$/.test(b.id ?? "") ? await svc("file", { id: b.id }) : null;
      if (!f || f.oleh !== user.id) throw new Galat("File tidak ditemukan.", 404);
      if (b.aksi === "buang") {
        if (f.status === "DIHAPUS" && f.drive_id) { if (f.publik) { const h = await google(f.company_id, `${G}/files/${f.drive_id}/permissions/anyoneWithLink`, { method: "DELETE" }); await h.body?.cancel(); await catatPublik([], [f.id], false); } const r = await google(f.company_id, `${G}/files/${f.drive_id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: '{"trashed":true}' }); await r.body?.cancel(); }
        return balas(200, { ok: true });
      }
      if (f.status === "AKTIF") return balas(200, { ok: true });
      // jangan percaya id dari browser: file harus memakai tanda yang kita pasang
      const kol = "id,size,mimeType,appProperties,parents,trashed"; let d: J = null;
      if (/^[A-Za-z0-9_-]{10,100}$/.test(b.drive_id ?? "")) { const r = await google(f.company_id, `${G}/files/${b.drive_id}?fields=${kol}`); if (r.ok) d = await r.json(); else await r.body?.cancel(); }
      for (let i = 0; (!d || d.appProperties?.bmf !== f.id) && i < 4; i++) {
        if (i) await new Promise((s) => setTimeout(s, 700 * i));
        const r = await google(f.company_id, `${G}/files?` + new URLSearchParams({ q: `appProperties has { key='bmf' and value='${f.id}' } and trashed = false`, fields: `files(${kol})`, pageSize: "1" }));
        if (!r.ok) throw await pesanGoogle(f.company_id, r);
        d = (await r.json()).files?.[0] ?? null;
      }
      if (!d || d.appProperties?.bmf !== f.id || d.trashed) throw new Galat("File belum sampai di Google Drive. Unggah ulang.", 409);
      await svc("file_selesai", { id: f.id, drive_id: d.id, folder_id: d.parents?.[0] ?? null, ukuran: d.size ?? null, mime: d.mimeType });
      await bagikan([f.id]);
      return balas(200, { ok: true });
    }
    return balas(400, { pesan: "Permintaan tidak dikenal." });
  } catch (e) {
    if (e instanceof Galat) return balas(e.kode, { pesan: e.message });
    console.error((e as Error).message);
    return balas(500, { pesan: "Ada gangguan di server. Coba lagi sebentar." });
  }
});

// Edge Function "raksa-bukti" — foto & video bukti kasus Raksa <-> Google Drive pemilik usaha.
// Sambungan Google (token, folder) milik Tugas dipakai bersama lewat tugas_svc; catatan file ada di tabel raksa_bukti.
// File dikirim langsung dari HP/laptop ke Google; fungsi ini hanya menyiapkan folder, nama, dan izin.
import { createClient } from "jsr:@supabase/supabase-js@2";

const URL_SB = Deno.env.get("SUPABASE_URL")!;
const KUNCI_LAYANAN = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const KUNCI_ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const ID = Deno.env.get("GOOGLE_CLIENT_ID") ?? "", RAHASIA = Deno.env.get("GOOGLE_CLIENT_SECRET") ?? "";
const BM = "https://business-manager-tanscode.vercel.app";
const G = "https://www.googleapis.com/drive/v3";
const CORS = { "Access-Control-Allow-Origin": BM, "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, range", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Expose-Headers": "content-range, accept-ranges, content-length", "Vary": "Origin" };
const balas = (status: number, isi: unknown) => new Response(JSON.stringify(isi), { status, headers: { ...CORS, "Content-Type": "application/json" } });
class Galat extends Error { constructor(pesan: string, public kode = 400) { super(pesan); } }
const admin = createClient(URL_SB, KUNCI_LAYANAN, { auth: { persistSession: false } });
// deno-lint-ignore no-explicit-any
type J = any;
const panggil = (fn: string) => async (aksi: string, p: Record<string, unknown> = {}): Promise<J> => {
  const { data, error } = await admin.rpc(fn, { p_aksi: aksi, p });
  if (error) throw new Error(error.message);
  return data;
};
const svc = panggil("raksa_bukti_svc"), drv = panggil("tugas_svc");

// ------------------------------------------------------------------ token Google
const cadangan = new Map<string, { t: string; s: number }>();
async function token(c: string, baru = false): Promise<string> {
  const ada = cadangan.get(c);
  if (!baru && ada && ada.s > Date.now() + 60_000) return ada.t;
  const refresh = await drv("token", { company_id: c });
  if (!refresh) throw new Galat("Google Drive belum dihubungkan.", 409);
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ client_id: ID, client_secret: RAHASIA, refresh_token: refresh, grant_type: "refresh_token" }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (j.error === "invalid_grant") { await drv("galat", { company_id: c, putus: true, galat: "Izin Google dicabut atau kedaluwarsa." }); throw new Galat("Sambungan Google Drive terputus. Pemilik perlu menghubungkannya lagi di Pengaturan.", 409); }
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
  if (/storageQuota/i.test(alasan)) { await drv("galat", { company_id: c, galat: "Google Drive penuh." }); return new Galat("Google Drive penuh. Minta Pemilik mengosongkan atau menambah kapasitasnya.", 507); }
  console.error("google", r.status, alasan, j?.error?.message);
  return new Galat("Google Drive menolak permintaan. Coba lagi sebentar.", 502);
}

// ------------------------------------------------------------------ folder: BM Raksa / Retur / 24-12-2026 / <nomor pesanan>
const aman = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-").trim().slice(0, 110) || "Tanpa nama";
const JENIS: Record<string, string> = { KONFIRMASI: "Konfirmasi", KOMPLAIN: "Komplain", RETUR: "Retur", RUSAK: "Barang rusak", MASUK: "Barang masuk" };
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
  const ada = await drv("folder", { company_id: c, jalur });
  if (ada?.drive_id) { if (await folderSehat(c, ada.drive_id)) return ada.drive_id; await drv("folder_hapus", { company_id: c, jalur }); }
  const r = await google(c, `${G}/files?fields=id`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: nama, mimeType: "application/vnd.google-apps.folder", ...(induk ? { parents: [induk] } : {}) }) });
  if (!r.ok) throw await pesanGoogle(c, r);
  const id = (await r.json()).id as string;
  const menang = await drv("folder_simpan", { company_id: c, jalur, drive_id: id, nama });
  // dua unggahan bersamaan membuat folder yang sama: pakai yang pertama, hapus yang kosong
  if (menang !== id) { const h = await google(c, `${G}/files/${id}`, { method: "DELETE" }); await h.body?.cancel(); }
  sehat.set(menang, Date.now() + 300_000);
  return menang;
}
async function folderUntuk(f: J): Promise<string> {
  const c = f.company_id, akar = await satuFolder(c, "/raksa", "BM Raksa", null);
  // formulir belum disimpan: nomor pesanannya belum pasti, jadi ditaruh sementara lalu dipindah
  if (!f.disimpan) return await satuFolder(c, "/raksa/sementara", "Belum disimpan", akar);
  const jenis = await satuFolder(c, `/raksa/${f.jenis}`, JENIS[f.jenis] ?? aman(f.jenis), akar), hari = await satuFolder(c, `/raksa/${f.jenis}/${f.tgl}`, f.tgl, jenis), acuan = aman(f.acuan ?? "Tanpa nomor");
  return await satuFolder(c, `/raksa/${f.jenis}/${f.tgl}/${acuan}`, acuan, hari);
}
const ubah = async (f: J, isi: Record<string, unknown>) => { const r = await google(f.company_id, `${G}/files/${f.drive_id}?fields=id`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(isi) }); await r.body?.cancel(); return r.ok || r.status === 404; };
// tautan Drive: siapa saja yang punya tautannya bisa melihat, supaya video tidak lewat Supabase. Gagal (mis. dilarang Google Workspace) = tetap dibuka lewat fungsi ini
async function bagikan(f: J): Promise<boolean> {
  const r = await google(f.company_id, `${G}/files/${f.drive_id}/permissions?fields=id`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "anyone", role: "reader", allowFileDiscovery: false }) });
  if (!r.ok) console.error("bagikan", r.status); await r.body?.cancel(); return r.ok;
}
// tutup tautannya dulu: file di Sampah masih bisa dibuka lewat tautan
async function keSampah(f: J) {
  if (f.publik) { const r = await google(f.company_id, `${G}/files/${f.drive_id}/permissions/anyoneWithLink`, { method: "DELETE" }); await r.body?.cancel(); }
  await ubah(f, { trashed: true });
}
// samakan nama & folder di Drive dengan catatan
async function rapikan(id: string): Promise<boolean> {
  const f = await svc("file", { id }); if (!f?.drive_id || f.status !== "AKTIF") return true;
  const folder = await folderUntuk(f), p = new URLSearchParams({ fields: "id" });
  const l = await google(f.company_id, `${G}/files/${f.drive_id}?fields=parents`); if (l.status === 404) { await l.body?.cancel(); await svc("rapi", { id, folder_id: f.folder_id }); return true; }
  if (!l.ok) { await l.body?.cancel(); return false; }
  const lama = ((await l.json()).parents ?? []) as string[];
  if (!lama.includes(folder)) { p.set("addParents", folder); if (lama.length) p.set("removeParents", lama.join(",")); }
  const r = await google(f.company_id, `${G}/files/${f.drive_id}?${p}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: f.nama }) }); await r.body?.cancel();
  if (r.ok) await svc("rapi", { id, folder_id: folder, publik: f.publik || await bagikan(f) }); return r.ok;
}
async function namai(ids: string[]): Promise<number> {
  let gagal = 0;
  for (let i = 0; i < ids.length; i += 5) await Promise.all(ids.slice(i, i + 5).map(async (id) => { if (!(await rapikan(id).catch((e) => { console.error("rapikan", (e as Error).message); return false; }))) gagal++; }));
  return gagal;
}
// file dari formulir yang tidak jadi disimpan
async function bersihkan(c: string) {
  try {
    const s = await svc("sisa", { company_id: c });
    for (const id of s?.buang ?? []) { const f = await svc("file", { id }); if (f?.drive_id) await keSampah(f); }
    if (s?.namai?.length) await namai(s.namai);
  } catch (e) { console.error("bersihkan", (e as Error).message); }
}

// ------------------------------------------------------------------ tautan sementara bertanda tangan
let kunciT: CryptoKey | null = null;
async function tanda(isi: string): Promise<string> {
  kunciT ??= await crypto.subtle.importKey("raw", new TextEncoder().encode("raksa-bukti:" + await drv("kunci")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const b = new Uint8Array(await crypto.subtle.sign("HMAC", kunciT, new TextEncoder().encode(isi)));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
const sama = (a: string, b: string) => { if (a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; };

async function buka(req: Request, u: URL): Promise<Response> {
  const f = u.searchParams.get("f") ?? "", e = u.searchParams.get("e") ?? "", t = u.searchParams.get("t") ?? "", k = u.searchParams.get("k") ?? "mini";
  if (!/^[0-9a-f-]{36}$/.test(f) || Number(e) < Date.now() / 1000 || !sama(t, await tanda(`${f}|${e}`))) throw new Galat("Tautan sudah kedaluwarsa. Muat ulang halaman.", 403);
  const d = await svc("file", { id: f });
  if (!d?.drive_id || d.status !== "AKTIF") throw new Galat("File tidak ditemukan.", 404);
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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const u = new URL(req.url);
  try {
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
    if (b.aksi === "tautan") {
      const boleh = await rpc("raksa_bukti_boleh", { p_ids: (Array.isArray(b.ids) ? b.ids : []).slice(0, 300) }) as string[];
      const e = Math.floor(Date.now() / 1000) + 3600;
      return balas(200, { e, t: Object.fromEntries(await Promise.all(boleh.map(async (i) => [i, await tanda(`${i}|${e}`)]))) });
    }
    if (b.aksi === "mulai") {
      const s = await rpc("raksa_bukti_siap", { p: b.p });
      const f = await svc("file", { id: s.id });
      const folder = await folderUntuk(f);
      const r = await google(f.company_id, "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,size,mimeType", {
        method: "POST", headers: { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": f.mime || "application/octet-stream", "X-Upload-Content-Length": String(f.ukuran), Origin: BM },
        body: JSON.stringify({ name: f.nama, parents: [folder], appProperties: { bmr: f.id } }) });
      if (!r.ok) throw await pesanGoogle(f.company_id, r);
      await r.body?.cancel();
      return balas(200, { id: f.id, nama: f.nama, url: r.headers.get("location") });
    }
    if (b.aksi === "selesai") {
      const f = /^[0-9a-f-]{36}$/.test(b.id ?? "") ? await svc("file", { id: b.id }) : null;
      if (!f || f.oleh !== user.id || f.status === "DIHAPUS") throw new Galat("File tidak ditemukan.", 404);
      if (f.status === "AKTIF") return balas(200, { ok: true });
      // jangan percaya id dari browser: file harus memakai tanda yang kita pasang
      const kol = "id,name,size,mimeType,appProperties,parents,trashed"; let d: J = null;
      if (/^[A-Za-z0-9_-]{10,100}$/.test(b.drive_id ?? "")) { const r = await google(f.company_id, `${G}/files/${b.drive_id}?fields=${kol}`); if (r.ok) d = await r.json(); else await r.body?.cancel(); }
      for (let i = 0; (!d || d.appProperties?.bmr !== f.id) && i < 4; i++) {
        if (i) await new Promise((s) => setTimeout(s, 700 * i));
        const r = await google(f.company_id, `${G}/files?` + new URLSearchParams({ q: `appProperties has { key='bmr' and value='${f.id}' } and trashed = false`, fields: `files(${kol})`, pageSize: "1" }));
        if (!r.ok) throw await pesanGoogle(f.company_id, r);
        d = (await r.json()).files?.[0] ?? null;
      }
      if (!d || d.appProperties?.bmr !== f.id || d.trashed) throw new Galat("File belum sampai di Google Drive. Unggah ulang.", 409);
      await svc("selesai", { id: f.id, drive_id: d.id, folder_id: d.parents?.[0] ?? null, ukuran: d.size ?? null, mime: d.mimeType });
      const baru = await svc("file", { id: f.id }); if (baru.disimpan) await namai([f.id]);
      await bersihkan(f.company_id);
      return balas(200, { ok: true });
    }
    if (b.aksi === "simpan") {
      const ids = await rpc("raksa_bukti_simpan", { p_kunci: String(b.kunci ?? ""), p_jenis: String(b.jenis ?? ""), p_acuan: String(b.acuan ?? ""), p_tanggal: /^\d{4}-\d\d-\d\dT/.test(b.tanggal ?? "") ? b.tanggal : null }) as string[] | null;
      return balas(200, { ok: true, gagal: await namai(ids ?? []) });
    }
    if (b.aksi === "hapus") {
      await rpc("raksa_bukti_hapus", { p_id: b.id });
      const f = await svc("file", { id: b.id });
      if (f?.drive_id) await keSampah(f);
      return balas(200, { ok: true });
    }
    return balas(400, { pesan: "Permintaan tidak dikenal." });
  } catch (e) {
    if (e instanceof Galat) return balas(e.kode, { pesan: e.message });
    console.error((e as Error).message);
    return balas(500, { pesan: "Ada gangguan di server. Coba lagi sebentar." });
  }
});

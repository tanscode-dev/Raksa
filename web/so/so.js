// Stock Opname (SO) — Business Manager. Halaman terpisah, dibuka di /raksa/so/ (alamat Business Manager).
// Data di tabel so_* (Supabase Business Manager), semua perubahan lewat RPC so_*. Robot SO (GitHub) mengurus BigSeller.
import { createClient } from "@supabase/supabase-js";
import { buatXlsx, unduh } from "./xlsx.js";

const SB_URL = "https://huewrdenasnocclygtwv.supabase.co";
const SB_KEY = "sb_publishable_Z3O0eB9HC7meiIcgyb7qlg_tbt6V8d5";
const DI_BM = location.hostname === "business-manager-tanscode.vercel.app";

// ------------------------------------------------------------------ sesi login dari cookie Business Manager (sama dengan Raksa)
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
const sb = createClient(SB_URL, SB_KEY, { auth: { storage: kue, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });

// ------------------------------------------------------------------ bantuan
const $app = document.getElementById("app");
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const angka = (n) => (n == null || n === "" ? "–" : Number(n).toLocaleString("id-ID"));
const rp = (n) => (n == null ? "–" : "Rp" + Math.round(Number(n)).toLocaleString("id-ID"));
const tanda = (n) => (n == null ? "–" : (n > 0 ? "+" : "") + Number(n).toLocaleString("id-ID"));
const p2 = (n) => String(n).padStart(2, "0");
const wib = (x) => { if (!x) return "–"; const d = new Date(new Date(x).getTime() + 7 * 3600e3); return `${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p2(d.getUTCHours())}.${p2(d.getUTCMinutes())} WIB`; };
function toast(pesan, gagal) {
  const t = document.createElement("div"); t.className = "bm-toast" + (gagal ? " gagal" : ""); t.textContent = pesan;
  document.body.appendChild(t); setTimeout(() => t.remove(), gagal ? 7000 : 3500);
}
async function rpc(nama, args) {
  const { data, error } = await sb.rpc(nama, args);
  if (error) throw new Error(error.message || String(error));
  return data;
}
async function aman(fn, pesanOk) {
  try { const r = await fn(); if (pesanOk) toast(pesanOk); return r; } catch (e) { toast(e.message || String(e), true); return undefined; }
}
const konfirmasi = (judul, isi, tombol = "Lanjut", bahaya = false) => new Promise((res) => {
  const d = document.createElement("div"); d.className = "so-dlg";
  d.innerHTML = `<div class="so-dlg-k"><h3>${esc(judul)}</h3><div class="so-dlg-i">${isi}</div><div class="so-dlg-t"><button class="so-btn" data-x="0">Batal</button><button class="so-btn ${bahaya ? "so-bahaya" : "so-utama"}" data-x="1">${esc(tombol)}</button></div></div>`;
  d.addEventListener("click", (e) => { const b = e.target.closest("[data-x]"); if (b || e.target === d) { d.remove(); res(b && b.dataset.x === "1"); } });
  document.body.appendChild(d); d.querySelector('[data-x="1"]').focus();
});

const STATUS = {
  DRAF: ["Draf", ""], MENGUNCI: ["Robot mengunci…", "info"], MENGHITUNG: ["Menghitung", "warn"], REVIEW: ["Review", "info"],
  MENGIRIM: ["Robot mengirim…", "info"], SELESAI: ["Selesai", "ok"], PERLU_CEK: ["Perlu dicek", "bad"], MEMBATALKAN: ["Membatalkan…", "info"], BATAL: ["Batal", ""],
};
const chip = (st) => { const [t, k] = STATUS[st] || [st, ""]; return `<span class="so-chip ${k}">${esc(t)}</span>`; };
const LANGKAH = [["DRAF", "Pilih SKU"], ["MENGUNCI", "Kunci stok"], ["MENGHITUNG", "Hitung"], ["REVIEW", "Review & otorisasi"], ["MENGIRIM", "Kirim ke BigSeller"], ["SELESAI", "Selesai"]];
function langkah(st) {
  const urut = { DRAF: 0, MENGUNCI: 1, MENGHITUNG: 2, REVIEW: 3, MENGIRIM: 4, PERLU_CEK: 4, SELESAI: 5 };
  const i = urut[st] ?? -1;
  return `<ol class="so-langkah">${LANGKAH.map(([, t], j) => `<li class="${j < i ? "lewat" : j === i ? "kini" : ""}"><b>${j + 1}</b>${esc(t)}</li>`).join("")}</ol>`;
}

// ------------------------------------------------------------------ status
const S = { akses: null, nama: "", timer: null, capKirim: null };
function rute() { const h = location.hash.replace(/^#\/?/, "").split("/"); return { sesi: h[0] === "s" ? h[1] : null, hitung: h[2] === "hitung" || h[2] === "gudang", bagian: h[2] === "gudang" ? "GUDANG" : "RAK" }; }
window.addEventListener("hashchange", () => tampil());

async function mulai() {
  if (!DI_BM && !/localhost|127\.0\.0\.1/.test(location.hostname)) {
    $app.innerHTML = `<div class="so-kosong"><h2>Stock Opname</h2><p>Buka halaman ini dari Business Manager:</p><p><a class="so-btn so-utama" href="https://business-manager-tanscode.vercel.app/raksa/so/">Buka di Business Manager</a></p></div>`;
    return;
  }
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { $app.innerHTML = `<div class="so-kosong"><h2>Stock Opname</h2><p>Silakan masuk Business Manager dulu.</p><p><a class="so-btn so-utama" href="/login?next=/raksa/so/">Masuk</a></p></div>`; return; }
  S.uid = session.user && session.user.id;
  { const m = (session.user && session.user.user_metadata) || {}; S.nama = m.nama || m.full_name || m.name || (session.user && session.user.email) || ""; }
  S.akses = await rpc("so_akses").catch(() => null);
  if (!S.akses) { $app.innerHTML = `<div class="so-kosong"><h2>Stock Opname</h2><p>Akun ini belum punya hak <b>Stock Opname</b>. Minta pemilik mencentang Stock Opname (Input hitungan / Atur sesi / Otorisasi) di Business Manager → Pengguna &amp; Akses.</p></div>`; return; }
  tampil();
}
const bolehAtur = () => S.akses === "OWNER" || S.akses === "ADMIN";
const owner = () => S.akses === "OWNER";

async function tampil() {
  clearTimeout(S.timer);
  const r = rute(), kunci = location.hash;
  const sama = S.hashTerakhir === kunci, y = window.scrollY, gulir = [...document.querySelectorAll(".so-gulir")].map((e) => [e.scrollTop, e.scrollLeft]);
  if (!r.sesi) await daftarSesi();
  else if (r.hitung || !bolehAtur()) await halamanHitung(r.sesi, r.bagian);
  else await halamanSesi(r.sesi);
  S.hashTerakhir = kunci;
  if (sama) {
    // render ulang di halaman yang sama (simpan koreksi / perbarui otomatis): jangan loncat ke atas
    document.querySelectorAll(".so-gulir").forEach((e, i) => { if (gulir[i]) { e.scrollTop = gulir[i][0]; e.scrollLeft = gulir[i][1]; } });
    window.scrollTo(0, y);
  }
}
// perbarui otomatis; ditunda hanya bila ada dialog atau kolom yang sedang diisi (kolom kosong yang fokus tidak menghalangi)
function jadwal(ms) {
  clearTimeout(S.timer);
  S.timer = setTimeout(async () => {
    const el = document.activeElement;
    const sibuk = document.querySelector(".so-dlg") || (el?.matches("input,textarea") && el.value !== "" && el.type !== "checkbox");
    if (sibuk) return jadwal(ms);
    const fokus = el?.id || null;
    await tampil();
    if (fokus) document.getElementById(fokus)?.focus({ preventScroll: true });
  }, ms);
}

// ------------------------------------------------------------------ daftar sesi
async function daftarSesi() {
  const { data, error } = await sb.from("so_sesi").select("id,nomor,judul,status,dibuat,dibuat_nama,dibuat_oleh,diubah").order("dibuat", { ascending: false }).limit(100);
  if (error) { $app.innerHTML = `<div class="so-kosong">${esc(error.message)}</div>`; return; }
  if (!bolehAtur()) return daftarKaryawan(data.filter((s) => s.status === "MENGHITUNG"));
  let jumlah = {};
  if (bolehAtur() && data.length) {
    const { data: it } = await sb.from("so_item").select("sesi_id").in("sesi_id", data.map((s) => s.id));
    (it || []).forEach((x) => { jumlah[x.sesi_id] = (jumlah[x.sesi_id] || 0) + 1; });
  }
  const aktif = data.filter((s) => !["SELESAI", "BATAL"].includes(s.status));
  $app.innerHTML = `
    <div class="so-kepala"><div><h1>Stock Opname</h1><p class="so-redup">Hitung stok fisik per SKU, cocokkan dengan BigSeller, lalu robot menyamakan stok BigSeller setelah diotorisasi pemilik.</p></div>
      <button class="so-btn so-utama" data-act="baru">+ Sesi SO baru</button></div>
    ${!data.length ? `<div class="so-kosong"><p>Belum ada sesi SO.</p><p class="so-redup">Mulai dengan <b>Sesi SO baru</b>, lalu pilih SKU yang mau dihitung.</p></div>` : `
    <div class="so-kartu"><table class="so-tabel"><thead><tr><th>Nomor</th><th>Judul</th><th>Status</th>${bolehAtur() ? `<th class="k">SKU</th>` : ""}<th>Dibuat</th><th></th></tr></thead><tbody>
      ${data.map((s) => `<tr class="so-klik" data-buka="${s.id}"><td class="mono">${esc(s.nomor)}</td><td>${esc(s.judul || "–")}</td><td>${chip(s.status)}</td>${bolehAtur() ? `<td class="k">${angka(jumlah[s.id] || 0)}</td>` : ""}<td class="so-redup">${wib(s.dibuat)}<br>${esc(s.dibuat_nama || "")}</td><td class="k">${s.status === "DRAF" && (bolehAtur() || s.dibuat_oleh === S.uid) ? `<button class="so-hapus-draf" data-hapus-draf="${s.id}" title="Hapus draf" aria-label="Hapus draf ${esc(s.nomor)}"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/></svg></button>` : ""}</td></tr>`).join("")}
    </tbody></table></div>`}`;
  $app.querySelectorAll("[data-buka]").forEach((tr) => tr.addEventListener("click", () => { location.hash = `#/s/${tr.dataset.buka}${aktifHitung(data.find((s) => s.id === tr.dataset.buka))}`; }));
  $app.querySelectorAll("[data-hapus-draf]").forEach((b) => b.addEventListener("click", async (e) => {
    e.stopPropagation();
    const s = data.find((x) => x.id === b.dataset.hapusDraf);
    if (!s || !(await konfirmasi("Hapus draf SO?", `<p><b>${esc(s.nomor)}</b>${jumlah[s.id] ? ` (${angka(jumlah[s.id])} SKU)` : ""} akan dihapus. Stok BigSeller tidak berubah.</p>`, "Hapus draf", true))) return;
    if (await aman(() => rpc("so_hapus_draf", { p_sesi: s.id }), "Draf dihapus") !== undefined) tampil();
  }));
  $app.querySelector('[data-act="baru"]')?.addEventListener("click", async () => {
    const id = await aman(() => rpc("so_buat", { p_judul: "" }));
    if (id) location.hash = `#/s/${id}`;
  });
  if (aktif.some((s) => ["MENGUNCI", "MENGIRIM", "MEMBATALKAN"].includes(s.status))) jadwal(6000);
}
// Karyawan hanya melihat sesi yang sedang dihitung, tanpa keterangan proses di belakang layar.
function daftarKaryawan(data) {
  $app.innerHTML = `
    <div class="so-kepala"><div><h1>Stock Opname</h1><p class="so-redup">Daftar yang perlu dihitung.</p></div></div>
    ${!data.length ? `<div class="so-kosong"><p>Belum ada yang perlu dihitung.</p></div>` : `
    <div class="so-kartu"><table class="so-tabel"><thead><tr><th>Nomor</th><th>Judul</th><th>Mulai</th></tr></thead><tbody>
      ${data.map((s) => `<tr class="so-klik" data-buka="${s.id}"><td class="mono">${esc(s.nomor)}</td><td>${esc(s.judul || "–")}</td><td class="so-redup">${wib(s.diubah || s.dibuat)}</td></tr>`).join("")}
    </tbody></table></div>`}`;
  $app.querySelectorAll("[data-buka]").forEach((tr) => tr.addEventListener("click", () => { location.hash = `#/s/${tr.dataset.buka}/hitung`; }));
  jadwal(30000);
}
const aktifHitung = (s) => (s && s.status === "MENGHITUNG" && !bolehAtur() ? "/hitung" : "");

// ------------------------------------------------------------------ panel robot
function panelRobot(r, sesi) {
  if (!r) return "";
  const jalan = r.status === "ANTRE" || r.status === "BERJALAN";
  const baru = Date.now() - new Date(r.selesai || r.dibuat).getTime() < 30 * 60e3;
  if (!jalan && !baru && r.status === "BERHASIL") return "";
  const AKSI = { UJI: "Uji baca stok", KUNCI: "Ambil stok & kunci", KIRIM: "Kirim hasil ke BigSeller", BATAL: "Kembalikan stok (batal)" };
  return `<div class="so-kartu so-robot ${r.status === "GAGAL" ? "bad" : jalan ? "info" : "ok"}">
    <div class="so-baris"><b>Robot SO · ${esc(AKSI[r.aksi] || r.aksi)}</b><span class="so-chip ${r.status === "GAGAL" ? "bad" : jalan ? "info" : "ok"}">${{ ANTRE: "Menunggu GitHub…", BERJALAN: "Berjalan", BERHASIL: "Selesai", GAGAL: "Gagal" }[r.status]}</span>
      ${jalan ? `<span class="so-putar"></span>` : ""}<span class="so-redup">${wib(r.mulai || r.dibuat)}</span>
      ${r.log_url && bolehAtur() ? `<a class="so-tautan" href="${esc(r.log_url)}" target="_blank" rel="noopener">Log GitHub</a>` : ""}</div>
    ${r.captcha && S.capKirim && S.capKirim.id === r.id && S.capKirim.img === r.captcha ? `<p class="so-info-tunggu"><span class="so-putar"></span> <b>Kode diterima.</b> Robot sedang login ke BigSeller… (biasanya kurang dari 30 detik)</p>`
      : r.captcha ? `<div class="so-captcha"><p><b>BigSeller minta kode captcha.</b> ${S.capKirim && S.capKirim.id === r.id ? `<span class="so-chip bad">Kode tadi salah</span> Ketik kode di gambar baru:` : "Ketik huruf/angka di gambar:"}</p><img src="${esc(r.captcha)}" alt="captcha"><div class="so-baris"><input class="so-in" id="cap-kode" autocomplete="off" maxlength="12" placeholder="Kode"><button class="so-btn so-utama" data-act="captcha" data-id="${r.id}">Kirim kode</button></div></div>` : ""}
    ${r.hasil && !(r.captcha && S.capKirim && S.capKirim.img === r.captcha) ? `<p class="so-hasil">${esc(r.hasil)}</p>` : jalan ? `<p class="so-redup">${tahapRobot(r)}</p>` : ""}
    ${jalan ? `<p class="so-redup">${perkiraan(r, sesi)} Halaman ini diperbarui sendiri.</p>` : ""}
    ${r.log && bolehAtur() ? `<details><summary>Catatan robot</summary><pre class="so-log">${esc(r.log)}</pre></details>` : ""}
  </div>`;
}
// tahap robot dari catatan terakhirnya
function tahapRobot(r) {
  if (r.status === "ANTRE") return "Menunggu GitHub menyalakan robot (biasanya 30–60 detik)…";
  const akhir = (r.log || "").trim().split("\n").pop() || "";
  if (!r.captcha && /Menunggu kode captcha/.test(akhir)) return "<b>Kode diterima.</b> Robot sedang login ke BigSeller…";
  return akhir ? "Sedang: " + esc(akhir.replace(/^\d\d:\d\d:\d\d\s*/, "")) : "Robot sudah jalan, membuka BigSeller…";
}
// perkiraan lama robot (tanpa menunggu captcha): ±1 menit nyala + baca 25 SKU per ±2 detik + impor stok bila ada
function perkiraan(r, sesi) {
  const n = Number(S.jumlahSku || 0) || 1;
  const detik = 60 + Math.ceil((n * 2) / 25) * 2 + (r.aksi === "UJI" ? 0 : 120);
  const mulai = new Date(r.mulai || r.dibuat).getTime();
  const sisa = Math.max(0, Math.round((mulai + detik * 1000 - Date.now()) / 1000));
  const total = detik < 90 ? `±${detik} detik` : `±${Math.ceil(detik / 60)} menit`;
  return r.captcha ? `Perkiraan ${total} untuk ${n} SKU, dihitung setelah kode captcha diisi.`
    : sisa > 0 ? `Perkiraan ${total} untuk ${n} SKU (sisa ±${sisa < 90 ? sisa + " detik" : Math.ceil(sisa / 60) + " menit"}).` : `Perkiraan ${total} untuk ${n} SKU — sebentar lagi.`;
}
// hasil "Uji baca stok" dibaca dari catatan robot
function hasilUji(r) {
  const m = new Map();
  if (!r || r.aksi !== "UJI" || r.status !== "BERHASIL") return m;
  for (const baris of (r.log || "").split("\n")) {
    const t = baris.replace(/^\d\d:\d\d:\d\d\s*/, "");
    const a = t.match(/^([^:|]+): on hand (-?\d+), teralokasi (-?\d+), tersedia (-?\d+)(\s*\(SKU KOMBINASI\))?/);
    const b = t.match(/^([^:|]+): TIDAK ADA di BigSeller/);
    const gd = t.match(/\|\s*([^:]+): (?:tersedia (-?\d+)|TIDAK ADA)/);
    const sku = (a || b || [])[1];
    if (!sku) continue;
    m.set(sku.trim().toUpperCase(), a ? { onhand: +a[2], alokasi: +a[3], tersedia: +a[4], kombinasi: !!a[5], g: gd ? (gd[2] != null ? +gd[2] : null) : undefined, gAda: gd ? gd[2] != null : undefined }
      : { tidak: true, g: gd ? (gd[2] != null ? +gd[2] : null) : undefined, gAda: gd ? gd[2] != null : undefined });
  }
  m.waktu = r.selesai; return m;
}
function pasangRobot(el) {
  el.querySelector('[data-act="captcha"]')?.addEventListener("click", async (e) => {
    const kode = el.querySelector("#cap-kode").value.trim();
    if (!kode) return;
    const img = el.querySelector(".so-captcha img")?.getAttribute("src");
    e.target.disabled = true; e.target.textContent = "Mengirim…";
    if (await aman(() => rpc("so_captcha", { p_robot: e.target.dataset.id, p_kode: kode }), "Kode diterima, robot sedang login") !== undefined) { S.capKirim = { id: e.target.dataset.id, img }; tampil(); }
    else { e.target.disabled = false; e.target.textContent = "Kirim kode"; }
  });
  el.querySelector("#cap-kode")?.addEventListener("keydown", (e) => { if (e.key === "Enter") el.querySelector('[data-act="captcha"]').click(); });
}

// ------------------------------------------------------------------ halaman sesi
async function halamanSesi(id) {
  const { data: sesi } = await sb.from("so_sesi").select("*").eq("id", id).maybeSingle();
  if (!sesi) { $app.innerHTML = `<div class="so-kosong">Sesi tidak ditemukan. <a href="#/">Kembali</a></div>`; return; }
  if (!bolehAtur() && sesi.status !== "DRAF") { location.hash = `#/s/${id}/hitung`; return; }
  const [robot, items, logs] = await Promise.all([
    rpc("so_robot_status", { p_sesi: id }).catch(() => null),
    rpc(bolehAtur() ? "so_review" : "so_daftar_draf", { p_sesi: id }).catch(() => []),
    sb.from("so_log").select("oleh,aksi,pada").eq("sesi_id", id).order("pada", { ascending: false }).limit(50).then((r) => r.data || []),
  ]);
  const st = sesi.status;
  S.jumlahSku = items.length;
  if (!robot || !robot.captcha) S.capKirim = null;
  let isi = "";
  if (st === "DRAF") isi = bagianDraf(sesi, items, hasilUji(robot));
  else if (st === "MENGHITUNG") isi = bagianHitung(sesi, items) + bagianReview(sesi, items, true);
  else if (st === "REVIEW") isi = bagianReview(sesi, items, true);
  else if (["SELESAI", "PERLU_CEK", "MENGIRIM"].includes(st)) isi = bagianHasil(sesi, items);
  else isi = bagianDaftar(items);
  $app.innerHTML = `
    <a class="so-tautan" href="#/">← Semua sesi</a>
    <div class="so-kepala"><div><h1><span class="mono">${esc(sesi.nomor)}</span> ${chip(st)}</h1>
      <div class="so-baris"><input class="so-in so-judul" id="judul" value="${esc(sesi.judul || "")}" placeholder="Judul / area (mis. Rak 06 cincin gold)" ${st === "DRAF" ? "" : "disabled"}>
      <span class="so-redup">Dibuat ${wib(sesi.dibuat)} · ${esc(sesi.dibuat_nama || "")}</span></div></div>
      <div class="so-baris">${st !== "DRAF" && items.length ? `<button class="so-btn" data-act="ekspor">Ekspor Excel</button>` : ""}
      ${owner() && ["DRAF", "MENGHITUNG", "REVIEW"].includes(st) ? `<button class="so-btn so-bahaya-garis" data-act="batal">Batalkan sesi</button>` : ""}</div></div>
    ${st !== "BATAL" ? langkah(st) : ""}
    ${sesi.galat ? `<div class="so-kartu bad"><b>Perlu perhatian:</b> ${esc(sesi.galat)}</div>` : ""}
    <div id="robot">${panelRobot(robot, sesi)}</div>
    ${isi}
    <details class="so-kartu"><summary>Riwayat sesi (${logs.length})</summary><ul class="so-riwayat">${logs.map((l) => `<li><span class="so-redup">${wib(l.pada)}</span> <b>${esc(l.oleh || "")}</b> — ${esc(l.aksi)}</li>`).join("")}</ul></details>`;
  pasangRobot($app);
  pasangSesi(sesi, items);
  const jalan = robot && (robot.status === "ANTRE" || robot.status === "BERJALAN");
  if (jalan || ["MENGUNCI", "MENGIRIM", "MEMBATALKAN"].includes(st)) jadwal(5000);
  else if (st === "MENGHITUNG") jadwal(20000);
}

function bagianDaftar(items) {
  return `<div class="so-kartu"><h2>SKU (${items.length})</h2><table class="so-tabel"><thead><tr><th>SKU</th><th>SKU Gudang</th><th>Nama</th><th>Rak</th></tr></thead><tbody>
    ${items.map((i) => `<tr><td class="mono">${esc(i.sku)}</td><td class="mono">${esc(i.sku_gudang || "–")}</td><td>${esc(i.nama || "–")}</td><td>${esc(i.rak || "–")}</td></tr>`).join("")}</tbody></table></div>`;
}

function bagianDraf(sesi, items, uji = new Map()) {
  return `
  <div class="so-kartu"><h2>1. Pilih SKU</h2>
    <p class="so-redup">Ketik kode SKU atau nama produk, lalu centang SKU yang mau dihitung (boleh banyak sekaligus). SKU Gudang (GUDANG-…) ikut otomatis: karyawan mengisi stok <b>rak</b> dan <b>gudang</b> terpisah.</p>
    <div class="so-cari"><span class="so-cari-ik">⌕</span><input class="so-in" id="cari-sku" autocomplete="off" placeholder="Cari SKU atau nama, mis. CINFY-GOLD-C atau cincin infinity"></div>
    <div id="hasil-sku"></div>
    <div id="pilihan"></div>
    <details class="so-tempel"><summary>Tempel daftar SKU sekaligus (dari Excel)</summary>
      <textarea class="so-in so-area" id="sku-tempel" rows="4" placeholder="Satu SKU per baris&#10;CINFY-GOLD-C-15&#10;CINFY-GOLD-C-16"></textarea>
      <button class="so-btn" data-act="tambah">Tambah dari daftar</button></details>
  </div>
  <div class="so-kartu"><div class="so-baris"><h2>SKU di sesi ini (${items.length})</h2></div>
    ${items.length ? `<table class="so-tabel"><thead><tr><th>SKU</th><th>SKU Gudang</th><th>Nama</th><th>Rak</th><th>Stok BigSeller${uji.size ? ` <span class="so-redup">(uji ${wib(uji.waktu)})</span>` : ""}</th><th></th></tr></thead><tbody>
      ${items.map((i) => `<tr><td class="mono">${esc(i.sku)}</td><td class="mono">${esc(i.sku_gudang || "–")}</td><td class="so-nama">${esc(i.nama || "(tidak ada di Katalog)")}</td><td>${esc(i.rak || "–")}</td>
        <td>${selUji(i, uji.get(String(i.sku).toUpperCase()))}</td>
        <td><button class="so-btn so-kecil" data-hapus="${i.id}">Hapus</button></td></tr>`).join("")}</tbody></table>` : `<p class="so-redup">Belum ada SKU.</p>`}
  </div>
  ${items.length && !bolehAtur() ? `<div class="so-kartu info"><h2>2. Kunci stok</h2><p>SKU sudah dipilih. Mengambil stok & mengunci (mengosongkan stok Tersedia di BigSeller) hanya oleh pemilik atau yang berwenang. Setelah dikunci, kamu bisa mulai menghitung.</p></div>` : ""}
  ${items.length && bolehAtur() ? `<div class="so-kartu"><h2>2. Ambil stok & kunci</h2>
    <p>Robot mengambil stok BigSeller SKU-SKU ini (disimpan sebagai stok sebelum SO), lalu <b>menolkan stok Tersedia</b> lewat Pengurangan Stok supaya tidak ada pesanan baru selama dihitung. Pesanan yang sudah masuk tetap bisa diproses.</p>
    <div class="so-baris"><button class="so-btn so-utama" data-act="kunci">Ambil stok & kunci ${items.length} SKU</button><button class="so-btn" data-act="uji">Uji baca stok saja</button></div></div>` : ""}`;
}

function selUji(i, u) {
  const status = i.ada_di_bs == null ? `<span class="so-redup">belum dicek</span>` : i.ada_di_bs ? `<span class="so-chip ok">ada</span>` : `<span class="so-chip bad">tidak ada</span>`;
  const gTidak = i.sku_gudang && i.g_ada_di_bs === false ? ` <span class="so-chip bad">gudang tidak ada</span>` : "";
  if (!u || u.tidak) return status + gTidak;
  return `<div class="so-uji"><span>On hand <b>${angka(u.onhand)}</b></span><span>Teralokasi <b>${angka(u.alokasi)}</b></span><span>Tersedia <b>${angka(u.tersedia)}</b></span>${i.sku_gudang ? `<span>Gudang <b>${u.g == null ? "–" : angka(u.g)}</b></span>` : ""}</div>${u.kombinasi ? ` <span class="so-chip bad">SKU kombinasi</span>` : ""}${gTidak}`;
}
function bagianHitung(sesi, items) {
  const gagal = items.filter((i) => !i.nol_ok);
  const ok = items.filter((i) => i.nol_ok);
  const okG = ok.filter((i) => i.sku_gudang);
  const sudahR = ok.filter((i) => i.hitung_ke > 0 && !i.minta_ulang).length;
  const sudahG = okG.filter((i) => i.gudang_ke > 0 && !i.minta_ulang_gudang).length;
  const alokasi = ok.reduce((a, i) => a + (i.snap_alokasi || 0), 0);
  const kartu = (judul, sudah, total, selesai, oleh, link, bisaBuka, ket) => `<div class="so-bagian ${selesai ? "ok" : ""}">
      <div class="so-baris"><b>${judul}</b>${selesai ? `<span class="so-chip ok">Terkirim</span>` : `<span class="so-chip warn">Belum dikirim</span>`}</div>
      <div class="so-progres"><i style="width:${total ? Math.round((sudah / total) * 100) : 100}%"></i></div>
      <p><b>${sudah}</b> dari <b>${total}</b> SKU${selesai ? ` · dikirim ${esc(oleh || "")} ${wib(selesai)}` : ""}</p>
      <p class="so-redup">${ket}</p>
      ${bisaBuka ? `<a class="so-btn ${selesai ? "" : "so-utama"}" href="${link}">Buka halaman hitung</a>` : ""}</div>`;
  return `
  ${gagal.length ? `<div class="so-kartu warn"><b>${gagal.length} SKU belum terkunci</b> (tidak dihitung):<ul>${gagal.map((i) => `<li><span class="mono">${esc(i.sku)}</span> — ${esc(i.nol_pesan || "belum dikunci")} ${!i.nol_qty ? `<button class="so-btn so-kecil" data-hapus="${i.id}">Hapus dari sesi</button>` : ""}</li>`).join("")}</ul>
    <div class="so-baris"><button class="so-btn" data-act="kunci">Kunci lagi</button><span class="so-redup">SKU yang tidak ada di BigSeller / kombinasi: hapus dari sesi supaya bisa lanjut ke review.</span></div></div>` : ""}
  <div class="so-kartu"><h2>3. Pastikan paket sudah diambil</h2>
    ${sesi.paket_beres_pada ? `<p><span class="so-chip ok">Sudah</span> dikonfirmasi ${esc(sesi.paket_beres_oleh || "")} · ${wib(sesi.paket_beres_pada)}</p>`
      : `<p>Saat dikunci ada <b>${angka(alokasi)} pcs</b> sudah teralokasi ke pesanan. Pastikan semua paket pesanan SKU ini sudah <b>diambil dari rak</b> sebelum mulai menghitung (supaya tidak ikut terhitung).</p>
         <button class="so-btn so-utama" data-act="paket">Sudah, semua paket diambil</button>`}
    ${ok.some((i) => i.snap_alokasi > 0) ? `<details><summary>Teralokasi per SKU</summary><ul>${ok.filter((i) => i.snap_alokasi > 0).map((i) => `<li class="mono">${esc(i.sku)}: ${angka(i.snap_alokasi)}</li>`).join("")}</ul></details>` : ""}
  </div>
  <div class="so-kartu"><h2>4. Hitung & kirim</h2>
    <p class="so-redup">Rak dan gudang dikirim terpisah. Sesi masuk review untuk otorisasi setelah <b>keduanya</b> terkirim. Angka sistem tidak ditampilkan di halaman hitung (hitung buta).</p>
    <div class="so-dua">
      ${kartu("Hitung rak", sudahR, ok.length, sesi.rak_selesai_pada, sesi.rak_selesai_oleh, `#/s/${sesi.id}/hitung`, true, "Diisi karyawan / picker / admin di HP (Business Manager → Raksa → /raksa/so).")}
      ${okG.length ? kartu("Hitung gudang besar", sudahG, okG.length, sesi.gudang_selesai_pada, sesi.gudang_selesai_oleh, `#/s/${sesi.id}/gudang`, owner(), owner() ? "Hanya yang berwenang (pemilik / hak Otorisasi SO) yang bisa mengisi." : "Diisi oleh pemilik / yang berwenang.")
        : `<div class="so-bagian ok"><b>Hitung gudang besar</b><p class="so-redup">Tidak ada SKU gudang di sesi ini.</p></div>`}
    </div>
  </div>`;
}

function hitungBaris(i) {
  const sis = (i.snap_tersedia ?? 0) + (i.snap_tunda ?? 0);
  const C = (i.hitung_ke > 0 ? i.hitung_rak ?? 0 : 0) + (i.hitung_gudang ?? 0);
  const sisG = i.sku_gudang ? (i.snap_g ?? 0) + (i.snap_g_tunda ?? 0) : null;
  return { sis, C, sel: C - sis, sisG, selG: i.sku_gudang && i.g_ada_di_bs && (i.gudang_ke || 0) > 0 ? (i.hitung_gudang ?? 0) - sisG : null, nilai: (C - sis) * (i.modal || 0) };
}

function bagianReview(sesi, items, bisaAksi) {
  const st = sesi.status, bisaKoreksi = bisaAksi && owner() && ["MENGHITUNG", "REVIEW"].includes(st);
  const ok = items.filter((i) => i.nol_ok); // semua SKU terkunci, termasuk yang belum dihitung
  const hit = ok.map((i) => ({ i, ...hitungBaris(i), tunggu: !!(i.sku_gudang && !((i.gudang_ke || 0) > 0)) || !(i.hitung_ke > 0) }));
  const jadi = hit.filter((h) => !h.tunggu);
  const beda = jadi.filter((h) => h.sel !== 0 || (h.selG || 0) !== 0);
  const plus = jadi.reduce((a, h) => a + Math.max(0, h.sel), 0), minus = jadi.reduce((a, h) => a + Math.min(0, h.sel), 0);
  const nilai = jadi.reduce((a, h) => a + h.nilai, 0);
  const batas = Number(localStorage.getItem("so-batas") || 5);
  const ulang = hit.filter((h) => h.i.minta_ulang || h.i.minta_ulang_gudang).length;
  const belumR = hit.filter((h) => !(h.i.hitung_ke > 0)).length, belumG = hit.filter((h) => h.i.sku_gudang && !((h.i.gudang_ke || 0) > 0)).length;
  const isian = (i, k, v, ul) => bisaKoreksi ? `<input class="so-in so-angka so-koreksi" type="number" inputmode="numeric" min="0" data-koreksi="${k}" data-id="${i.id}" data-awal="${v ?? ""}" value="${v ?? ""}" placeholder="–" title="Koreksi langsung (tersimpan saat pindah kolom)">${ul ? `<div><span class="so-chip warn">hitung ulang</span></div>` : ""}`
    : `${angka(v)}${ul ? `<div><span class="so-chip warn">hitung ulang</span></div>` : ""}`;
  const orang = (i) => {
    const r = (i.riwayat || []);
    const rk = r.filter((h) => h.bagian !== "GUDANG"), gd = r.filter((h) => h.bagian === "GUDANG" || (h.bagian === "SEMUA" && i.sku_gudang));
    const tulis = (a, f) => a.map((h, n) => `#${n + 1}: ${angka(f(h))}${h.koreksi ? " ✎" : ""} (${esc(h.oleh || "")})`).join(" · ");
    return `${i.hitung_oleh ? `Rak: ${esc(i.hitung_oleh)}${rk.length > 1 ? `<div>${tulis(rk, (h) => h.rak)}</div>` : ""}` : ""}
      ${i.sku_gudang && i.gudang_oleh ? `<div>Gudang: ${esc(i.gudang_oleh)}${gd.length > 1 ? ` · ${tulis(gd, (h) => h.gudang)}` : ""}</div>` : ""}`;
  };
  return `
  <div class="so-ringkas">
    <div><span>SKU</span><b>${ok.length}</b>${belumR || belumG ? `<span class="so-redup">belum dihitung: rak ${belumR}${belumG ? ` · gudang ${belumG}` : ""}</span>` : ""}</div>
    <div><span>Cocok</span><b>${jadi.length - beda.length}</b>${jadi.length < hit.length ? `<span class="so-redup">${hit.length - jadi.length} tunggu rak/gudang</span>` : ""}</div>
    <div><span>Ada selisih</span><b class="${beda.length ? "warn" : ""}">${beda.length}</b></div>
    <div><span>Lebih / kurang</span><b>${tanda(plus)} / ${tanda(minus)}</b></div>
    <div><span>Nilai selisih (modal)</span><b class="${nilai < 0 ? "bad" : ""}">${rp(nilai)}</b></div>
  </div>
  <div class="so-kartu"><div class="so-baris"><h2>${st === "MENGHITUNG" ? "Review sementara" : "Selisih per SKU"}</h2>
    <input class="so-in so-cari-rev" id="cari-rev" type="search" placeholder="Cari SKU / nama / rak…" value="${esc(sessionStorage.getItem("so-cari-rev") || "")}" autocomplete="off">
    <label class="so-redup">Tampilkan <select class="so-in" id="saring">${[["semua", "semua"], ["beda", "ada selisih"], ["besar", "selisih ≥ batas"], ["ulang", `diminta hitung ulang (${ulang})`], ["belum", `belum dihitung (${hit.filter((h) => h.tunggu).length})`]].map(([v, t]) => `<option value="${v}" ${(sessionStorage.getItem("so-saring") || "beda") === v ? "selected" : ""}>${t}</option>`).join("")}</select></label>
    <label class="so-redup">Batas <input class="so-in so-angka" id="batas" type="number" min="0" value="${batas}"> pcs</label><span class="so-redup" id="jml-rev"></span></div>
    <p class="so-redup">Sistem = stok Tersedia BigSeller saat dikunci + pergerakan Raksa yang belum terkirim. Hitung SKU = rak + gudang. Merah = selisih ≥ batas.${bisaKoreksi ? " Angka rak / gudang bisa <b>dikoreksi langsung</b> di tabel (tercatat di riwayat, ✎ = koreksi)." : ""}${st === "MENGHITUNG" ? " Sesi masih dihitung: angka bisa berubah sampai rak & gudang terkirim." : ""}</p>
    <div class="so-gulir"><table class="so-tabel" id="tbl-review"><thead><tr>${bisaAksi ? `<th><input type="checkbox" id="pilih-semua"></th>` : ""}<th>SKU</th><th class="k">Sistem</th><th class="k">Rak</th><th class="k">Gudang</th><th class="k">Hitung</th><th class="k">Selisih</th><th class="k">Gudang: sistem → hitung</th><th class="k">Nilai</th><th>Penghitung</th></tr></thead><tbody>
      ${hit.map(({ i, sis, C, sel, sisG, selG, nilai, tunggu }) => {
        const besar = !tunggu && (Math.abs(sel) >= batas || Math.abs(selG || 0) >= batas), ul = i.minta_ulang || i.minta_ulang_gudang;
        return `<tr data-cari="${esc((i.sku + " " + (i.sku_gudang || "") + " " + (i.nama || "") + " " + (i.rak || "")).toUpperCase())}" data-beda="${tunggu || sel !== 0 || (selG || 0) !== 0 ? 1 : 0}" data-besar="${besar ? 1 : 0}" data-ulang="${ul ? 1 : 0}" data-belum="${tunggu ? 1 : 0}" class="${besar && (sel || selG) ? "so-merah" : ""}">
        ${bisaAksi ? `<td><input type="checkbox" class="pilih" value="${i.id}" data-g="${i.sku_gudang ? 1 : 0}"></td>` : ""}
        <td><div class="mono">${esc(i.sku)}</div><div class="so-redup so-nama">${esc(i.nama || "")}</div>${i.rak_awal != null ? `<div class="so-redup">Rak ${esc(i.rak_awal || "(kosong)")} → <b>${esc(i.rak || "")}</b> · ${esc(i.rak_ubah_oleh || "")}</div>` : `<div class="so-redup">Rak ${esc(i.rak || "–")}</div>`}${i.catatan ? `<div class="so-redup">📝 ${esc(i.catatan)}</div>` : ""}</td>
        <td class="k">${angka(sis)}${i.snap_tunda ? `<div class="so-redup">Raksa ${tanda(i.snap_tunda)}</div>` : ""}</td>
        <td class="k">${isian(i, "rak", i.hitung_ke > 0 ? i.hitung_rak : null, i.minta_ulang)}</td>
        <td class="k">${i.sku_gudang ? isian(i, "gudang", (i.gudang_ke || 0) > 0 ? i.hitung_gudang : null, i.minta_ulang_gudang) : "–"}</td><td class="k"><b>${angka(C)}</b></td>
        <td class="k">${tunggu ? `<span class="so-chip warn">belum dihitung ${i.hitung_ke > 0 ? "gudang" : "rak"}</span>` : `<b class="${sel > 0 ? "ok" : sel < 0 ? "bad" : ""}">${tanda(sel)}</b>`}</td>
        <td class="k">${i.sku_gudang ? (i.g_ada_di_bs ? `${angka(sisG)} → ${(i.gudang_ke || 0) > 0 ? angka(i.hitung_gudang) : "belum"} <b class="${selG > 0 ? "ok" : selG < 0 ? "bad" : ""}">(${tanda(selG)})</b>` : `<span class="so-redup">tidak ada di BigSeller</span>`) : "–"}</td>
        <td class="k">${tunggu ? "–" : rp(nilai)}</td>
        <td class="so-redup">${orang(i)}</td></tr>`; }).join("")}
    </tbody></table></div>
    ${bisaAksi ? `<div class="so-baris so-aksi">
      <input class="so-in" id="cat-ulang" placeholder="Catatan untuk penghitung (opsional)">
      <button class="so-btn" data-act="ulang" data-bagian="RAK">Hitung ulang rak (terpilih)</button>
      ${owner() ? `<button class="so-btn" data-act="ulang" data-bagian="GUDANG">Hitung ulang gudang (terpilih)</button>` : ""}
      ${st === "REVIEW" ? (owner() ? `<button class="so-btn so-utama" data-act="setujui">Otorisasi & kirim ke BigSeller</button>` : `<span class="so-redup">Otorisasi hanya oleh pemilik.</span>`)
        : `<span class="so-redup">Otorisasi bisa setelah hitung rak & gudang terkirim.</span>`}</div>` : ""}
  </div>`;
}

function bagianHasil(sesi, items) {
  const ok = items.filter((i) => i.nol_ok && i.hitung_ke > 0);
  const cocok = ok.filter((i) => i.cek_ok).length;
  return `
  ${sesi.status !== "MENGIRIM" ? `<div class="so-kartu ${sesi.status === "SELESAI" ? "ok" : "bad"}">
    <b>${sesi.status === "SELESAI" ? "Stok BigSeller sudah sama dengan hasil hitung." : "Ada SKU yang belum sama — cek lalu kirim/cek ulang."}</b>
    <p>${cocok} dari ${ok.length} SKU cocok. Diotorisasi ${esc(sesi.disetujui_nama || "")} · ${wib(sesi.disetujui_pada)}${sesi.selesai_pada ? ` · selesai ${wib(sesi.selesai_pada)}` : ""}.</p>
    ${sesi.status === "PERLU_CEK" && owner() ? `<button class="so-btn so-utama" data-act="kirim-ulang">Kirim / cek ulang</button>` : ""}</div>` : ""}
  <div class="so-kartu"><h2>Hasil per SKU</h2><div class="so-gulir"><table class="so-tabel"><thead><tr><th>SKU</th><th class="k">Hitung</th><th class="k">Penyesuaian</th><th class="k">BigSeller sekarang</th><th class="k">Gudang</th><th>Cek</th></tr></thead><tbody>
    ${ok.map((i) => { const C = (i.hitung_rak || 0) + (i.hitung_gudang || 0); return `<tr><td class="mono">${esc(i.sku)}</td><td class="k">${angka(C)}</td><td class="k">${tanda(i.kirim_delta)}</td>
      <td class="k">${angka(i.akhir_tersedia)}${i.akhir_tunda ? ` <span class="so-redup">+ Raksa ${tanda(i.akhir_tunda)}</span>` : ""}</td>
      <td class="k">${i.sku_gudang ? `${angka(i.hitung_gudang)} (${tanda(i.kirim_g_delta)}) → ${angka(i.akhir_g)}` : "–"}</td>
      <td>${i.cek_ok == null ? `<span class="so-redup">–</span>` : i.cek_ok ? `<span class="so-chip ok">cocok</span>` : `<span class="so-chip bad">${esc(i.cek_pesan || "beda")}</span>`}</td></tr>`; }).join("")}
  </tbody></table></div></div>
  ${bagianReview(sesi, items, false)}`;
}

function eksporExcel(sesi, items) {
  const tgl = (v) => (v ? wib(v).replace(" WIB", "") : "");
  const n = (v) => (v == null || v === "" ? "" : Number(v));
  const bagR = (i) => (i.riwayat || []).filter((h) => h.bagian !== "GUDANG"), bagG = (i) => (i.riwayat || []).filter((h) => h.bagian === "GUDANG" || (h.bagian === "SEMUA" && i.sku_gudang));
  const maxKe = Math.max(1, ...items.map((i) => bagR(i).length)), maxG = Math.max(0, ...items.map((i) => (i.sku_gudang ? bagG(i).length : 0)));
  const kepala = ["SKU", "SKU Gudang", "Rak sebelum SO", "Rak sekarang", "Rak diubah oleh", "Stok sistem", "Hitung rak", "Hitung gudang", "Total hitung", "Selisih",
    "Modal/pcs", "Nilai selisih", "Gudang: sistem", "Gudang: selisih", "Rak dihitung oleh", "Waktu hitung rak", "Gudang dihitung oleh", "Waktu hitung gudang"];
  for (let k = 1; k <= maxKe; k++) kepala.push(`Rak hitung ${k}`, `Rak hitung ${k}: oleh & waktu`);
  for (let k = 1; k <= maxG; k++) kepala.push(`Gudang hitung ${k}`, `Gudang hitung ${k}: oleh & waktu`);
  kepala.push("Penyesuaian dikirim", "Penyesuaian gudang", "BigSeller setelah SO", "Cek BigSeller", "Catatan");
  const hasil = [kepala];
  for (const i of items) {
    const dihitung = i.nol_ok && i.hitung_ke > 0, h = hitungBaris(i);
    const r = [i.sku, i.sku_gudang || "", i.rak_awal != null ? i.rak_awal : i.rak || "", i.rak || "", i.rak_ubah_oleh ? `${i.rak_ubah_oleh} · ${tgl(i.rak_ubah_pada)}` : "",
      i.nol_ok ? h.sis : "", dihitung ? n(i.hitung_rak) : "", dihitung && i.sku_gudang ? n(i.hitung_gudang) : "", dihitung ? h.C : "", dihitung ? h.sel : "",
      n(i.modal), dihitung ? Math.round(h.nilai) : "", i.sku_gudang && i.g_ada_di_bs ? h.sisG : "", dihitung && h.selG != null ? h.selG : "",
      dihitung ? i.hitung_oleh || "" : "", dihitung ? tgl(i.hitung_pada) : "", i.sku_gudang ? i.gudang_oleh || "" : "", i.sku_gudang ? tgl(i.gudang_pada) : ""];
    const ket = (x) => `${x.oleh || ""} · ${tgl(x.pada)}${x.koreksi ? " · koreksi pemilik" : ""}`;
    const rr = bagR(i), gg = i.sku_gudang ? bagG(i) : [];
    for (let k = 0; k < maxKe; k++) { const x = rr[k]; r.push(x ? n(x.rak) : "", x ? ket(x) : ""); }
    for (let k = 0; k < maxG; k++) { const x = gg[k]; r.push(x ? n(x.gudang) : "", x ? ket(x) : ""); }
    r.push(n(i.kirim_delta), i.sku_gudang ? n(i.kirim_g_delta) : "", n(i.akhir_tersedia), i.cek_ok == null ? "" : i.cek_ok ? "cocok" : i.cek_pesan || "beda",
      [!i.nol_ok ? `Tidak dihitung: ${i.nol_pesan || "belum dikunci"}` : "", i.minta_ulang ? "Diminta hitung ulang" : "", i.catatan || ""].filter(Boolean).join(" · "));
    hasil.push(r);
  }
  const riwayat = [["SKU", "Bagian", "Hitung ke-", "Jumlah rak", "Jumlah gudang", "Lokasi rak saat dihitung", "Diinput oleh (akun)", "Waktu input", "Koreksi pemilik"]];
  for (const i of items) for (const x of i.riwayat || []) riwayat.push([i.sku, { RAK: "Rak", GUDANG: "Gudang" }[x.bagian] || "Rak + gudang", x.ke, x.bagian === "GUDANG" ? "" : n(x.rak), i.sku_gudang && x.bagian !== "RAK" ? n(x.gudang) : "", x.lokasi || "", x.oleh || "", tgl(x.pada), x.koreksi ? "ya" : ""]);
  const info = [["Keterangan", "Isi"], ["Nomor SO", sesi.nomor], ["Judul", sesi.judul || ""], ["Status", (STATUS[sesi.status] || [sesi.status])[0]],
    ["Dibuat", `${tgl(sesi.dibuat)} · ${sesi.dibuat_nama || ""}`], ["Stok dikunci", tgl(sesi.dikunci_pada)], ["Paket diambil", sesi.paket_beres_pada ? `${tgl(sesi.paket_beres_pada)} · ${sesi.paket_beres_oleh || ""}` : ""],
    ["Hitung rak dikirim", sesi.rak_selesai_pada ? `${tgl(sesi.rak_selesai_pada)} · ${sesi.rak_selesai_oleh || ""}` : ""],
    ["Hitung gudang dikirim", sesi.gudang_selesai_pada ? `${tgl(sesi.gudang_selesai_pada)} · ${sesi.gudang_selesai_oleh || ""}` : ""], ["Diotorisasi", sesi.disetujui_pada ? `${tgl(sesi.disetujui_pada)} · ${sesi.disetujui_nama || ""}` : ""], ["Selesai", tgl(sesi.selesai_pada)],
    ["Jumlah SKU", items.length], ["SKU ada selisih", items.filter((i) => i.nol_ok && i.hitung_ke > 0).map(hitungBaris).filter((h) => h.sel !== 0 || (h.selG || 0) !== 0).length],
    ["Rak diubah", items.filter((i) => i.rak_awal != null).length], ["Diekspor", `${tgl(new Date())} · ${S.nama || ""}`],
    ["Stok sistem", "Stok Tersedia BigSeller saat dikunci + pergerakan Raksa yang belum terkirim"]];
  unduh(buatXlsx([{ nama: "Hasil SO", baris: hasil }, { nama: "Riwayat hitung", baris: riwayat }, { nama: "Info sesi", baris: info }]), `${sesi.nomor}${sesi.judul ? " " + sesi.judul.replace(/[\\/:*?"<>|]/g, "-").slice(0, 40) : ""}.xlsx`);
  toast("Excel diunduh");
}

function pasangSesi(sesi, items) {
  const id = sesi.id;
  const on = (act, fn) => $app.querySelectorAll(`[data-act="${act}"]`).forEach((b) => b.addEventListener("click", fn));
  const judul = $app.querySelector("#judul");
  if (judul && sesi.status === "DRAF") judul.addEventListener("change", () => aman(() => rpc("so_judul", { p_sesi: id, p_judul: judul.value }), "Judul disimpan"));
  pasangPemilih(id);
  on("tambah", async () => {
    const daftar = $app.querySelector("#sku-tempel").value.split(/[\n\r\t,;]+/).map((s) => s.trim()).filter(Boolean);
    if (!daftar.length) return;
    const r = await aman(() => rpc("so_tambah_sku", { p_sesi: id, p_sku: daftar }));
    if (!r) return;
    toast(`${r.masuk} SKU ditambahkan` + (r.sudah_ada.length ? `, ${r.sudah_ada.length} sudah ada` : "") + (r.di_sesi_lain.length ? `, ${r.di_sesi_lain.length} sedang di sesi SO lain (${r.di_sesi_lain.slice(0, 3).join(", ")}…)` : ""), r.di_sesi_lain.length > 0);
    tampil();
  });
  $app.querySelectorAll("[data-hapus]").forEach((b) => b.addEventListener("click", async () => { if (await aman(() => rpc("so_hapus_item", { p_item: b.dataset.hapus })) !== undefined) tampil(); }));
  on("uji", async () => { if (await aman(() => rpc("so_uji", { p_sesi: id }), "Robot diminta membaca stok (tidak mengubah BigSeller)")) tampil(); });
  on("kunci", async () => {
    const n = items.filter((i) => !i.nol_ok).length;
    if (!(await konfirmasi("Ambil stok & kunci", `<p>Robot akan:</p><ol><li>Mengambil stok BigSeller ${n} SKU (stok sebelum SO).</li><li><b>Menolkan stok Tersedia</b> SKU itu di BigSeller (Pengurangan Stok), jadi produk tampak habis di toko sampai SO selesai.</li></ol><p>Pesanan yang sudah masuk tetap bisa diproses. Kalau sesi dibatalkan, robot mengembalikan stoknya.</p>`, "Kunci sekarang"))) return;
    if (await aman(() => rpc("so_kunci", { p_sesi: id }), "Robot diminta mengunci stok")) tampil();
  });
  on("paket", async () => { if (await aman(() => rpc("so_paket_beres", { p_sesi: id }), "Dicatat") !== undefined) tampil(); });
  on("selesai-hitung", async () => { if (await aman(() => rpc("so_selesai_hitung", { p_sesi: id }), "Masuk review") !== undefined) tampil(); });
  const tbl = $app.querySelector("#tbl-review");
  if (tbl) {
    const saring = () => {
      const v = $app.querySelector("#saring").value, b = Number($app.querySelector("#batas").value || 0);
      const q = ($app.querySelector("#cari-rev")?.value || "").trim().toUpperCase().split(/\s+/).filter(Boolean);
      localStorage.setItem("so-batas", String(b)); sessionStorage.setItem("so-saring", v);
      let n = 0;
      tbl.querySelectorAll("tbody tr").forEach((tr) => {
        tr.hidden = (v === "beda" ? tr.dataset.beda !== "1" : v === "besar" ? tr.dataset.besar !== "1" : v === "ulang" ? tr.dataset.ulang !== "1" : v === "belum" ? tr.dataset.belum !== "1" : false)
          || (q.length > 0 && !q.every((k) => tr.dataset.cari.includes(k)));
        if (!tr.hidden) n++;
      });
      const info = $app.querySelector("#jml-rev"); if (info) info.textContent = `${n} baris`;
    };
    $app.querySelector("#saring").addEventListener("change", saring);
    const cr = $app.querySelector("#cari-rev");
    cr?.addEventListener("input", () => { sessionStorage.setItem("so-cari-rev", cr.value); saring(); });
    $app.querySelector("#batas").addEventListener("change", () => tampil());
    saring();
    $app.querySelector("#pilih-semua")?.addEventListener("change", (e) => tbl.querySelectorAll("tbody tr:not([hidden]) .pilih").forEach((c) => { c.checked = e.target.checked; }));
  }
  on("ulang", async (e) => {
    const bagian = e.currentTarget.dataset.bagian || "RAK";
    const ids = [...$app.querySelectorAll(".pilih:checked")].filter((c) => bagian === "RAK" || c.dataset.g === "1").map((c) => c.value);
    if (!ids.length) return toast(bagian === "GUDANG" ? "Centang dulu SKU (yang punya stok gudang) untuk dihitung ulang" : "Centang dulu SKU yang mau dihitung ulang", true);
    if (await aman(() => rpc("so_hitung_ulang", { p_sesi: id, p_item: ids, p_catatan: $app.querySelector("#cat-ulang").value, p_bagian: bagian }), `${ids.length} SKU diminta hitung ulang ${bagian === "GUDANG" ? "gudang" : "rak"}`) !== undefined) tampil();
  });
  $app.querySelectorAll("[data-koreksi]").forEach((inp) => {
    const simpan = async () => {
      if (inp.value === inp.dataset.awal) return;
      if (inp.value === "" || Number(inp.value) < 0) { inp.value = inp.dataset.awal; return toast("Isi angka (boleh 0)", true); }
      const k = inp.dataset.koreksi, v = Number(inp.value);
      inp.disabled = true;
      const r = await aman(() => rpc("so_koreksi", { p_item: inp.dataset.id, p_rak: k === "rak" ? v : null, p_gudang: k === "gudang" ? v : null }), "Koreksi tersimpan");
      inp.disabled = false;
      if (r !== undefined) {
        inp.dataset.awal = inp.value; S.barusKoreksi = inp.dataset.id + "|" + k;
        await tampil();
        const baru = $app.querySelector(`[data-koreksi="${k}"][data-id="${CSS.escape(S.barusKoreksi.split("|")[0])}"]`);
        if (baru) { const tr = baru.closest("tr"); tr.classList.add("so-baru"); setTimeout(() => tr.classList.remove("so-baru"), 2500); }
      } else inp.value = inp.dataset.awal;
    };
    inp.addEventListener("change", simpan);
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") inp.blur(); if (e.key === "Escape") { inp.value = inp.dataset.awal; inp.blur(); } });
  });
  on("setujui", async () => {
    const hit = items.filter((i) => i.nol_ok && i.hitung_ke > 0).map((i) => hitungBaris(i));
    const beda = hit.filter((h) => h.sel !== 0 || (h.selG || 0) !== 0).length;
    if (!(await konfirmasi("Otorisasi & kirim ke BigSeller", `<p>${hit.length} SKU akan disamakan dengan hasil hitung (${beda} SKU ada selisih).</p><p>Robot memasukkan stok hasil hitung ke BigSeller (Penambahan/Pengurangan Stok, harga satuan = modal BigSeller), lalu mengecek ulang. Stok Tersedia kembali normal dan produk bisa dijual lagi.</p>`, "Otorisasi & kirim"))) return;
    if (await aman(() => rpc("so_setujui", { p_sesi: id }), "Robot diminta mengirim ke BigSeller")) tampil();
  });
  on("kirim-ulang", async () => { if (await aman(() => rpc("so_kirim_ulang", { p_sesi: id }), "Robot diminta mengirim/cek ulang")) tampil(); });
  on("ekspor", () => { try { eksporExcel(sesi, items); } catch (e) { toast("Gagal membuat Excel: " + (e.message || e), true); } });
  on("batal", async () => {
    const adaNol = items.some((i) => i.nol_qty > 0);
    if (!(await konfirmasi("Batalkan sesi SO?", adaNol ? `<p>Stok yang tadi dinolkan akan <b>dikembalikan</b> robot ke BigSeller (sebesar stok sebelum dikunci). Hasil hitung tidak dipakai.</p>` : `<p>Sesi ditutup tanpa mengubah BigSeller.</p>`, "Batalkan sesi", true))) return;
    if (await aman(() => rpc("so_batal", { p_sesi: id }), "Sesi dibatalkan") !== undefined) tampil();
  });
}

// ------------------------------------------------------------------ pemilih SKU (cari + centang banyak)
const PILIH = new Map(); // kode -> { kode, nama, gudang }
let HASIL = [];
function pasangPemilih(sesiId) {
  const inp = $app.querySelector("#cari-sku");
  if (!inp) return;
  const kotak = $app.querySelector("#hasil-sku"), tray = $app.querySelector("#pilihan");
  const gambarPilihan = () => {
    if (!PILIH.size) { tray.innerHTML = ""; return; }
    tray.innerHTML = `<div class="so-tray"><div class="so-tray-k"><b>${PILIH.size} SKU dipilih</b><button class="so-tautan-btn" data-x="kosong">Kosongkan</button></div>
      <div class="so-chips">${[...PILIH.values()].map((p) => `<span class="so-chip-sku"><span class="mono">${esc(p.kode)}</span>${p.gudang ? `<i title="${esc(p.gudang)}">+gudang</i>` : ""}<button data-buang="${esc(p.kode)}" aria-label="Hapus">×</button></span>`).join("")}</div>
      <button class="so-btn so-utama" data-x="masuk">Tambah ${PILIH.size} SKU ke sesi</button></div>`;
    tray.querySelectorAll("[data-buang]").forEach((b) => b.addEventListener("click", () => { PILIH.delete(b.dataset.buang); gambarPilihan(); gambarHasil(); }));
    tray.querySelector('[data-x="kosong"]').addEventListener("click", () => { PILIH.clear(); gambarPilihan(); gambarHasil(); });
    tray.querySelector('[data-x="masuk"]').addEventListener("click", async (e) => {
      e.target.disabled = true;
      const r = await aman(() => rpc("so_tambah_sku", { p_sesi: sesiId, p_sku: [...PILIH.keys()] }));
      e.target.disabled = false;
      if (!r) return;
      toast(`${r.masuk} SKU ditambahkan` + (r.di_sesi_lain.length ? `, ${r.di_sesi_lain.length} sedang di sesi SO lain` : ""), r.di_sesi_lain.length > 0);
      PILIH.clear(); HASIL = []; tampil();
    });
  };
  const gambarHasil = () => {
    const q = inp.value.trim();
    if (q.length < 2) { kotak.innerHTML = q ? `<p class="so-redup so-pad">Ketik minimal 2 huruf…</p>` : ""; return; }
    if (!HASIL.length) { kotak.innerHTML = `<p class="so-redup so-pad">Tidak ada SKU yang cocok dengan “${esc(q)}”.</p>`; return; }
    const bisa = HASIL.filter((h) => !h.di_sesi && !h.sesi_lain);
    const semua = bisa.length && bisa.every((h) => PILIH.has(h.kode));
    kotak.innerHTML = `<div class="so-hasil"><label class="so-hasil-k"><input type="checkbox" id="pilih-hasil" ${semua ? "checked" : ""} ${bisa.length ? "" : "disabled"}> Pilih semua (${bisa.length})<span class="so-redup">${HASIL.length}${HASIL.length >= 100 ? "+" : ""} hasil${HASIL.length >= 100 ? " — perjelas pencarian untuk melihat lainnya" : ""}</span></label>
      <div class="so-hasil-l">${HASIL.map((h) => { const kunci = h.di_sesi || h.sesi_lain;
        return `<label class="so-hasil-b ${kunci ? "mati" : ""} ${PILIH.has(h.kode) ? "pilih" : ""}"><input type="checkbox" data-kode="${esc(h.kode)}" ${PILIH.has(h.kode) || h.di_sesi ? "checked" : ""} ${kunci ? "disabled" : ""}>
          ${h.foto ? `<img src="${esc(h.foto)}" loading="lazy" alt="">` : `<span class="so-img-kosong"></span>`}
          <span class="so-hasil-t"><span class="mono"><b>${esc(h.kode)}</b></span><span class="so-redup so-nama">${esc(h.nama || "")}</span></span>
          <span class="so-hasil-i">${h.di_sesi ? `<span class="so-chip ok">sudah di sesi</span>` : h.sesi_lain ? `<span class="so-chip warn">di ${esc(h.sesi_lain)}</span>` : ""}${h.gudang ? `<span class="so-chip info" title="${esc(h.gudang)}">+ gudang</span>` : ""}<span class="so-redup">${esc(h.rak || "")}</span></span></label>`; }).join("")}</div></div>`;
    kotak.querySelectorAll("[data-kode]").forEach((c) => c.addEventListener("change", () => {
      const h = HASIL.find((x) => x.kode === c.dataset.kode);
      if (c.checked) PILIH.set(h.kode, h); else PILIH.delete(h.kode);
      c.closest(".so-hasil-b").classList.toggle("pilih", c.checked);
      const sm = kotak.querySelector("#pilih-hasil"); if (sm) sm.checked = bisa.every((x) => PILIH.has(x.kode));
      gambarPilihan();
    }));
    kotak.querySelector("#pilih-hasil")?.addEventListener("change", (e) => { bisa.forEach((h) => (e.target.checked ? PILIH.set(h.kode, h) : PILIH.delete(h.kode))); gambarHasil(); gambarPilihan(); });
  };
  let t, urut = 0;
  inp.addEventListener("input", () => {
    clearTimeout(t);
    t = setTimeout(async () => {
      const q = inp.value.trim(), ke = ++urut;
      if (q.length < 2) { HASIL = []; return gambarHasil(); }
      kotak.innerHTML = `<p class="so-redup so-pad">Mencari…</p>`;
      const r = await rpc("so_cari_sku", { p_sesi: sesiId, p_q: q, p_batas: 100 }).catch((e) => { toast(e.message, true); return []; });
      if (ke !== urut) return;
      HASIL = r || []; gambarHasil();
    }, 250);
  });
  inp.addEventListener("keydown", (e) => { if (e.key === "Escape") { inp.value = ""; HASIL = []; gambarHasil(); } });
  gambarPilihan();
  inp.focus();
}

// ------------------------------------------------------------------ halaman hitung (buta; juga untuk karyawan di HP)
async function halamanHitung(id, bagian = "RAK") {
  const GD = bagian === "GUDANG";
  const { data: sesi } = await sb.from("so_sesi").select("id,nomor,judul,status,paket_beres_pada,paket_beres_oleh,rak_selesai_pada,rak_selesai_oleh,gudang_selesai_pada,gudang_selesai_oleh").eq("id", id).maybeSingle();
  if (!sesi) { $app.innerHTML = `<div class="so-kosong">${bolehAtur() ? "Sesi tidak ditemukan." : "Tidak ada yang perlu dihitung di sesi ini."} <a href="#/">Kembali</a></div>`; return; }
  const kembali = `<a class="so-tautan" href="#/${bolehAtur() ? `s/${id}` : ""}">← ${bolehAtur() ? "Kembali ke sesi" : "Daftar"}</a>`;
  if (GD && !owner()) { $app.innerHTML = `${kembali}<div class="so-kosong"><h2>Hitung gudang besar</h2><p>Stok gudang besar hanya diisi oleh pemilik / yang berwenang.</p><p><a class="so-btn" href="#/s/${id}/hitung">Buka hitung rak</a></p></div>`; return; }
  if (sesi.status !== "MENGHITUNG") {
    const KET = {
      DRAF: "SKU sedang dipilih. Hitung dimulai setelah stok dikunci oleh pemilik / yang berwenang.",
      MENGUNCI: "Stok sedang dikunci robot. Tunggu sebentar, halaman ini diperbarui sendiri.",
      REVIEW: "Hasil hitungan sudah dikirim dan sedang dicek pemilik. Tidak bisa diubah lagi, kecuali dikembalikan untuk dihitung ulang.",
      MENGIRIM: "Hasil sudah disetujui dan sedang dikirim ke BigSeller.",
      SELESAI: "Selesai. Stok BigSeller sudah disamakan dengan hasil hitungan.",
      PERLU_CEK: "Hasil sudah disetujui; pengiriman ke BigSeller sedang dicek pemilik.",
      MEMBATALKAN: "Sesi sedang dibatalkan.", BATAL: "Sesi ini dibatalkan.",
    };
    if (!bolehAtur()) { $app.innerHTML = `${kembali}<div class="so-kosong"><h2>${esc(sesi.nomor)}</h2><p>Tidak ada yang perlu dihitung di sesi ini.</p></div>`; return; }
    $app.innerHTML = `${kembali}<div class="so-kosong"><h2>${esc(sesi.nomor)} ${chip(sesi.status)}</h2><p>${KET[sesi.status] || "Sesi ini tidak sedang dihitung."}</p>${sesi.status === "DRAF" ? `<p><a class="so-btn" href="#/s/${id}">Lihat / pilih SKU</a></p>` : ""}</div>`;
    if (["MENGUNCI", "MENGIRIM", "MEMBATALKAN"].includes(sesi.status)) jadwal(8000);
    return;
  }
  const robot = bolehAtur() ? await rpc("so_robot_status", { p_sesi: id }).catch(() => null) : null;
  const rows = await rpc("so_daftar_hitung", { p_sesi: id, p_bagian: bagian }).catch((e) => { toast(e.message, true); return []; });
  if (!GD && !S.rakList) S.rakList = await rpc("so_daftar_rak").catch(() => []);
  const filter = sessionStorage.getItem("so-filter") || "belum";
  const cari = sessionStorage.getItem("so-cari") || "";
  const tampilRows = rows.filter((r) => (filter === "semua" || (filter === "belum" ? !r.sudah : r.sudah)) &&
    (!cari || (r.sku + " " + (r.nama || "") + " " + (r.rak || "")).toUpperCase().includes(cari.toUpperCase())));
  const sudah = rows.filter((r) => r.sudah).length;
  const terkirim = GD ? sesi.gudang_selesai_pada : sesi.rak_selesai_pada, terkirimOleh = GD ? sesi.gudang_selesai_oleh : sesi.rak_selesai_oleh;
  const adaUlang = rows.some((r) => r.minta_ulang);
  const kunciInput = (!GD && !sesi.paket_beres_pada) || (terkirim && !adaUlang);
  const siapKirim = !terkirim && rows.length > 0 && rows.every((r) => r.sudah && !r.minta_ulang);
  const nmBag = GD ? "gudang" : "rak";
  $app.innerHTML = `
    ${kembali}
    <div class="so-kepala"><div><h1>Hitung ${GD ? "gudang besar" : "rak"} <span class="mono">${esc(sesi.nomor)}</span></h1><p class="so-redup">${esc(sesi.judul || "")}</p></div>
      <div class="so-hitung-angka"><b>${sudah}</b>/${rows.length}<span>dihitung</span></div></div>
    ${bolehAtur() ? `<div id="robot">${panelRobot(robot, sesi)}</div>` : ""}
    ${!GD && !sesi.paket_beres_pada ? `<div class="so-kartu warn"><b>Belum bisa input.</b> Pastikan dulu semua paket pesanan SKU ini sudah diambil dari rak, lalu tekan tombol di bawah.<div class="so-baris"><button class="so-btn so-utama" data-act="paket">Sudah, semua paket diambil</button></div></div>` : ""}
    ${terkirim && !adaUlang ? `<div class="so-kartu ok"><b>Hasil hitung ${nmBag} sudah dikirim</b> ${esc(terkirimOleh || "")} · ${wib(terkirim)}<p class="so-redup">Tidak bisa diubah lagi, kecuali pemilik meminta hitung ulang.</p></div>`
      : !kunciInput ? `<div class="so-kartu ${siapKirim ? "ok" : ""}"><div class="so-baris"><div><b>Kirim hasil hitung ${nmBag}${GD ? "" : " ke pemilik"}</b><p class="so-redup">${siapKirim ? `Semua SKU sudah dihitung. Setelah dikirim, hasil tidak bisa diubah lagi kecuali dikembalikan untuk dihitung ulang.` : `Bisa dikirim setelah semua SKU dihitung (${rows.filter((r) => !r.sudah || r.minta_ulang).length} lagi).`}</p></div>
      <button class="so-btn so-utama" data-act="kirim-hasil" ${siapKirim ? "" : "disabled"}>Kirim hasil ${nmBag}</button></div></div>` : ""}
    <div class="so-baris so-saring">
      <input class="so-in" id="cari" placeholder="Cari SKU / nama / rak" value="${esc(cari)}">
      ${["belum", "sudah", "semua"].map((f) => `<button class="so-btn so-kecil ${filter === f ? "so-aktif" : ""}" data-f="${f}">${{ belum: "Belum", sudah: "Sudah", semua: "Semua" }[f]}</button>`).join("")}
    </div>
    <div class="so-daftar-hitung">
      ${GD ? "" : `<datalist id="so-rak-list">${(S.rakList || []).map((x) => `<option value="${esc(x)}">`).join("")}</datalist>`}
      ${tampilRows.map((r) => `<div class="so-kartu so-item ${r.sudah ? "sudah" : ""} ${r.minta_ulang ? "ulang" : ""}" data-id="${r.id}">
        ${r.foto ? `<img class="so-foto" loading="lazy" src="${esc(r.foto)}" alt="">` : `<div class="so-foto"></div>`}
        <div class="so-info"><div class="mono so-sku">${esc(r.sku)}</div><div class="so-redup so-nama">${esc(r.nama || "")}</div>
          <div class="so-redup">${GD ? `SKU Gudang: <span class="mono">${esc(r.sku_gudang || "")}</span>` : `Rak: <span class="so-rak-nm">${esc(r.rak || "–")}</span>`}${r.minta_ulang ? ` · <span class="so-chip warn">hitung ulang</span>` : r.sudah ? ` · <span class="so-chip ok">sudah</span>` : ""}</div></div>
        <div class="so-isian">
          ${GD ? `<label>Jumlah di gudang<input class="so-in so-angka" type="number" inputmode="numeric" min="0" data-k="gudang" value="${r.gudang_saya ?? ""}" ${kunciInput ? "disabled" : ""}></label>`
            : `<label>Jumlah di rak<input class="so-in so-angka" type="number" inputmode="numeric" min="0" data-k="rak" value="${r.rak_saya ?? ""}" ${kunciInput ? "disabled" : ""}></label>
          <label>Lokasi rak<input class="so-in so-lokasi" list="so-rak-list" autocomplete="off" data-k="lokasi" data-awal="${esc(r.rak || "")}" value="${esc(r.rak || "")}" placeholder="mis. RAK 04-D" ${kunciInput ? "disabled" : ""}></label>`}
          <button class="so-btn so-utama" data-simpan ${kunciInput ? "disabled" : ""}>${r.sudah ? "Ubah" : "Simpan"}</button>
        </div></div>`).join("") || `<div class="so-kosong">${filter === "belum" && rows.length ? "Semua SKU sudah dihitung 🎉" : "Tidak ada SKU."}</div>`}
    </div>`;
  pasangRobot($app);
  $app.querySelector('[data-act="kirim-hasil"]')?.addEventListener("click", async () => {
    if (!(await konfirmasi(`Kirim hasil hitung ${nmBag}?`, `<p>${rows.length} SKU akan dikirim ke pemilik untuk dicek.</p><p>Setelah dikirim, hasil <b>tidak bisa diubah lagi</b>, kecuali dikembalikan untuk dihitung ulang.</p>`, `Kirim hasil ${nmBag}`))) return;
    if (await aman(() => rpc("so_selesai_hitung", { p_sesi: id, p_bagian: bagian }), `Hasil hitung ${nmBag} terkirim`) !== undefined) tampil();
  });
  $app.querySelector('[data-act="paket"]')?.addEventListener("click", async () => { if (await aman(() => rpc("so_paket_beres", { p_sesi: id }), "Dicatat") !== undefined) tampil(); });
  const c = $app.querySelector("#cari");
  c.addEventListener("input", () => { sessionStorage.setItem("so-cari", c.value); clearTimeout(c._t); c._t = setTimeout(() => tampil().then(() => { const n = $app.querySelector("#cari"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }), 350); });
  $app.querySelectorAll("[data-f]").forEach((b) => b.addEventListener("click", () => { sessionStorage.setItem("so-filter", b.dataset.f); tampil(); }));
  $app.querySelectorAll(".so-item").forEach((el) => {
    const simpan = async () => {
      const btn = el.querySelector("[data-simpan]");
      let r;
      if (GD) {
        const gd = el.querySelector('[data-k="gudang"]').value;
        if (gd === "") return toast("Isi jumlah di gudang (boleh 0)", true);
        btn.disabled = true;
        r = await aman(() => rpc("so_input_gudang", { p_item: el.dataset.id, p_gudang: Number(gd) }));
      } else {
        const rak = el.querySelector('[data-k="rak"]').value;
        if (rak === "") return toast("Isi jumlah di rak (boleh 0)", true);
        const lk = el.querySelector('[data-k="lokasi"]'), lokasi = lk ? lk.value.trim().toUpperCase().replace(/\s+/g, " ") : "";
        const ubahRak = lk && lokasi && lokasi !== String(lk.dataset.awal || "").toUpperCase();
        if (lk && !lokasi && lk.dataset.awal) return toast("Lokasi rak jangan dikosongkan", true);
        if (ubahRak && !(S.rakList || []).includes(lokasi) && !(await konfirmasi("Rak baru?", `<p>Rak <b>${esc(lokasi)}</b> belum pernah dipakai SKU lain. Pastikan penulisannya benar.</p>`, "Ya, simpan"))) return;
        btn.disabled = true;
        r = await aman(() => rpc("so_input", { p_item: el.dataset.id, p_rak: Number(rak), p_lokasi: ubahRak ? lokasi : null }));
        if (r !== undefined && ubahRak) { lk.dataset.awal = lokasi; lk.value = lokasi; const nm = el.querySelector(".so-rak-nm"); if (nm) nm.textContent = lokasi; if (!S.rakList.includes(lokasi)) S.rakList.push(lokasi); }
      }
      btn.disabled = false;
      if (r !== undefined) { el.classList.add("sudah"); el.classList.remove("ulang"); btn.textContent = "Ubah"; toast(`${el.querySelector(".so-sku").textContent} tersimpan`);
        const n = $app.querySelector(".so-hitung-angka b"); if (n && !el.dataset.sdh) { el.dataset.sdh = 1; n.textContent = String(Number(n.textContent) + 1); if (Number(n.textContent) >= rows.length) tampil(); } }
    };
    el.querySelector("[data-simpan]").addEventListener("click", simpan);
    el.querySelectorAll("input").forEach((inp, i, all) => inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { if (i < all.length - 1) all[i + 1].focus(); else simpan(); } }));
    if (el.classList.contains("sudah")) el.dataset.sdh = 1;
  });
  if (robot && (robot.status === "ANTRE" || robot.status === "BERJALAN")) jadwal(6000);
}

mulai().catch((e) => { $app.innerHTML = `<div class="so-kosong">Gagal memuat: ${esc(e.message || e)}</div>`; });

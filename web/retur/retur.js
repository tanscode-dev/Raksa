// Pantau Retur — Business Manager (/raksa/retur/). Halaman terpisah dari Raksa, data lewat RPC retur_* (Supabase BM).
// Tahap 1: scan paket retur saat diterima dari kurir. Tahap 2 (buka & cek) tetap "Input retur" di Raksa.
// Daftar pantau: pesanan yang seharusnya kembali, umur sejak batal/dikirim, dan pesan siap tempel untuk CS.
import { createClient } from "@supabase/supabase-js";

const SB_URL = "https://huewrdenasnocclygtwv.supabase.co";
const SB_KEY = "sb_publishable_Z3O0eB9HC7meiIcgyb7qlg_tbt6V8d5";
const DI_BM = location.hostname === "business-manager-tanscode.vercel.app";

// ------------------------------------------------------------------ sesi login dari cookie Business Manager (sama dengan Raksa & SO)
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
const sb = window.__SB_UJI || createClient(SB_URL, SB_KEY, { auth: { storage: kue, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });

// ------------------------------------------------------------------ bantuan
const $app = document.getElementById("app");
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const angka = (n) => Number(n || 0).toLocaleString("id-ID");
const p2 = (n) => String(n).padStart(2, "0");
const wibD = (x) => new Date(new Date(x).getTime() + 7 * 3600e3);
const tgl = (x) => { if (!x) return "–"; const d = wibD(x); return `${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`; };
const wib = (x) => { if (!x) return "–"; const d = wibD(x); return `${tgl(x)} ${p2(d.getUTCHours())}.${p2(d.getUTCMinutes())} WIB`; };
const hariSejak = (x) => (x ? Math.max(0, Math.floor((Date.now() - new Date(x).getTime()) / 864e5)) : null);
const jamSejak = (x) => (x ? Math.max(0, (Date.now() - new Date(x).getTime()) / 36e5) : null);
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
// dialog sederhana: isi HTML, tombol, opsional kolom keterangan
function dialog({ judul, isi, tombol = "Simpan", bahaya = false, kolom = null, wajib = false, lebar = false }) {
  return new Promise((res) => {
    const d = document.createElement("div"); d.className = "so-dlg";
    d.innerHTML = `<div class="so-dlg-k${lebar ? " lebar" : ""}"><h3>${esc(judul)}</h3><div class="so-dlg-i">${isi || ""}
      ${kolom ? `<textarea class="so-in so-area" id="dlg-ket" rows="3" placeholder="${esc(kolom)}"></textarea>` : ""}</div>
      <div class="so-dlg-t"><button class="so-btn" data-x="0">${tombol ? "Batal" : "Tutup"}</button>${tombol ? `<button class="so-btn ${bahaya ? "so-bahaya" : "so-utama"}" data-x="1">${esc(tombol)}</button>` : ""}</div></div>`;
    const selesai = (ok) => { const v = d.querySelector("#dlg-ket")?.value.trim() ?? ""; if (ok && kolom && wajib && !v) { toast("Isi keterangan dulu.", true); return; } d.remove(); res(ok ? { ket: v } : null); };
    d.addEventListener("click", (e) => { const b = e.target.closest("[data-x]"); if (b) selesai(b.dataset.x === "1"); else if (e.target === d) selesai(false); });
    document.body.appendChild(d);
    (d.querySelector("#dlg-ket") || d.querySelector('[data-x="1"]') || d.querySelector('[data-x="0"]')).focus();
    d._ikat = d; dialog.aktif = d;
  });
}
async function salin(teks) {
  try { await navigator.clipboard.writeText(teks); toast("Pesan disalin. Tempel di chat CS."); }
  catch { const t = document.createElement("textarea"); t.value = teks; document.body.appendChild(t); t.select(); try { document.execCommand("copy"); toast("Pesan disalin. Tempel di chat CS."); } catch { toast("Gagal menyalin. Salin manual dari kotak pesan.", true); } t.remove(); }
}
function bunyi(ok) {
  try { const a = new (window.AudioContext || window.webkitAudioContext)(), o = a.createOscillator(), g = a.createGain();
    o.frequency.value = ok ? 880 : 300; o.connect(g); g.connect(a.destination); g.gain.value = 0.08; o.start(); o.stop(a.currentTime + (ok ? 0.12 : 0.35)); } catch {}
}

// kurir dari awalan resi (perkiraan)
function kurir(resi) {
  const r = String(resi || "").toUpperCase();
  if (r.startsWith("SPX")) return "SPX Express";
  if (/^(JX|JP|JO|JT|JD|JZ)\d/.test(r)) return "J&T Express";
  if (r.startsWith("LX")) return "LEX (Lazada Logistics)";
  if (/^(TKP|TKS|CM|CGK)/.test(r)) return "JNE";
  if (r.startsWith("ID") && r.length > 12) return "Ninja Xpress";
  return "";
}
const isiTeks = (isi, maks = 99) => { const l = (isi || []).map((x) => `${x.sku} ×${x.qty}`); return l.length > maks ? l.slice(0, maks).join(", ") + ` +${l.length - maks} lagi` : l.join(", "); };
const pcs = (isi) => (isi || []).reduce((a, x) => a + (+x.qty || 0), 0);

// ------------------------------------------------------------------ klasifikasi pesanan
const TAHAP = {
  LEWAT: { label: "Lewat 14 hari", tone: "bad", urut: 1 },
  TIBA_LAMA: { label: "Tiba, belum dicek", tone: "bad", urut: 2 },
  BELUM: { label: "Belum sampai", tone: "warn", urut: 3 },
  TIBA: { label: "Tiba hari ini", tone: "warn", urut: 4 },
  JALAN: { label: "Dalam perjalanan", tone: "info", urut: 5 },
  HILANG: { label: "Hilang / klaim", tone: "ungu", urut: 6 },
  SELESAI: { label: "Sudah dicek", tone: "ok", urut: 7 },
  ABAIKAN: { label: "Diabaikan", tone: "", urut: 8 },
};
const AKSI = { CS_MARKETPLACE: "Hubungi CS marketplace", CS_KURIR: "Hubungi CS kurir", KLAIM: "Ajukan klaim", HILANG: "Tandai hilang", ABAIKAN: "Abaikan", BUKA_LAGI: "Buka lagi", CATATAN: "Catatan" };
function nilai(o) {
  const tindak = o.tindak || [];
  const kunci = tindak.find((t) => ["ABAIKAN", "HILANG", "BUKA_LAGI"].includes(t.aksi));
  const acuan = o.batal || o.selesai || o.dikirim;
  const umur = hariSejak(acuan);
  let t;
  if (o.kasus) t = "SELESAI";
  else if (kunci && kunci.aksi === "ABAIKAN") t = "ABAIKAN";
  else if (o.abaikanRaksa && !(kunci && kunci.aksi === "BUKA_LAGI")) t = "ABAIKAN";
  else if (o.tiba) t = jamSejak(o.tiba.pada) >= 24 ? "TIBA_LAMA" : "TIBA";
  else if ((kunci && kunci.aksi === "HILANG") || (/hilang/i.test(o.alasan || "") && !(kunci && kunci.aksi === "BUKA_LAGI"))) t = "HILANG";
  else t = umur > 14 ? "LEWAT" : umur > 7 ? "BELUM" : "JALAN";
  const jenis = o.status === "PENGEMBALIAN" ? "Retur pembeli" : /hilang/i.test(o.alasan || "") ? "Paket hilang" : /gagal/i.test(o.alasan || "") ? "Gagal dikirim" : o.pembatal === "Pembeli" ? "Pembeli batal setelah dikirim" : "Batal setelah dikirim";
  return { ...o, tahap: t, umur, acuan, jenis, kurir: kurir(o.resi), terakhir: tindak[0] || null };
}
function pesanCs(o, ke) {
  const hari = o.umur != null ? `${o.umur} hari` : "beberapa hari";
  const kejadian = o.status === "PENGEMBALIAN" ? `sedang dalam proses pengembalian (retur) dari pembeli` : `dibatalkan${o.batal ? ` pada ${tgl(o.batal)}` : ""}${o.alasan ? ` dengan alasan "${o.alasan}"` : ""} setelah paket dikirim${o.dikirim ? ` tanggal ${tgl(o.dikirim)}` : ""}`;
  const isi = isiTeks(o.isi, 8);
  if (ke === "kurir") return `Halo CS ${o.kurir || "kurir"}, kami pengirim (penjual toko ${o.toko || "-"}) untuk resi ${o.resi || "-"} (pesanan ${o.marketplace || ""} ${o.nomor}).\n` +
    `Paket ini ${kejadian}, jadi seharusnya dikembalikan ke alamat kami. Sampai hari ini (${tgl(new Date())}), sudah ${hari}, paket belum kami terima.\n` +
    `Mohon bantu cek posisi terakhir paket dan kapan dikirim kembali ke kami.${isi ? `\nIsi paket: ${isi}.` : ""}\nTerima kasih.`;
  return `Halo CS ${o.marketplace || "marketplace"}, kami penjual dari toko ${o.toko || "-"}.\n` +
    `Pesanan ${o.nomor} (resi ${o.resi || "-"}${o.kurir ? `, ${o.kurir}` : ""}) ${kejadian}. Sampai hari ini (${tgl(new Date())}), sudah ${hari}, paketnya belum kami terima kembali.\n` +
    `Mohon bantu cek posisi paket dan tindak lanjutnya (pengembalian ke penjual atau kompensasi bila paket hilang).${isi ? `\nIsi paket: ${isi}.` : ""}\nTerima kasih.`;
}

// ------------------------------------------------------------------ status halaman
const S = { akses: null, data: null, saring: "perlu", cari: "", pilih: new Set(), muat: 0 };
const bolehAtur = () => S.akses === "OWNER" || S.akses === "ADMIN";
function rute() { const h = location.hash.replace(/^#\/?/, ""); return h === "pantau" && bolehAtur() ? "pantau" : h === "terima" || !bolehAtur() ? "terima" : "pantau"; }
window.addEventListener("hashchange", () => tampil());

async function mulai() {
  if (!DI_BM && !window.__SB_UJI && !/localhost|127\.0\.0\.1/.test(location.hostname)) {
    $app.innerHTML = `<div class="so-kosong"><h2>Pantau Retur</h2><p>Buka halaman ini dari Business Manager:</p><p><a class="so-btn so-utama" href="https://business-manager-tanscode.vercel.app/raksa/retur/">Buka di Business Manager</a></p></div>`;
    return;
  }
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { $app.innerHTML = `<div class="so-kosong"><h2>Pantau Retur</h2><p>Silakan masuk Business Manager dulu.</p><p><a class="so-btn so-utama" href="/login?next=/raksa/retur/">Masuk</a></p></div>`; return; }
  S.akses = await rpc("retur_akses").catch(() => null);
  if (!S.akses) { $app.innerHTML = `<div class="so-kosong"><h2>Pantau Retur</h2><p>Akun ini belum punya akses <b>Raksa</b>. Minta pemilik memberi hak Raksa di Business Manager → Pengguna &amp; Akses.</p></div>`; return; }
  tampil();
}

function kepala(aktif) {
  return `<div class="so-kepala"><div><h1>Pantau Retur</h1><p class="so-redup">Tahap 1: scan paket retur saat diterima dari kurir. Tahap 2: bagian retur membuka &amp; mengecek lewat <b>Input retur</b> di Raksa.</p></div>
    <div class="so-baris"><a class="so-btn" href="/raksa/">← Raksa</a></div></div>
    ${bolehAtur() ? `<div class="rt-tab"><a href="#/pantau" class="${aktif === "pantau" ? "aktif" : ""}">Daftar pantau</a><a href="#/terima" class="${aktif === "terima" ? "aktif" : ""}">Scan terima paket</a></div>` : ""}`;
}
async function tampil() {
  const r = rute();
  if (r === "terima") return halamanTerima();
  return halamanPantau();
}

// ------------------------------------------------------------------ tahap 1: scan terima
async function halamanTerima() {
  $app.innerHTML = `${kepala("terima")}
    <div class="so-kartu rt-scan">
      <label for="rt-kode"><b>Scan resi di depan paket</b> <span class="so-redup">(atau ketik nomor pesanan), lalu Enter. Paket tidak perlu dibuka.</span></label>
      <div class="so-baris" style="margin-top:8px"><input id="rt-kode" class="so-in rt-besar" autocomplete="off" autocapitalize="characters" inputmode="text" placeholder="Resi / nomor pesanan">
        <button class="so-btn so-utama rt-besar-btn" data-act="simpan">Catat tiba</button><button class="so-btn rt-besar-btn" data-act="kamera">Kamera</button></div>
      <input id="rt-cat" class="so-in" style="width:100%;margin-top:8px" placeholder="Catatan (opsional), mis. paket penyok / segel rusak / nomor pesanan di label">
      <div id="rt-kam" hidden><video id="rt-vid" playsinline muted></video><p class="so-redup" id="rt-kam-p">Arahkan kamera ke barcode resi…</p><button class="so-btn so-kecil" data-act="kamera-tutup">Tutup kamera</button></div>
    </div>
    <div id="rt-hasil"></div>
    <div class="so-kartu"><div class="so-baris" style="justify-content:space-between"><h2 style="margin:0">Paket yang discan 2 hari terakhir</h2><span class="so-redup" id="rt-n"></span></div><div id="rt-terakhir" class="so-redup" style="margin-top:8px">Memuat…</div></div>`;
  const inp = $app.querySelector("#rt-kode");
  inp.focus();
  const kirim = async (kode) => {
    kode = (kode || inp.value).trim(); if (!kode) return;
    inp.value = ""; inp.disabled = true;
    const r = await aman(() => rpc("retur_scan", { p_kode: kode, p_catatan: $app.querySelector("#rt-cat").value }));
    inp.disabled = false; inp.focus();
    if (!r) { bunyi(false); return; }
    $app.querySelector("#rt-cat").value = "";
    bunyi(r.hasil === "BARU");
    $app.querySelector("#rt-hasil").innerHTML = kartuHasil(r);
    muatTerakhir();
  };
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); kirim(); } });
  $app.querySelector('[data-act="simpan"]').addEventListener("click", () => kirim());
  $app.querySelector('[data-act="kamera"]').addEventListener("click", () => kamera(kirim));
  $app.querySelector('[data-act="kamera-tutup"]').addEventListener("click", () => kamera.stop && kamera.stop());
  muatTerakhir();
}
function kartuHasil(r) {
  const isi = (r.isi || []).map((x) => `<li><span class="mono">${esc(x.sku)}</span> ×${esc(x.qty)}${x.variasi ? ` <span class="so-redup">${esc(x.variasi)}</span>` : ""}</li>`).join("");
  if (r.hasil === "TIDAK_DIKENAL" || r.hasil === "SUDAH_TIDAK_DIKENAL")
    return `<div class="so-kartu warn"><h2>${r.hasil === "TIDAK_DIKENAL" ? "Tercatat tiba, tapi resi tidak dikenal" : "Kode ini sudah pernah discan"}</h2>
      <p><b class="mono">${esc(r.kode)}</b> tidak ada di data pesanan Raksa. Bisa jadi ini <b>resi retur dari pembeli</b> (beda dengan resi pengiriman awal).</p>
      <p>Paket tetap tercatat tiba (${wib(r.tiba_pada)}, ${esc(r.tiba_nama || "")}). Kalau di label ada nomor pesanan, scan/ketik nomor itu juga, atau admin mencocokkannya di Daftar pantau.</p></div>`;
  const sudah = r.hasil === "SUDAH";
  const tone = r.kasus ? "info" : sudah ? "warn" : r.diharapkan ? "ok" : "warn";
  return `<div class="so-kartu ${tone}"><h2>${sudah ? "Sudah pernah discan tiba" : "Tercatat tiba"} · <span class="mono">${esc(r.nomor)}</span></h2>
    <p>${esc(r.toko || "")} · resi <span class="mono">${esc(r.resi || "–")}</span> · ${sudah ? `pertama discan ${wib(r.tiba_pada)} oleh ${esc(r.tiba_nama || "–")}` : wib(r.tiba_pada)}</p>
    ${!r.diharapkan ? `<p><b>Perhatian:</b> di data Raksa pesanan ini berstatus <b>${esc(r.status || "–")}</b>, bukan batal/retur. Statusnya mungkin belum terbarui. Paket tetap dicatat tiba.</p>` : r.alasan ? `<p class="so-redup">${esc(r.alasan)}</p>` : ""}
    ${isi ? `<p><b>Isi seharusnya (${angka(pcs(r.isi))} pcs):</b></p><ul class="rt-isi">${isi}</ul>` : ""}
    <p>${r.kasus ? `Sudah dibuka &amp; dicek di Raksa (<b>${esc(r.kasus.id)}</b>).` : `<b>Lanjut:</b> serahkan ke bagian retur untuk dibuka sambil direkam video, lalu <b>Input retur</b> di Raksa.`}</p></div>`;
}
async function muatTerakhir() {
  const el = $app.querySelector("#rt-terakhir"); if (!el) return;
  const d = await rpc("retur_scan_terakhir", { p_jam: 48 }).catch((e) => { el.textContent = e.message; return null; });
  if (!d) return;
  $app.querySelector("#rt-n").textContent = `${angka(d.length)} paket`;
  el.className = "";
  el.innerHTML = !d.length ? `<p class="so-redup">Belum ada paket retur yang discan.</p>` : `<div class="so-gulir" style="max-height:420px;min-height:0"><table class="so-tabel"><thead><tr><th>Waktu</th><th>Pesanan / kode</th><th>Toko</th><th>Discan oleh</th><th>Dibuka &amp; dicek</th></tr></thead><tbody>
    ${d.map((x) => `<tr><td class="so-redup">${wib(x.tiba_pada)}</td><td class="mono">${esc(x.nomor || x.kode)}${x.nomor ? "" : ` <span class="so-chip warn">tidak dikenal</span>`}${x.catatan ? `<div class="so-redup">${esc(x.catatan)}</div>` : ""}</td><td>${esc(x.toko || "–")}</td><td>${esc(x.tiba_nama || "–")}</td><td>${x.dicek ? `<span class="so-chip ok">Sudah</span>` : `<span class="so-chip warn">Belum</span>`}</td></tr>`).join("")}
  </tbody></table></div>`;
}
// kamera: BarcodeDetector (Chrome Android). Satu kode terbaca → catat → kamera tetap menyala untuk paket berikutnya.
async function kamera(kirim) {
  const box = $app.querySelector("#rt-kam"), vid = $app.querySelector("#rt-vid"), p = $app.querySelector("#rt-kam-p");
  if (!("BarcodeDetector" in window)) { toast("Kamera scan belum didukung browser ini. Pakai alat scan barcode atau ketik resinya.", true); return; }
  let det;
  try { const ada = await window.BarcodeDetector.getSupportedFormats(); det = new window.BarcodeDetector({ formats: ["code_128", "code_39", "code_93", "qr_code", "ean_13", "codabar", "itf", "data_matrix"].filter((f) => ada.includes(f)) }); }
  catch { toast("Kamera scan tidak didukung di browser ini.", true); return; }
  let st;
  try { st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false }); }
  catch { toast("Izin kamera ditolak.", true); return; }
  box.hidden = false; vid.srcObject = st; await vid.play().catch(() => {});
  let jalan = true, terakhir = "", jeda = 0;
  kamera.stop = () => { jalan = false; st.getTracks().forEach((t) => t.stop()); box.hidden = true; };
  const putar = async () => {
    if (!jalan || !document.body.contains(vid)) { st.getTracks().forEach((t) => t.stop()); return; }
    try {
      const k = await det.detect(vid);
      const v = k && k[0] && k[0].rawValue && k[0].rawValue.trim();
      if (v && (v !== terakhir || Date.now() > jeda)) { terakhir = v; jeda = Date.now() + 4000; p.textContent = `Terbaca: ${v}`; await kirim(v); }
    } catch {}
    setTimeout(putar, 250);
  };
  putar();
}

// ------------------------------------------------------------------ daftar pantau (Owner/Admin)
const SARING = [
  ["perlu", "Perlu tindakan", (o) => ["LEWAT", "TIBA_LAMA", "BELUM", "TIBA"].includes(o.tahap)],
  ["jalan", "Dalam perjalanan", (o) => o.tahap === "JALAN"],
  ["hilang", "Hilang / klaim", (o) => o.tahap === "HILANG"],
  ["selesai", "Sudah dicek", (o) => o.tahap === "SELESAI"],
  ["abaikan", "Diabaikan", (o) => o.tahap === "ABAIKAN"],
  ["semua", "Semua", () => true],
];
async function halamanPantau(muatUlang = true) {
  if (muatUlang || !S.data) {
    if (!S.data) $app.innerHTML = `${kepala("pantau")}<div class="so-kosong">Memuat daftar retur…</div>`;
    const d = await rpc("retur_pantau").catch((e) => { $app.innerHTML = `${kepala("pantau")}<div class="so-kosong">${esc(e.message)}</div>`; return null; });
    if (!d) return;
    S.data = { ...d, pesanan: (d.pesanan || []).map(nilai) };
  }
  const semua = S.data.pesanan, td = S.data.tidakDikenal || [];
  const hit = (k) => semua.filter((o) => o.tahap === k).length;
  const f = SARING.find((x) => x[0] === S.saring) || SARING[0];
  const q = S.cari.trim().toUpperCase();
  const rows = semua.filter(f[2]).filter((o) => !q || [o.nomor, o.resi, o.paket, o.toko, ...(o.isi || []).map((x) => x.sku)].some((v) => String(v || "").toUpperCase().includes(q)))
    .sort((a, b) => TAHAP[a.tahap].urut - TAHAP[b.tahap].urut || (b.umur ?? 0) - (a.umur ?? 0));
  S.pilih = new Set([...S.pilih].filter((n) => rows.some((o) => o.nomor === n)));
  const kartu = (k, label, sub, tone) => `<button class="rt-ring ${tone}" data-saring-tahap="${k}"><span>${label}</span><b>${angka(k === "TD" ? td.length : hit(k))}</b><i>${sub}</i></button>`;
  $app.innerHTML = `${kepala("pantau")}
    <div class="rt-ringkas">
      ${kartu("LEWAT", "Lewat 14 hari", "belum sampai, ajukan klaim", "bad")}
      ${kartu("TIBA_LAMA", "Tiba, belum dicek", "lebih dari 1 hari · batas banding 2 hari", "bad")}
      ${kartu("BELUM", "Belum sampai", "8–14 hari · hubungi CS", "warn")}
      ${kartu("TIBA", "Tiba hari ini", "serahkan ke bagian retur", "warn")}
      ${kartu("JALAN", "Dalam perjalanan", "0–7 hari", "info")}
      ${kartu("HILANG", "Hilang / klaim", "cek ganti rugi", "ungu")}
      ${td.length ? kartu("TD", "Scan tidak dikenal", "cocokkan ke pesanan", "warn") : ""}
    </div>
    <p class="so-redup">Umur dihitung dari tanggal batal (atau tanggal kirim untuk retur pembeli). Data dari pesanan Raksa 120 hari terakhir. Status marketplace mengikuti upload/robot terakhir, jadi bisa tertinggal beberapa hari.</p>
    ${td.length ? `<div class="so-kartu warn"><h2>Scan tidak dikenal (${angka(td.length)})</h2><p class="so-redup">Paket sudah tiba tapi kodenya tidak ada di data pesanan. Cari nomor pesanannya (lihat label/isi paket), lalu hubungkan.</p>
      <table class="so-tabel"><thead><tr><th>Kode discan</th><th>Waktu</th><th>Oleh</th><th>Catatan</th><th></th></tr></thead><tbody>
      ${td.map((x) => `<tr><td class="mono">${esc(x.kode)}</td><td class="so-redup">${wib(x.pada)}</td><td>${esc(x.nama || "–")}</td><td>${esc(x.catatan || "")}</td><td class="k"><button class="so-btn so-kecil" data-hub="${x.id}">Hubungkan</button> <button class="so-btn so-kecil so-bahaya-garis" data-batal-tiba="${x.id}">Batalkan scan</button></td></tr>`).join("")}
      </tbody></table></div>` : ""}
    <div class="so-baris rt-saring">
      ${SARING.map(([k, l, fn]) => `<button class="so-btn so-kecil ${S.saring === k ? "so-aktif" : ""}" data-saring="${k}">${l} <span class="rt-n">${angka(semua.filter(fn).length)}</span></button>`).join("")}
      <input class="so-in" id="rt-cari" placeholder="Cari nomor pesanan / resi / SKU / toko" value="${esc(S.cari)}">
    </div>
    <div class="rt-massal" ${S.pilih.size ? "" : "hidden"}><b>${angka(S.pilih.size)} dipilih</b>
      <button class="so-btn so-kecil" data-massal="CS_MARKETPLACE">Sudah hubungi CS marketplace</button><button class="so-btn so-kecil" data-massal="CS_KURIR">Sudah hubungi CS kurir</button>
      <button class="so-btn so-kecil" data-massal="KLAIM">Klaim diajukan</button><button class="so-btn so-kecil" data-massal="ABAIKAN">Abaikan…</button><button class="so-tautan-btn" data-massal="0">Batal pilih</button></div>
    <div class="so-kartu" style="padding:0">${!rows.length ? `<div class="so-kosong">Tidak ada pesanan di bagian ini.</div>` : `<div class="so-gulir"><table class="so-tabel rt-tabel"><thead><tr>
      <th><input type="checkbox" id="rt-semua" ${rows.length && rows.every((o) => S.pilih.has(o.nomor)) ? "checked" : ""}></th><th>Keadaan</th><th>Pesanan</th><th>Resi / kurir</th><th>Kejadian</th><th>Isi</th><th>Tindakan terakhir</th><th></th></tr></thead><tbody>
      ${rows.map((o) => { const T = TAHAP[o.tahap]; return `<tr class="so-klik" data-rinci="${esc(o.nomor)}">
        <td data-stop><input type="checkbox" data-pilih="${esc(o.nomor)}" ${S.pilih.has(o.nomor) ? "checked" : ""}></td>
        <td><span class="so-chip ${T.tone}">${T.label}</span><div class="so-redup">${o.tahap === "TIBA" || o.tahap === "TIBA_LAMA" ? `tiba ${wib(o.tiba.pada)}` : o.tahap === "SELESAI" ? esc(o.kasus.id) : o.umur != null ? `${o.umur} hari` : ""}</div></td>
        <td><span class="mono">${esc(o.nomor)}</span><div class="so-redup">${esc(o.toko || "")}</div></td>
        <td><span class="mono">${esc(o.resi || "–")}</span><div class="so-redup">${esc(o.kurir || "")}</div></td>
        <td>${esc(o.jenis)}<div class="so-redup">${o.batal ? `batal ${tgl(o.batal)}` : o.dikirim ? `dikirim ${tgl(o.dikirim)}` : ""}</div></td>
        <td class="rt-isi-sel">${esc(isiTeks(o.isi, 2))}<div class="so-redup">${angka(pcs(o.isi))} pcs</div></td>
        <td>${o.terakhir ? `${esc(AKSI[o.terakhir.aksi] || o.terakhir.aksi)}<div class="so-redup">${tgl(o.terakhir.pada)} · ${esc(o.terakhir.nama || "")}</div>` : `<span class="so-redup">–</span>`}</td>
        <td class="k"><button class="so-btn so-kecil">Rincian</button></td></tr>`; }).join("")}
      </tbody></table></div>`}</div>`;
  // ikat
  $app.querySelectorAll("[data-saring]").forEach((b) => b.addEventListener("click", () => { S.saring = b.dataset.saring; halamanPantau(false); }));
  $app.querySelectorAll("[data-saring-tahap]").forEach((b) => b.addEventListener("click", () => {
    const k = b.dataset.saringTahap; if (k === "TD") { $app.querySelector("[data-hub]")?.scrollIntoView({ block: "center" }); return; }
    S.saring = k === "JALAN" ? "jalan" : k === "HILANG" ? "hilang" : "perlu"; S.cari = ""; halamanPantau(false);
  }));
  const ci = $app.querySelector("#rt-cari");
  ci.addEventListener("input", () => { S.cari = ci.value; clearTimeout(S.tc); S.tc = setTimeout(() => { halamanPantau(false); const c2 = $app.querySelector("#rt-cari"); c2.focus(); c2.setSelectionRange(c2.value.length, c2.value.length); }, 250); });
  $app.querySelectorAll("[data-pilih]").forEach((c) => c.addEventListener("change", () => { c.checked ? S.pilih.add(c.dataset.pilih) : S.pilih.delete(c.dataset.pilih); halamanPantau(false); }));
  $app.querySelector("#rt-semua")?.addEventListener("change", (e) => { rows.forEach((o) => (e.target.checked ? S.pilih.add(o.nomor) : S.pilih.delete(o.nomor))); halamanPantau(false); });
  $app.querySelectorAll("[data-stop]").forEach((td2) => td2.addEventListener("click", (e) => e.stopPropagation()));
  $app.querySelectorAll("[data-rinci]").forEach((tr) => tr.addEventListener("click", () => rincian(semua.find((o) => o.nomor === tr.dataset.rinci))));
  $app.querySelectorAll("[data-massal]").forEach((b) => b.addEventListener("click", async () => {
    const a = b.dataset.massal; if (a === "0") { S.pilih.clear(); return halamanPantau(false); }
    const r = await dialog({ judul: `${AKSI[a]} · ${S.pilih.size} pesanan`, isi: `<p>Dicatat untuk ${S.pilih.size} pesanan yang dipilih.</p>`, kolom: a === "ABAIKAN" ? "Alasan diabaikan (wajib), mis. sudah dicek manual / barang memang tidak kembali" : "Keterangan (opsional), mis. nomor tiket CS", wajib: a === "ABAIKAN" });
    if (!r) return;
    const n = await aman(() => rpc("retur_tindak_catat", { p_nomor: [...S.pilih], p_aksi: a, p_catatan: r.ket }));
    if (n !== undefined) { toast(`${n} pesanan dicatat`); S.pilih.clear(); halamanPantau(); }
  }));
  $app.querySelectorAll("[data-hub]").forEach((b) => b.addEventListener("click", async () => {
    const r = await dialog({ judul: "Hubungkan scan ke pesanan", isi: `<p>Ketik nomor pesanan atau resi pengiriman awal paket ini.</p>`, kolom: "Nomor pesanan / resi", wajib: true, tombol: "Hubungkan" });
    if (!r) return;
    const h = await aman(() => rpc("retur_hubungkan", { p_id: b.dataset.hub, p_kode: r.ket }));
    if (h) { toast(`Terhubung ke ${h.nomor}`); halamanPantau(); }
  }));
  $app.querySelectorAll("[data-batal-tiba]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); batalTiba(b.dataset.batalTiba); }));
}
async function batalTiba(id) {
  const r = await dialog({ judul: "Batalkan scan tiba?", isi: `<p>Pakai ini kalau salah scan. Catatannya tidak dihapus, hanya ditandai batal.</p>`, kolom: "Alasan (wajib)", wajib: true, tombol: "Batalkan scan", bahaya: true });
  if (!r) return false;
  if ((await aman(() => rpc("retur_batal_tiba", { p_id: id, p_alasan: r.ket }), "Scan dibatalkan")) !== undefined) { halamanPantau(); return true; }
  return false;
}
async function rincian(o) {
  if (!o) return;
  const T = TAHAP[o.tahap];
  const baris = (k, v) => (v ? `<div class="rt-rb"><span>${k}</span><div>${v}</div></div>` : "");
  const saran = { LEWAT: "Paket belum sampai lebih dari 14 hari. Hubungi CS marketplace dan kurir, lalu ajukan klaim sebelum lewat batas (klaim hilang ±7 hari setelah status terkirim).",
    BELUM: "Paket belum sampai 8–14 hari. Cek resi, lalu hubungi CS kurir atau marketplace dengan pesan di bawah.",
    TIBA_LAMA: "Paket sudah tiba lebih dari 1 hari tapi belum dibuka & dicek. Retur pembeli hanya punya 2 hari untuk banding.",
    TIBA: "Paket sudah tiba. Serahkan ke bagian retur untuk dibuka sambil direkam, lalu Input retur di Raksa.",
    JALAN: "Masih wajar dalam perjalanan kembali.", HILANG: "Paket hilang: barang tidak akan kembali. Pastikan ganti rugi sudah masuk Saldo Penjual.",
    SELESAI: "Sudah dibuka & dicek di Raksa.", ABAIKAN: "Ditandai tidak perlu dipantau." }[o.tahap];
  const isi = `<p><span class="so-chip ${T.tone}">${T.label}</span> ${esc(saran)}</p>
    <div class="rt-rinci">
      ${baris("Pesanan", `<span class="mono">${esc(o.nomor)}</span> · ${esc(o.toko || "")}`)}
      ${baris("Resi", `<span class="mono">${esc(o.resi || "–")}</span>${o.kurir ? ` · ${esc(o.kurir)}` : ""} <button class="so-tautan-btn" data-salin="${esc(o.resi || "")}">salin</button>`)}
      ${baris("Kejadian", `${esc(o.jenis)}${o.alasan ? ` · ${esc(o.alasan)}` : ""}${o.pembatal ? ` · oleh ${esc(o.pembatal)}` : ""}`)}
      ${baris("Status marketplace", esc(o.statusMP || o.status))}
      ${baris("Dikirim", tgl(o.dikirim))}${baris("Batal", o.batal ? `${tgl(o.batal)} (${o.umur} hari lalu)` : "")}
      ${baris("Tiba di gudang", o.tiba ? `${wib(o.tiba.pada)} · ${esc(o.tiba.nama || "")}${o.tiba.catatan ? ` · ${esc(o.tiba.catatan)}` : ""}` : "<b class='bad'>Belum discan tiba</b>")}
      ${baris("Dibuka & dicek", o.kasus ? `${esc(o.kasus.id)} · ${esc(o.kasus.kondisi || "")}` : "Belum")}
      ${baris("Isi seharusnya", `${esc(isiTeks(o.isi))} <span class="so-redup">(${angka(pcs(o.isi))} pcs)</span>`)}
    </div>
    ${o.tahap !== "SELESAI" ? `<h4>Pesan untuk CS</h4>
      <div class="rt-pesan"><div><b>CS ${esc(o.marketplace || "marketplace")}</b><pre>${esc(pesanCs(o, "mp"))}</pre><button class="so-btn so-kecil" data-salin-pesan="mp">Salin pesan</button></div>
      <div><b>CS ${esc(o.kurir || "kurir")}</b><pre>${esc(pesanCs(o, "kurir"))}</pre><button class="so-btn so-kecil" data-salin-pesan="kurir">Salin pesan</button></div></div>` : ""}
    <h4>Catat tindakan</h4>
    <div class="so-baris">${["CS_MARKETPLACE", "CS_KURIR", "KLAIM", "HILANG", "ABAIKAN", "BUKA_LAGI", "CATATAN"].filter((a) => a !== "BUKA_LAGI" || ["ABAIKAN", "HILANG"].includes(o.tahap)).map((a) => `<button class="so-btn so-kecil" data-tindak="${a}">${AKSI[a]}</button>`).join("")}
      ${o.tiba ? `<button class="so-btn so-kecil so-bahaya-garis" data-batal="${o.tiba.id}">Batalkan scan tiba</button>` : ""}</div>
    ${(o.tindak || []).length ? `<h4>Riwayat</h4><ul class="so-riwayat">${o.tindak.map((t) => `<li>${wib(t.pada)} · <b>${esc(AKSI[t.aksi] || t.aksi)}</b> · ${esc(t.nama || "")}${t.catatan ? ` — ${esc(t.catatan)}` : ""}</li>`).join("")}</ul>` : ""}`;
  const p = dialog({ judul: `Retur ${o.nomor}`, isi, tombol: null, lebar: true });
  const d = dialog.aktif;
  d.querySelectorAll("[data-salin]").forEach((b) => b.addEventListener("click", () => salin(b.dataset.salin)));
  d.querySelectorAll("[data-salin-pesan]").forEach((b) => b.addEventListener("click", () => salin(pesanCs(o, b.dataset.salinPesan))));
  d.querySelectorAll("[data-batal]").forEach((b) => b.addEventListener("click", async () => { d.remove(); await batalTiba(b.dataset.batal); }));
  d.querySelectorAll("[data-tindak]").forEach((b) => b.addEventListener("click", async () => {
    const a = b.dataset.tindak; d.remove();
    const wajib = ["ABAIKAN", "HILANG", "CATATAN"].includes(a);
    const r = await dialog({ judul: `${AKSI[a]} · ${o.nomor}`, kolom: wajib ? "Keterangan (wajib)" : "Keterangan (opsional), mis. nomor tiket / jawaban CS", wajib });
    if (!r) return rincian(o);
    if ((await aman(() => rpc("retur_tindak_catat", { p_nomor: [o.nomor], p_aksi: a, p_catatan: r.ket }), "Tindakan dicatat")) !== undefined) {
      await halamanPantau(); rincian(S.data.pesanan.find((x) => x.nomor === o.nomor));
    }
  }));
  await p;
}

mulai().catch((e) => { $app.innerHTML = `<div class="so-kosong">Gagal memuat: ${esc(e.message || e)}</div>`; });

// Tugas — Business Manager (/raksa/tugas/). Data lewat RPC tugas_*; file lewat Edge Function tugas-drive (langsung ke Google Drive).
import { sb, SB_URL } from "./kue.js";
import { buatXlsx, unduh } from "./xlsx.js";

const DI_BM = location.hostname === "business-manager-tanscode.vercel.app" || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const VAPID = "BFnKZYmf5yuIwpzY0UM-ao74-wvgilGnF5uALHUYk_3L2Du4TrFtasH2TEMQhZB6GubQgiS8IvYbBgNcbBkenDg";
const $app = document.getElementById("app");
const S = { saya: null, opsi: null, data: null, geser: 0, orang: null, tk: null, kunci: {}, unggah: [], batal: 0 };

// ------------------------------------------------------------------ bantuan
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const p2 = (n) => String(n).padStart(2, "0");
const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"], BLN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const W = (x) => { const d = new Date(new Date(x).getTime() + 252e5); return { d, k: d.toISOString().slice(0, 10), h: HARI[d.getUTCDay()], t: `${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`, j: `${p2(d.getUTCHours())}.${p2(d.getUTCMinutes())}` }; };
const wib = (x) => { const w = W(x); return `${w.t}, ${w.j}`; };
const kini = () => Date.now(), hariIni = () => W(kini()).k;
const plus = (k, n) => new Date(Date.parse(k + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const selisih = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5);
const kTgl = (k) => { const d = new Date(k + "T00:00:00Z"); return `${HARI[d.getUTCDay()]} ${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`; };
const PASAR = { shopee: "Shopee", tiktok: "TikTok", lazada: "Lazada", tokopedia: "Tokopedia" };
const toko = (t) => { if (!t) return ""; const i = t.indexOf("|"); return i < 0 ? t : `${PASAR[t.slice(0, i)] || t.slice(0, i)} ${t.slice(i + 1)}`; };
const JENIS = {
  FOTO_PRODUK: ["Foto produk", "M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 1 0 0 7a3.5 3.5 0 0 0 0-7z", "Latar putih, 3 sudut per produk."],
  UPLOAD_FOTO: ["Upload foto", "M4 14v5h16v-5M12 15V4M7.5 8.5L12 4l4.5 4.5", "Pasang foto terbaru sebagai foto utama."],
  UPLOAD_PRODUK: ["Upload produk", "M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9", "Judul dan harga ikuti Katalog."],
  KONTEN: ["Bikin konten", "M4 5h16v14H4zM10 9l5 3-5 3z", "Durasi 15 sampai 30 detik, produk tampil di 3 detik pertama."],
  LAINNYA: ["Lainnya", "M5 6h14M5 12h14M5 18h8", ""],
};
const IK = { TELAT: "M12 9v4M12 16.8v.2M12 3.5L2.8 19.5h18.4z", DEKAT: "M12 7v5l3 2M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z", PERIKSA: "M4 12s3-6 8-6 8 6 8 6-3 6-8 6-8-6-8-6zM12 10a2 2 0 1 0 0 4a2 2 0 0 0 0-4z", REVISI: "M4 12a8 8 0 1 1 2.3 5.6M4 18v-5h5", OK: "M5 12.5l4.5 4.5L19 7.5" };
const ik = (d, s = 18) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const STATUS = { BARU: "Belum dikerjakan", JALAN: "Dikerjakan", PERIKSA: "Menunggu diperiksa", REVISI: "Perlu revisi", SELESAI: "Selesai", BATAL: "Dibatalkan" };
const WARNA = ["#f5b5c4", "#a9cdf7", "#aee0bd", "#f7d08a", "#cdbcf5", "#9fdfe0", "#f3bf9f", "#d4dc93", "#e3b5e8", "#b8c4d6"];
const warna = (id) => { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return WARNA[h % WARNA.length]; };
const ini = (n) => { const p = String(n || "?").trim().split(/\s+/); return ((p[0][0] || "") + (p[1] ? p[1][0] : p[0][1] || "")).toUpperCase(); };
const av = (id, n, k) => `<span class="av ${k || ""}" style="background:${warna(id)}" aria-hidden="true">${esc(ini(n))}</span>`;
const uk = (b) => (b == null ? "" : b < 1e6 ? Math.max(1, Math.round(b / 1e3)) + " KB" : (b / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + " MB");
const gambarkah = (f) => /^image\//.test(f.mime || "");
const tipe = (f) => (f.bentuk === "TAUTAN" ? "Tautan" : (/\.([a-z0-9]{1,5})$/i.exec(f.nama) || [, "File"])[1].toUpperCase());

function toast(p, g) { document.querySelectorAll(".toast").forEach((x) => x.remove()); const t = document.createElement("div"); t.className = "toast" + (g ? " g" : ""); t.setAttribute("role", g ? "alert" : "status"); t.textContent = p; document.body.appendChild(t); setTimeout(() => t.remove(), g ? 7000 : 3500); }
async function rpc(n, a) { const { data, error } = await sb.rpc(n, a); if (error) throw new Error(/fetch|network/i.test(error.message || "") ? "Koneksi terputus. Coba lagi." : error.message || String(error)); return data; }
async function aman(fn, ok) { try { const r = await fn(); if (ok) toast(ok); return r === undefined ? true : r; } catch (e) { toast(e.message || String(e), true); return undefined; } }
async function drive(aksi, isi = {}) {
  const { data: { session } } = await sb.auth.getSession();
  let r; try { r = await fetch(`${SB_URL}/functions/v1/tugas-drive`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token || ""}` }, body: JSON.stringify({ aksi, ...isi }) }); } catch { throw new Error("Koneksi terputus. Coba lagi."); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.pesan || "Google Drive sedang bermasalah."); return j;
}
async function siapkanTautan(ids) {
  const perlu = [...new Set(ids)].filter((i) => !(S.kunci[i]?.e > kini() / 1000 + 300)); if (!perlu.length) return;
  for (let k = 0; k < perlu.length; k += 500) try { const r = await drive("tautan", { ids: perlu.slice(k, k + 500) }); for (const [i, t] of Object.entries(r.t || {})) S.kunci[i] = { t, e: r.e, d: r.d?.[i] }; } catch { /* gambar tidak tampil, halaman tetap jalan */ }
}
const alamat = (id, k) => { const x = S.kunci[id]; if (x?.d && k === "asli") return `https://drive.google.com/file/d/${encodeURIComponent(x.d)}/view`; return x ? `${SB_URL}/functions/v1/tugas-drive/buka?f=${id}&e=${x.e}&t=${x.t}&k=${k}` : ""; };
const img = (f, k = "mini") => { const u = alamat(f.id || f, k); return u ? `<img src="${esc(u)}" alt="" loading="lazy" onerror="this.remove()">` : ""; };

function dialog({ judul, isi = "", ok = "Lanjut", kls = "u", baca }) {
  return new Promise((res) => {
    const d = document.createElement("div"), asal = document.activeElement; d.className = "dlg";
    d.innerHTML = `<div role="dialog" aria-modal="true" aria-label="${esc(judul)}"><h2>${esc(judul)}</h2>${isi}<div class="br"><button class="btn t" data-x="0">Batal</button><button class="btn ${kls}" data-x="1">${esc(ok)}</button></div></div>`;
    const tutup = (v) => { d.remove(); asal?.focus?.(); res(v); };
    d.addEventListener("click", (e) => { const b = e.target.closest("[data-x]"); if (e.target === d || b?.dataset.x === "0") tutup(null); else if (b) tutup(baca ? baca(d) : true); });
    d.addEventListener("keydown", (e) => { if (e.key === "Escape") tutup(null); });
    document.body.appendChild(d); (d.querySelector("input,textarea") || d.querySelector('[data-x="1"]')).focus();
  });
}

// ------------------------------------------------------------------ tingkat urgensi: satu aturan untuk semua layar
function tingkat(t) {
  if (t.status === "SELESAI" || t.status === "BATAL") return null;
  if (t.status === "PERIKSA") return sayaNilai(t) ? "PERIKSA" : null;
  const d = Date.parse(t.deadline); if (d < kini()) return "TELAT";
  if (sebagian(t)) return "PERIKSA";
  if (selisih(hariIni(), W(d).k) <= 1) return "DEKAT";
  return null;
}
// warna latar menurut keadaan: hijau selesai, merah belum dikerjakan/prioritas/telat, oranye dekat deadline/revisi, biru diperiksa, kuning dikerjakan
function rona(t) {
  if (t.status === "SELESAI") return "R-hj"; if (t.status === "BATAL") return "";
  const k = tingkat(t); if (k) return { TELAT: "R-mr", DEKAT: "R-or", PERIKSA: "R-br" }[k];
  return t.status === "PERIKSA" ? "R-br" : t.status === "REVISI" ? "R-or" : t.status === "BARU" || t.prioritas === "TINGGI" ? "R-mr" : "R-kn";
}
const sayaNilai = (t) => t.penerima !== S.saya.uid && S.saya.periksa && (t.para || []).includes(S.saya.uid);
// ada kiriman bertahap yang menunggu saya nilai (tugasnya sendiri masih berjalan)
const sebagian = (t) => !!t.menunggu && ["BARU", "JALAN", "REVISI"].includes(t.status) && sayaNilai(t);
const perluCek = (t) => sebagian(t) || tingkat(t) === "PERIKSA";
const kelompok = (T, k) => T.filter((t) => (k === "PERIKSA" ? perluCek(t) : tingkat(t) === k));
const satuan = (t) => (t.per_sku ? "SKU" : "file");
const lamaTelat = (t) => { const m = (kini() - Date.parse(t.deadline)) / 6e4; return m < 60 ? "kurang dari 1 jam" : m < 1440 ? `${Math.floor(m / 60)} jam` : `${Math.floor(m / 1440)} hari`; };
const kapan = (x) => { const w = W(x), n = selisih(hariIni(), w.k); return (n === 0 ? "Hari ini" : n === 1 ? "Besok" : n === -1 ? "Kemarin" : n > 1 && n < 7 ? w.h : w.t) + " " + w.j; };
const kecil = (x) => x.replace(/^(Hari ini|Besok|Kemarin)/, (c) => c.toLowerCase());
function pitaTeks(t) { const k = tingkat(t); return k === "TELAT" ? `Terlambat ${lamaTelat(t)}` : k === "DEKAT" ? `Deadline ${kecil(kapan(t.deadline))}` : k === "PERIKSA" ? (sebagian(t) ? `Periksa ${t.menunggu} ${satuan(t)}` : "Harus Anda periksa") : ""; }
const URUT = { TELAT: 0, REVISI: 1, DEKAT: 2, PERIKSA: 3 };
const urutkan = (a) => [...a].sort((x, y) => (URUT[tingkat(x)] ?? 9) - (URUT[tingkat(y)] ?? 9) || Date.parse(x.deadline) - Date.parse(y.deadline));

// ------------------------------------------------------------------ rangka & rute
const rute = () => { const [h, i] = location.hash.replace(/^#\/?/, "").split("/"); return { h: h || (S.saya?.atur || S.saya?.periksa ? "papan" : "saya"), i }; };
const ke = (h) => { if (location.hash === "#" + h) tampil(); else location.hash = h; };
function rangka(isi, kls = "") {
  const s = S.saya, r = rute(), T = S.data?.tugas || [], milik = T.filter((t) => t.penerima === s.uid && !["SELESAI", "PERIKSA"].includes(t.status)), telat = milik.filter((t) => tingkat(t) === "TELAT").length, cek = T.filter(perluCek).length;
  const m = (h, n, l = "") => `<a class="menu" href="#${h}" ${r.h === h ? 'aria-current="page"' : ""}>${n}${l}</a>`, lc = (n, k = "") => (n ? `<span class="lencana ${k}">${n}</span>` : "");
  const tim = s.atur ? [...new Map(T.map((t) => [t.penerima, t.penerima_nama]))].sort((a, b) => a[1].localeCompare(b[1])) : [];
  const h = `<div class="rangka"><nav class="tg-sisi" aria-label="Menu Tugas">${s.atur || s.periksa ? m("papan", "Dashboard") + m("cek", "Perlu diperiksa", lc(cek, "biru")) : ""}${m("saya", "Tugas saya", lc(telat))}${m("notif", "Notifikasi", lc(S.data?.belum_dibaca))}${s.atur ? m("rutin", "Tugas rutin") + m("rekap", "Rekap karyawan") : ""}${s.setelan ? m("setelan", "Pengaturan", s.drive !== "aktif" ? lc("!") : "") : ""}
  ${tim.length && r.h === "papan" ? `<div class="tim"><h2>Tim</h2>${tim.map(([id, n]) => { const a = T.filter((t) => t.penerima === id && t.status !== "SELESAI"), l = a.filter((t) => tingkat(t) === "TELAT").length; return `<button class="org" data-a="orang" data-v="${id}" aria-pressed="${S.orang === id}">${av(id, n)}<span><b>${esc(n)}</b><small>${a.length} tugas</small></span>${l ? `<span class="telatcap">${l} telat</span>` : ""}</button>`; }).join("")}</div>` : ""}</nav><main class="tg-isi ${kls}">${isi}</main></div>`;
  gambar(h);
}
function gambar(h) {
  const a = document.activeElement, f = a && a !== document.body && (a.id ? "#" + CSS.escape(a.id) : a.dataset?.a ? `[data-a="${a.dataset.a}"]${a.dataset.v != null ? `[data-v="${CSS.escape(a.dataset.v)}"]` : ""}` : null), sel = a && "selectionStart" in a ? [a.selectionStart, a.selectionEnd] : null, sx = document.querySelector(".tg-sisi")?.scrollLeft;
  $app.innerHTML = h; if (sx) document.querySelector(".tg-sisi").scrollLeft = sx;
  if (f) { const b = $app.querySelector(f); if (b) { b.focus({ preventScroll: true }); try { if (sel) b.setSelectionRange(...sel); } catch { /* bukan kotak teks */ } } }
}
const muat = () => gambar(`<div class="rangka"><div class="tg-isi"><div class="muat"></div><div class="muat"></div><div class="muat"></div></div></div>`);
const pesanDrive = () => (S.saya.drive === "aktif" ? "" : `<div class="pesan ${S.saya.drive === "putus" ? "g" : ""}">${S.saya.drive === "putus" ? "Sambungan Google Drive terputus, jadi unggah file berhenti dulu." : "Google Drive belum dihubungkan, jadi file belum bisa diunggah. Untuk sementara pakai tautan."} ${S.saya.setelan ? '<a href="#setelan">Buka Pengaturan</a>' : "Minta Pemilik menghubungkannya."}</div>`);

let giliran = 0, rahasiaRute = "";
async function tampil(diam) {
  const g = ++giliran, r = rute(); if (!diam && rahasiaRute !== location.hash) { rahasiaRute = location.hash; window.scrollTo(0, 0); if (!S.data) muat(); }
  try {
    if (!S.data || diam || ["papan", "saya", "cek", "notif"].includes(r.h)) { const d = await rpc("tugas_daftar"); if (g !== giliran) return; S.data = d; }
    const f = { papan: hPapan, cek: hCek, saya: hSaya, t: hDetail, periksa: hPeriksa, buat: hBuat, ubah: hUbah, notif: hNotif, rutin: hRutin, rekap: hRekap, setelan: hSetelan }[r.h] || hPapan;
    await f(r.i, () => g !== giliran);
  } catch (e) { if (g === giliran) rangka(`<div class="tengah"><h1>Belum bisa ditampilkan</h1><p>${esc(e.message)}</p><button class="btn u" data-a="ulang">Coba lagi</button></div>`); }
}

// ------------------------------------------------------------------ papan
const barProg = (t) => (t.target ? `<span class="bar"><span><i style="width:${Math.round(t.progres / t.target * 100)}%"></i></span><span>${t.progres}/${t.target}${t.per_sku ? " SKU" : ""}</span></span>` : "");
// lingkaran persen; tugas berjalan tanpa target tidak bisa dihitung persennya
const persen = (t) => (t.status === "SELESAI" ? 100 : t.target ? Math.min(100, Math.floor(t.progres / t.target * 100)) : null);
const cincin = (t, s = 50) => { const p = persen(t); return p == null || t.status === "BARU" ? "" : `<span class="cin" style="width:${s}px;height:${s}px" role="img" aria-label="${p} persen selesai"><svg viewBox="0 0 44 44" width="${s}" height="${s}" fill="none" stroke-width="5" aria-hidden="true"><circle cx="22" cy="22" r="19"/><circle class="x" cx="22" cy="22" r="19" pathLength="100" stroke-dasharray="${p} 100" transform="rotate(-90 22 22)" ${p ? "" : 'style="stroke:none"'}/></svg><b>${p}%</b></span>`; };
function kartu(t, { orang = true, foto = false } = {}) {
  if (t.status === "SELESAI") return ringkas(t, orang);
  const k = tingkat(t), g = foto ? t.gambar || [] : [], tujuan = perluCek(t) ? "periksa/" : "t/";
  return `<button class="krt L-${k || "0"} ${rona(t)}" data-a="ke" data-v="${tujuan + t.id}">${k ? `<span class="pita ${k}">${ik(IK[k])}${pitaTeks(t)}</span>` : ""}${g.some((i) => S.kunci[i]) ? `<span class="film">${g.map((i) => img(i)).join("")}</span>` : ""}${t.status === "REVISI" ? '<span class="tag">Perlu revisi</span> ' : ""}${t.menunggu && k !== "PERIKSA" ? `<span class="tag">${t.menunggu} ${satuan(t)} ${sayaNilai(t) ? "siap diperiksa" : "sedang diperiksa"}</span> ` : ""}${t.prioritas === "TINGGI" ? '<span class="tag tg">Prioritas tinggi</span>' : ""}<span class="jb"><span><span class="jd">${esc(t.judul)}</span><span class="tk">${esc(toko(t.toko) || JENIS[t.jenis][0])}</span></span>${cincin(t)}</span>${k === "DEKAT" ? "" : `<span class="dl ${k === "TELAT" ? "TELAT" : ""}">${ik(IK.DEKAT, 15)}Deadline ${esc(kecil(kapan(t.deadline)))}</span>`}${barProg(t)}<span class="kk">${orang ? av(t.penerima, t.penerima_nama, "k") + `<span>${esc(t.penerima_nama)}</span>` : `<span>${esc(STATUS[t.status])}</span>`}</span></button>`;
}
// yang selesai cukup satu baris, tanpa foto
const ringkas = (t, orang) => `<button class="krt rk R-hj SELESAI" data-a="ke" data-v="t/${t.id}">${cincin(t, 42)}<span><span class="jd">${esc(t.judul)}</span><span class="tk">${[orang && esc(t.penerima_nama), t.target && `${t.progres}/${t.target}${t.per_sku ? " SKU" : ""}`, "selesai " + esc(kecil(kapan(t.selesai)))].filter(Boolean).join(", ")}</span>${Date.parse(t.pertama_dikirim) <= Date.parse(t.deadline) ? "" : '<span class="tag" style="margin:5px 0 0">Terlambat dikirim</span>'}</span></button>`;
const baruSelesai = (a) => a.filter((t) => t.status === "SELESAI").sort((x, y) => Date.parse(y.selesai) - Date.parse(x.selesai));
const tumpuk = (a, orang) => a.slice(0, S.beres ? 60 : 5).map((t) => ringkas(t, orang)).join("") + (a.length > 5 ? `<button class="btn t p" data-a="beres">${S.beres ? "Ringkas lagi" : `Tampilkan ${Math.min(a.length, 60) - 5} lainnya`}</button>` : "");
async function hPapan() {
  const semua = S.data.tugas, T = semua.filter((t) => !S.orang || t.penerima === S.orang), kel = (k) => urutkan(kelompok(T, k));
  const kot = (k, n, kos) => { const d = kel(k), a = d.length; return `<button class="ak ${a ? k : ""}" data-a="tk" data-v="${k}" aria-pressed="${S.tk === k}" ${a ? "" : "disabled"}><span class="n">${a}</span><span><h2>${ik(a ? IK[k] : IK.OK)}${n}</h2><p>${a ? d.slice(0, 2).map((t) => `${esc(t.penerima_nama)}: ${esc(t.judul)}`).join("<br>") + (a > 2 ? `<br>dan ${a - 2} lainnya` : "") : kos}</p></span></button>`; };
  const wd = new Date(hariIni() + "T00:00:00Z").getUTCDay(), sen = plus(hariIni(), -((wd + 6) % 7) + S.geser * 7), hr = [...Array(7)].map((_, i) => plus(sen, i));
  const L = S.tk ? kelompok(T, S.tk) : T, kol = [["Belum dikerjakan", ["BARU"], "R-mr"], ["Dikerjakan", ["JALAN", "REVISI"], "R-kn"], ["Menunggu diperiksa", ["PERIKSA"], "R-br"], ["Selesai", ["SELESAI"], "R-hj"]];
  rangka(`<div class="kep"><h1>Dashboard</h1>${S.saya.atur ? '<a class="btn u" href="#buat">Buat tugas</a>' : ""}</div>${S.saya.setelan || S.saya.atur ? pesanDrive() : ""}
  <section class="aksi3" aria-label="Butuh tindakan">${kot("TELAT", "Terlambat", "Tidak ada yang terlambat.")}${kot("DEKAT", "Deadline dekat", "Tidak ada deadline sampai besok.")}${kot("PERIKSA", "Harus Anda periksa", "Semua hasil sudah diperiksa.")}</section>
  <div class="kep" style="margin:22px 0 0"><h2 style="font-size:16px">${S.geser === 0 ? "Deadline minggu ini" : `Deadline ${kTgl(hr[0]).split(" ")[1]} sampai ${kTgl(hr[6]).split(" ")[1]}`}</h2><div class="navm">${S.geser ? '<button class="btn t s" style="width:auto;font-size:14px;padding:0 10px" data-a="geser" data-v="0">Minggu ini</button>' : ""}<button class="btn t" data-a="geser" data-v="-1" aria-label="Minggu sebelumnya">‹</button><button class="btn t" data-a="geser" data-v="1" aria-label="Minggu berikutnya">›</button></div></div>
  <section class="minggu" style="margin-top:10px" aria-label="Kalender deadline"><div>${hr.map((k) => { const d = new Date(k + "T00:00:00Z"); return `<div class="hr ${k === hariIni() ? "ini" : ""} ${T.some((t) => t.status !== "SELESAI" && W(t.deadline).k === k) ? "ada" : ""}"><span class="d">${d.getUTCDate()}</span><span class="h">${k === hariIni() ? "Hari ini" : HARI[d.getUTCDay()]}</span>${T.filter((t) => W(t.deadline).k === k).map((t) => { const x = tingkat(t); return `<button class="hc ${x || ""} ${rona(t)}" data-a="ke" data-v="${(x === "PERIKSA" ? "periksa/" : "t/") + t.id}" title="${esc(t.penerima_nama)}: ${esc(t.judul)}"><i style="background:${warna(t.penerima)}"></i><span ${t.status === "SELESAI" ? 'style="text-decoration:line-through;opacity:.7"' : ""}>${esc(t.judul.length > 34 ? t.judul.slice(0, 32) + "…" : t.judul)}</span></button>`; }).join("")}</div>`; }).join("")}</div></section>
  ${S.tk || S.orang ? `<div class="br" style="margin-top:20px"><span class="sub">Disaring: ${[S.orang && esc(semua.find((t) => t.penerima === S.orang)?.penerima_nama || ""), S.tk && { TELAT: "terlambat", DEKAT: "deadline dekat", PERIKSA: "harus Anda periksa" }[S.tk]].filter(Boolean).join(", ")}</span><button class="btn s" data-a="bersih">Tampilkan semua</button></div>` : ""}
  ${semua.length ? `<div class="papan">${kol.map(([n, st, w]) => { const beres = st[0] === "SELESAI", a = beres ? baruSelesai(L) : urutkan(L.filter((t) => st.includes(t.status))); return `<section class="kol"><h2 class="${w}">${n}<span>${a.length}</span></h2>${(beres ? tumpuk(a, true) : a.slice(0, 200).map((t) => kartu(t)).join("")) || '<p class="kosong">Tidak ada tugas di sini.</p>'}</section>`; }).join("")}</div>` : `<div class="tengah"><h2>Belum ada tugas</h2><p>${S.saya.atur ? "Buat tugas pertama, misalnya foto produk atau upload produk ke toko." : "Tugas yang harus Anda periksa akan muncul di sini."}</p>${S.saya.atur ? '<a class="btn u" href="#buat">Buat tugas</a>' : ""}</div>`}`);
}
async function hCek(_, usang) {
  const a = S.data.tugas.filter(perluCek).sort((x, y) => Date.parse(x.cek_sejak || x.dikirim) - Date.parse(y.cek_sejak || y.dikirim)); await siapkanTautan(a.flatMap((t) => t.gambar || [])); if (usang()) return;
  rangka(`<div class="kep"><h1>Perlu diperiksa</h1></div>${a.map((t) => kartu(t, { foto: true })).join("") || `<div class="tengah"><h2>Semua sudah diperiksa</h2><p>Hasil yang dikirim karyawan akan muncul di sini.</p></div>`}`, "sempit");
}

// ------------------------------------------------------------------ tugas saya
async function hSaya() {
  const T = urutkan(S.data.tugas.filter((t) => t.penerima === S.saya.uid)), aktif = T.filter((t) => ["BARU", "JALAN", "REVISI"].includes(t.status)), cek = T.filter((t) => t.status === "PERIKSA"), beres = baruSelesai(T);
  // semua yang perlu direvisi digabung dalam satu kotak di atas; tanpa revisi, yang paling mendesak
  const rev = aktif.filter((t) => t.status === "REVISI"), atas = rev.length ? rev : aktif.slice(0, 1), lain = aktif.filter((t) => !atas.includes(t)), u = atas[0], k = u && (rev.length ? "REVISI" : tingkat(u));
  const isiKartu = (t) => { const x = tingkat(t); return `<div class="da"><h2>${esc(t.judul)}</h2>${t.toko ? `<p class="tk">${esc(toko(t.toko))}</p>` : ""}<p class="dl ${["TELAT", "DEKAT"].includes(x) ? x : ""}">${ik(IK.DEKAT, 15)}${rev.length && x === "TELAT" ? `Terlambat ${lamaTelat(t)}, deadline` : "Deadline"} ${wib(t.deadline)}</p>${t.status === "REVISI" && t.catatan_revisi ? `<p style="margin-top:10px">Catatan: ${esc(t.catatan_revisi)}</p>` : ""}${t.target ? `<div class="besarn"><b>${t.progres}</b><span>dari ${t.target}${t.per_sku ? " SKU" : ""}</span></div>${barProg(t)}` : ""}<a class="btn u p" style="margin-top:16px" href="#t/${t.id}">${t.status === "BARU" ? "Mulai kerjakan" : "Lanjutkan"}</a></div>`; };
  rangka(`${ajakNotif()}${u ? `<section class="hero ${k || rona(u)}"><h1 style="font-size:15px;font-weight:500">Halo, ${esc(S.saya.nama.split(" ")[0])}</h1><p class="st" style="margin-top:6px">${k ? ik(IK[k], 28) : ""}<span>${rev.length ? (rev.length > 1 ? `${rev.length} tugas perlu revisi` : "Perlu revisi") : k ? pitaTeks(u) : "Kerjakan ini dulu"}</span></p>${atas.map(isiKartu).join("")}</section>` : `<div class="tengah"><h1>Tidak ada tugas</h1><p>${cek.length ? "Semua sudah dikirim dan tinggal menunggu diperiksa." : "Tugas baru akan muncul di sini."}</p></div>`}
  ${lain.length ? `<h2 style="font-size:16px;margin:22px 0 10px">Tugas berikutnya</h2>${lain.map((t) => kartu(t, { orang: false })).join("")}` : ""}${cek.length ? `<h2 style="font-size:16px;margin:22px 0 10px">Menunggu diperiksa</h2>${cek.map((t) => kartu(t, { orang: false })).join("")}` : ""}${beres.length ? `<h2 style="font-size:16px;margin:22px 0 10px">Selesai</h2>${tumpuk(beres, false)}` : ""}`, "sempit");
}

// ------------------------------------------------------------------ detail & mengerjakan
const berkas = (f, kanan = "", kls = "") => { const b = f.bentuk === "TAUTAN", mini = !b && gambarkah(f) ? img(f) : ""; return `<div class="brk ${kls}"><span class="g">${mini || esc(tipe(f).slice(0, 5))}</span><span class="nm">${b ? `<a href="${esc(f.tautan)}" target="_blank" rel="noopener noreferrer">${esc(f.nama)}</a>` : `<a href="${esc(alamat(f.id, "asli"))}" target="_blank" rel="noopener">${esc(f.nama)}</a><small>${uk(f.ukuran)}${f.nama_asli && f.nama_asli !== f.nama ? ", asalnya " + esc(f.nama_asli) : ""}</small>`}${kls ? "<small><b>Harus diulang</b></small>" : ""}</span>${kanan}</div>`; };
const pecahSku = (v) => String(v || "").split(/[\n\r\t;]+/).map((x) => x.trim()).filter(Boolean);
const kotakSku = (id, v, ph) => `<div class="br" style="flex-wrap:nowrap"><input class="in" id="${id}" autocomplete="off" autocapitalize="characters" placeholder="${ph}" value="${esc(v)}"><button type="button" class="btn" data-a="skuplus" data-v="${id}">Tambah</button></div><div id="h-${id}"></div>`;
// pilihan centang di hasil pencarian SKU; tetap diingat walau kata pencarian diganti
const Pil = new Set();
const sudahAda = (id) => new Set((id === "skf" ? F?.sku : D.t?.sku)?.map((k) => k.kode) || []);
function hasilSku(id, r, q) {
  const ada = sudahAda(id), bisa = r.filter((s) => !ada.has(s.kode)), persis = r.some((s) => s.kode.toUpperCase() === q.trim().toUpperCase());
  return `${r.length ? `<div class="hsl"><label class="cb sm"><input type="checkbox" data-c="semua" data-v="${id}" ${bisa.length && bisa.every((s) => Pil.has(s.kode)) ? "checked" : ""} ${bisa.length ? "" : "disabled"}><span><b>Pilih semua (${bisa.length})</b>${r.length >= 200 ? "<small>Hanya 200 pertama yang tampil. Perjelas pencariannya.</small>" : ""}</span></label>${r.map((s) => `<label class="cb"><input type="checkbox" data-c="satu" data-v="${id}" value="${esc(s.kode)}" ${ada.has(s.kode) ? "checked disabled" : Pil.has(s.kode) ? "checked" : ""}><span><b>${esc(s.kode)}</b><small>${ada.has(s.kode) ? "Sudah di daftar" : esc(s.nama || "")}</small></span></label>`).join("")}</div>` : ""}<div class="br" style="margin-top:8px"><button type="button" class="btn b" data-a="skucentang" data-v="${id}" ${Pil.size ? "" : "hidden"}>Tambah ${Pil.size} SKU</button>${persis || q.trim().length < 2 ? "" : `<button type="button" class="btn" data-a="skubebas" data-v="${id}">Pakai “${esc(q.trim().toUpperCase())}” di tugas ini saja</button>`}</div>`;
}
const segarCentang = (id) => { const k = document.getElementById("h-" + id); if (!k) return; const b = k.querySelector('[data-a="skucentang"]'); b.hidden = !Pil.size; b.textContent = `Tambah ${Pil.size} SKU`; const s = [...k.querySelectorAll('[data-c="satu"]:not(:disabled)')], m = k.querySelector('[data-c="semua"]'); if (m) { m.checked = s.length > 0 && s.every((x) => x.checked); m.indeterminate = !m.checked && s.some((x) => x.checked); } };
const kotakAntre = (kode) => S.unggah.filter((x) => x.tugas === D.t?.id && x.isi.sku === kode).map((x) => (x.galat ? `<button type="button" class="ft g" data-a="ulangi" data-v="${x.no}" title="${esc(x.galat)}">Gagal.<br>Coba lagi</button>` : `<span class="ft p"><i style="height:${x.p}%"></i><b>${x.p ? x.p + "%" : "Antre"}</b></span>`)).join("");
// satu baris SKU: kode, jumlah foto, lalu semua fotonya
function barisSku(k, i, t, kerja) {
  const f = t.berkas.filter((x) => x.peran === "HASIL" && x.bentuk === "FILE" && x.sku === k.kode), n = f.filter((x) => x.status === "AKTIF").length, ok = n >= t.foto_min, drv = S.saya.drive === "aktif", cek = f.some((x) => x.nilai === "KIRIM"), jadi = ok && f.every((x) => x.nilai === "SETUJU"), kunci = cek || jadi, bebas = (t.atur || !f.some((x) => x.nilai && x.status === "AKTIF")) && (kerja || t.atur) && !["SELESAI", "BATAL", "PERIKSA"].includes(t.status) && (!k.dari_atasan || t.atur);
  return `<div class="skr ${ok ? "ok" : ""} ${cek ? "ck" : ""}" data-sku="${esc(k.kode)}"><div class="skh"><span class="no">${ok ? ik(IK.OK, 16) : i + 1}</span><span class="nm"><b>${esc(k.kode)}</b>${k.baru ? ' <span class="tag" style="margin:0">Tulisan bebas</span>' : ""}${k.nama ? `<small>${esc(k.nama)}</small>` : ""}</span><span class="jm">${cek ? "Sedang diperiksa" : jadi ? "Disetujui" : ok ? `${n} foto` : t.foto_min > 1 ? `${n} dari ${t.foto_min} foto` : "Belum ada foto"}</span></div>
  <div class="skf">${f.map((x) => { const u = x.status === "ULANG"; return `<span class="ft ${u ? "u" : ""}"><a href="${esc(alamat(x.id, "asli"))}" target="_blank" rel="noopener" title="${esc(x.nama)}" aria-label="Buka ${esc(x.nama)}">${gambarkah(x) ? img(x) || "Foto" : esc(tipe(x))}</a>${u ? (kerja && drv ? `<label class="gt">Ganti<input type="file" class="sr" data-f="ganti" data-v="${x.id}" accept="image/*,video/*"></label>` : '<span class="gt">Ulang</span>') : kerja && !x.nilai ? `<button type="button" class="x" data-a="hapus" data-v="${x.id}" aria-label="Hapus ${esc(x.nama)}">×</button>` : ""}</span>`; }).join("")}<span class="aq" data-antre="${esc(k.kode)}">${kotakAntre(k.kode)}</span>${kerja && drv && !kunci ? `<label class="ft tb"><span>+</span>Foto<input type="file" class="sr" multiple accept="image/*,video/*" data-f="sku" data-v="${esc(k.kode)}"></label>` : ""}</div>
  ${bebas ? `<div class="ska"><button type="button" data-a="skuubah" data-v="${k.id}">Ganti kode</button>${f.length ? "" : `<button type="button" data-a="skuhapus" data-v="${k.id}">Hapus baris</button>`}</div>` : ""}</div>`;
}
const nilaiTeks = (f) => (f.nilai === "KIRIM" ? "Sedang diperiksa" : f.nilai === "SETUJU" ? "Disetujui" : "");
// yang sudah jadi tapi belum dikirim: SKU lengkap (atau file, untuk tugas jumlah biasa)
function siapKirim(t) {
  const h = t.berkas.filter((f) => f.peran === "HASIL"); if (!t.per_sku) return h.filter((f) => f.status === "AKTIF" && !f.nilai).length;
  return t.sku.filter((k) => { const f = h.filter((x) => x.sku === k.kode && x.bentuk === "FILE"); return f.filter((x) => x.status === "AKTIF").length >= t.foto_min && f.every((x) => x.status === "AKTIF") && f.some((x) => !x.nilai); }).length;
}
const lengkap = (t, n) => (t.per_sku ? t.sku.length > 0 && t.progres >= t.target : !t.target || n >= t.target) && !t.berkas.some((f) => f.status === "ULANG");
const daftarSku = (t, kerja) => `${t.sku.map((k, i) => barisSku(k, i, t, kerja)).join("") || `<p class="kosong">${kerja ? "Belum ada SKU. Tambahkan di bawah, lalu unggah fotonya." : "Belum ada SKU. Pelaksana bisa mengisinya sendiri."}</p>`}`;
const D = { t: null, sku: null, hasil: [], q: "", n: null, cat: null };
async function hDetail(id, usang) {
  const t = await rpc("tugas_detail", { p_id: id }); if (usang()) return;
  await siapkanTautan(t.berkas.filter((f) => f.bentuk === "FILE").map((f) => f.id)); if (usang()) return;
  if (D.t?.id !== t.id) { D.sku = null; D.q = ""; D.hasil = []; D.n = null; D.cat = null; D.qs = ""; Pil.clear(); } D.t = t; lukisDetail();
}
function lukisDetail() {
  const t = D.t, pd = t.berkas.filter((f) => f.peran === "PANDUAN"), hs = t.berkas.filter((f) => f.peran === "HASIL"), kerja = t.milik_saya && ["BARU", "JALAN", "REVISI"].includes(t.status), k = tingkat(t), tutup = ["SELESAI", "BATAL"].includes(t.status), ulS = hs.filter((f) => f.status === "ULANG"), ul = ulS.filter((f) => !t.per_sku || !f.sku), lain = t.per_sku ? hs.filter((f) => !f.sku) : hs;
  const pita = k ? `<div class="lb-u ${k}">${ik(IK[k], 22)}${pitaTeks(t)}<small>Deadline ${wib(t.deadline)}</small></div>` : `<div class="lb-u ${t.status === "REVISI" ? "REVISI" : rona(t)}">${ik(t.status === "SELESAI" ? IK.OK : t.status === "REVISI" ? IK.REVISI : IK.DEKAT, 22)}${esc(STATUS[t.status])}<small>${t.status === "SELESAI" ? `Disetujui ${esc(t.selesai_nama)}, ${wib(t.selesai)}` : `Deadline ${wib(t.deadline)}`}</small></div>`;
  const nilai = D.n ?? t.progres, cat = D.cat ?? t.catatan ?? "", drv = S.saya.drive === "aktif", an = S.unggah.filter((x) => x.tugas === t.id && !(t.per_sku && x.isi.sku));
  const antre = an.length ? `<div id="antre">${htmlAntre(an)}</div>` : '<div id="antre"></div>';
  const wajib = [t.bukti.includes("FILE") && !t.per_sku && "foto atau file", t.bukti.includes("TAUTAN") && "tautan", t.bukti.includes("CATATAN") && "catatan"].filter(Boolean);
  const produk = ["FOTO_PRODUK", "UPLOAD_FOTO", "UPLOAD_PRODUK"].includes(t.jenis);
  rangka(`<p style="margin-bottom:12px"><a href="#${S.saya.atur || S.saya.periksa ? "papan" : "saya"}">Kembali</a></p>${pita}
  ${t.status === "REVISI" && (t.catatan_revisi || ulS.length) ? `<div class="pn"><h2>Yang harus diperbaiki</h2>${t.catatan_revisi ? `<p class="ins">${esc(t.catatan_revisi)}</p>` : ""}${ulS.length ? `<p class="sub">${ulS.length} file harus diulang.</p>` : ""}</div>` : ""}
  <div class="tg-dua"><div><div class="pn"><h1 style="font-size:25px">${esc(t.judul)}</h1>${t.instruksi ? `<p class="ins" style="margin-top:10px">${esc(t.instruksi)}</p>` : ""}</div>
  ${pd.length || t.atur ? `<div class="pn"><h2>File panduan</h2>${pd.map((f) => berkas(f, t.atur && !tutup ? `<button class="btn t s" data-a="hapus" data-v="${f.id}">Hapus</button>` : "")).join("") || '<p class="sub">Belum ada file panduan.</p>'}${t.atur && !tutup && drv ? `<label class="btn s" style="margin-top:12px">Tambah file<input type="file" class="sr" multiple data-f="panduan"></label>` : ""}</div>` : ""}
  ${t.per_sku ? `<div class="pn"><div class="br" style="justify-content:space-between;margin-bottom:4px"><h2 style="margin:0">Foto per SKU</h2><b style="font-weight:600">${t.progres} dari ${t.target || 0} SKU lengkap</b></div>${barProg(t)}<p class="sub" style="margin:10px 0 4px">${t.foto_min > 1 ? `Minimal ${t.foto_min} foto per SKU. ` : "Satu SKU boleh lebih dari 1 foto. "}Nama file otomatis mengikuti SKU.</p>${kerja ? pesanDrive() : ""}${daftarSku(t, kerja)}${kerja || (t.atur && !tutup && t.status !== "PERIKSA") ? `<div style="margin-top:16px"><label class="lb" for="skd">Tambah SKU</label>${kotakSku("skd", D.qs || "", "Cari SKU, atau tulis nama produk baru")}<p class="sub" style="margin-top:6px">Produk belum punya SKU? Tulis bebas, misalnya MIX-1123, lalu klik Tambah. Hanya dipakai di tugas ini, tidak masuk ke Katalog.</p></div>` : ""}</div>` : ""}
  ${kerja ? `<div class="pn">${t.target && !t.per_sku ? `<h2>Sudah selesai berapa?</h2>${t.target <= 60 ? `<div class="kotak" aria-hidden="true">${[...Array(t.target)].map((_, i) => `<i class="${i < nilai ? "x" : ""}"></i>`).join("")}</div>` : ""}<div class="hit"><button data-a="n" data-v="-1" aria-label="Kurangi satu">−</button><span><input id="n" type="number" inputmode="numeric" min="0" max="${t.target}" value="${nilai}" aria-label="Jumlah selesai"> dari ${t.target}</span><button data-a="n" data-v="1" aria-label="Tambah satu">+</button></div><button class="btn t s" data-a="n" data-v="semua" style="margin:8px 0 18px">Semua sudah selesai</button>` : ""}
   ${ul.length ? `<h2>Ganti file ini</h2>${ul.map((f) => berkas(f, drv ? `<label class="btn s">Ganti<input type="file" class="sr" data-f="ganti" data-v="${f.id}" accept="${gambarkah(f) ? "image/*" : ""}"></label>` : "", "ul")).join("")}<div style="height:14px"></div>` : ""}
   <h2>${t.per_sku ? "Lampiran lain dan catatan" : "Hasil pekerjaan"}</h2>${wajib.length ? `<p class="sub" style="margin-bottom:10px">Wajib: ${wajib.join(", ")}.</p>` : ""}${t.per_sku ? "" : pesanDrive()}
   ${drv ? `${produk && !t.per_sku ? `<div style="margin-bottom:12px"><label class="lb" for="sku">SKU untuk foto berikutnya</label>${D.sku ? `<div class="br"><span class="pl" style="background:var(--sf2)"><b>${esc(D.sku)}</b></span><button class="btn t s" data-a="skux">Ganti SKU</button></div>` : `<input class="in" id="sku" autocomplete="off" placeholder="Cari kode atau nama SKU" value="${esc(D.q)}"><div id="hsku"></div><p class="sub" style="margin-top:6px">Nama file mengikuti SKU. Kosongkan kalau filenya screenshot atau bukan foto produk.</p>`}</div>` : ""}<label class="unggah">${t.per_sku ? "Tambah lampiran lain (boleh kosong)" : "Ambil atau pilih file"}<br><span class="sub" style="font-weight:400">Foto, video, PDF, Excel, atau Word. Bisa banyak sekaligus.</span><input type="file" class="sr" multiple data-f="hasil"></label>` : ""}${antre}
   ${lain.filter((f) => f.status === "AKTIF").map((f) => berkas(f, f.nilai ? `<span class="tag">${nilaiTeks(f)}</span>` : `<button class="btn t s" data-a="hapus" data-v="${f.id}">Hapus</button>`)).join("")}
   <div style="margin-top:16px"><label class="lb" for="url">Tautan hasil</label><input class="in" id="url" type="text" inputmode="url" enterkeyhint="done" autocomplete="off" autocapitalize="none" placeholder="Tempel di sini, langsung tersimpan"></div>
   <div style="margin-top:16px"><label class="lb" for="cat">Catatan atau kendala</label><textarea class="in" id="cat" rows="2">${esc(cat)}</textarea></div>
   ${lengkap(t, nilai) ? '<button class="btn u p" style="margin-top:18px" data-a="kirim">Kirim untuk diperiksa</button>' : siapKirim(t) ? `<button class="btn u p" style="margin-top:18px" data-a="kirimsebagian">Kirim ${siapKirim(t)} ${satuan(t)} yang sudah jadi</button><p class="sub" style="margin-top:8px;text-align:center">Diperiksa dulu, sisanya tetap bisa dikerjakan.</p>` : `<button class="btn u p" style="margin-top:18px" data-a="kirim">Kirim untuk diperiksa</button>`}<button class="btn t p" data-a="simpan">Simpan dulu, lanjut nanti</button></div>`
    : `<div class="pn"><h2>${t.per_sku ? "Lampiran lain dan catatan" : "Hasil pekerjaan"}</h2>${t.target && !t.per_sku ? barProg(t) + '<div style="height:12px"></div>' : ""}${t.catatan ? `<p class="ins" style="margin-bottom:10px">Catatan ${esc(t.penerima_nama)}: ${esc(t.catatan)}</p>` : ""}${lain.map((f) => berkas(f, "", f.status === "ULANG" ? "ul" : "")).join("") || `<p class="sub">${t.per_sku ? "Tidak ada lampiran lain." : "Belum ada hasil yang dikirim."}</p>`}${t.milik_saya && t.status === "PERIKSA" ? '<p class="sub" style="margin-top:12px">Hasil terkunci selama diperiksa. Anda dapat notifikasi begitu dinilai.</p>' : ""}</div>`}</div>
  <div><div class="pn">${t.bisa_nilai && (t.status === "PERIKSA" || t.menunggu) ? `<a class="btn b p" style="margin-bottom:16px" href="#periksa/${t.id}">${t.menunggu ? `Periksa ${t.menunggu} ${satuan(t)}` : "Periksa hasil"}</a>` : ""}<dl class="fakta"><dt>Status</dt><dd>${esc(STATUS[t.status])}</dd><dt>Pelaksana</dt><dd>${esc(t.penerima_nama)}</dd><dt>Pemeriksa</dt><dd>${esc(t.pemeriksa_nama || t.dibuat_nama)}${(t.pemeriksa_ids || []).length > 1 ? " (cukup salah satu)" : ""}</dd><dt>Deadline</dt><dd>${tutup ? `${W(t.deadline).h} ${wib(t.deadline)}` : `<span class="dl ${["TELAT", "DEKAT"].includes(k) ? k : ""}" style="margin:0">${W(t.deadline).h} ${wib(t.deadline)}</span>`}</dd><dt>Prioritas</dt><dd>${t.prioritas === "TINGGI" ? "Tinggi" : "Biasa"}</dd><dt>Jenis</dt><dd>${JENIS[t.jenis][0]}</dd>${t.toko ? `<dt>Toko</dt><dd>${esc(toko(t.toko))}</dd>` : ""}${t.per_sku ? `<dt>Target</dt><dd>${t.target ? t.target + " SKU, " : ""}minimal ${t.foto_min} foto per SKU</dd>` : t.target ? `<dt>Target</dt><dd>${t.target}</dd>` : ""}<dt>Dibuat</dt><dd>${esc(t.dibuat_nama)}, ${wib(t.dibuat)}</dd><dt>Nomor</dt><dd>T${t.nomor}</dd></dl>${t.folder ? `<p class="sub" style="margin-top:14px"><a href="https://drive.google.com/drive/folders/${esc(t.folder)}" target="_blank" rel="noopener">Buka foldernya di Google Drive</a></p>` : ""}${t.teman.length ? `<p class="sub" style="margin-top:14px">Tugas yang sama untuk: ${t.teman.map((x) => `<a href="#t/${x.id}">${esc(x.nama)}</a>`).join(", ")}</p>` : ""}${S.saya.atur && !tutup ? `<div class="br" style="margin-top:16px"><a class="btn s" href="#ubah/${t.id}">Ubah tugas</a><button class="btn t s" style="color:var(--merahT)" data-a="batalkan">Batalkan tugas</button></div>` : ""}</div></div></div>`);
}
const simpanProgres = async () => { const t = D.t; if ((D.n != null && D.n !== t.progres) || (D.cat != null && D.cat !== (t.catatan || ""))) await rpc("tugas_progres", { p_id: t.id, p_n: D.n ?? t.progres, p_catatan: D.cat ?? t.catatan ?? "" }); };

// ------------------------------------------------------------------ unggah langsung ke Google Drive
const htmlAntre = (a) => a.map((x) => `<div class="brk"><span class="g">${esc((/\.([a-z0-9]{1,5})$/i.exec(x.file.name) || [, "File"])[1].toUpperCase())}</span><span class="nm">${esc(x.nama || x.file.name)}<small>${x.galat ? `<b style="color:var(--merahT)">${esc(x.galat)}</b>` : x.p >= 100 ? "Memastikan file sampai…" : x.p ? `${x.p}% dari ${uk(x.file.size)}` : "Menunggu giliran"}</small>${x.galat ? "" : `<span class="prg" style="display:block"><i style="width:${x.p}%"></i></span>`}</span>${x.galat ? `<button class="btn s" data-a="ulangi" data-v="${x.no}">Coba lagi</button><button class="btn t s" data-a="lepas" data-v="${x.no}" aria-label="Buang dari daftar">×</button>` : ""}</div>`).join("");
let noU = 0, jalan = 0;
const segarAntre = () => { const e = document.getElementById("antre"); if (e) e.innerHTML = htmlAntre(S.unggah.filter((x) => x.tugas === D.t?.id && !(D.t.per_sku && x.isi.sku))); document.querySelectorAll("[data-antre]").forEach((k) => { k.innerHTML = kotakAntre(k.dataset.antre); }); };
function antrekan(files, p, tugas) { for (const file of files) S.unggah.push({ no: ++noU, file, p: 0, tugas, isi: p }); segarAntre(); return pompa(); }
const pompa = () => { const b = []; while (jalan < 3) { const x = S.unggah.find((y) => !y.jalan && !y.galat); if (!x) break; x.jalan = true; jalan++; b.push(kirimSatu(x).finally(() => { jalan--; return pompa(); })); } return Promise.all(b); };
async function kirimSatu(x) {
  try {
    const m = await drive("mulai", { p: { ...x.isi, nama_asli: x.file.name, mime: x.file.type || "application/octet-stream", ukuran: x.file.size } }); x.nama = m.nama;
    const did = await new Promise((ok, no) => {
      const r = new XMLHttpRequest(); let l = 0; r.open("PUT", m.url); r.setRequestHeader("Content-Type", x.file.type || "application/octet-stream");
      r.upload.onprogress = (e) => { const p = Math.floor(e.loaded / e.total * 100); if (p !== x.p && (p >= 100 || kini() - l > 200)) { x.p = p; l = kini(); segarAntre(); } };
      r.onload = () => { if (r.status >= 200 && r.status < 300) { try { ok(JSON.parse(r.responseText).id); } catch { ok(null); } } else no(new Error("Google Drive menolak file ini. Coba lagi.")); };
      r.onerror = () => (x.p >= 100 ? ok(null) : no(new Error("Koneksi terputus saat mengunggah."))); r.send(x.file);
    });
    x.p = 100; segarAntre(); await drive("selesai", { id: m.id, drive_id: did });
    S.unggah = S.unggah.filter((y) => y !== x);
    const sisa = S.unggah.filter((y) => y.tugas === x.tugas && !y.galat);
    if (rute().h === "t" && D.t?.id === x.tugas && (!sisa.length || (x.isi.sku && !sisa.some((y) => y.isi.sku === x.isi.sku)))) { ingatIsian(); await tampil(true); if (!sisa.length) toast("File sudah masuk ke Google Drive."); }
  } catch (e) { x.galat = e.message; x.jalan = false; }
  segarAntre();
}
const ingatIsian = () => { const c = document.getElementById("cat"), n = document.getElementById("n"); if (c) D.cat = c.value; if (n && D.t?.target) D.n = Math.min(Math.max(parseInt(n.value) || 0, 0), D.t.target); };
window.addEventListener("beforeunload", (e) => { if (S.unggah.some((x) => !x.galat)) e.preventDefault(); });

// ------------------------------------------------------------------ periksa
const P = { t: null, pilih: null, tanda: new Set(), cat: "" };
async function hPeriksa(id, usang) {
  const t = await rpc("tugas_detail", { p_id: id }); if (usang()) return;
  if ((t.status !== "PERIKSA" && !t.menunggu) || !t.bisa_nilai) { location.replace("#t/" + id); return; }
  await siapkanTautan(t.berkas.filter((f) => f.bentuk === "FILE").map((f) => f.id)); if (usang()) return;
  if (P.t?.id !== t.id || P.t.dikirim !== t.dikirim || P.t.cek_sejak !== t.cek_sejak || P.t.status !== t.status) { P.tanda = new Set(); P.cat = ""; P.pilih = null; }
  P.t = t; P.bagi = t.status !== "PERIKSA"; const semua = t.berkas.filter((f) => f.peran === "HASIL" && f.status === "AKTIF"), baru = semua.filter((f) => (P.bagi ? f.nilai === "KIRIM" : f.nilai !== "SETUJU")); P.a = baru.length ? baru : semua; P.lama = semua.filter((f) => f.nilai === "SETUJU"); if (t.per_sku) { const u = Object.fromEntries(t.sku.map((k, i) => [k.kode, i])); P.a.sort((x, y) => (u[x.sku] ?? 1e6) - (u[y.sku] ?? 1e6)); } P.pilih ??= P.a[0]?.id; lukisPeriksa();
}
const lembarHtml = (a, t, fr) => {
  if (!t.per_sku) return `<div class="grid">${a.map(fr).join("")}</div>`;
  const l = a.filter((x) => !x.sku); return t.sku.map((k) => { const f = a.filter((x) => x.sku === k.kode); return !f.length ? "" : `<h2 class="gs">${esc(k.kode)}<small>${esc([k.nama, f.length + " foto"].filter(Boolean).join(", "))}</small></h2><div class="grid">${f.map(fr).join("")}</div>`; }).join("") + (l.length ? `<h2 class="gs">Lampiran lain</h2><div class="grid">${l.map(fr).join("")}</div>` : "");
};
function lukisPeriksa() {
  const t = P.t, a = P.a, f = a.find((x) => x.id === P.pilih), n = P.tanda.size, kn = !!f && P.tanda.has(f.id), nm = esc(t.penerima_nama.split(" ")[0]);
  const isi = !f ? `<div class="besar t">${esc(t.penerima_nama)} tidak melampirkan file.</div>` : f.bentuk === "TAUTAN" ? `<div class="besar t"><div><p style="overflow-wrap:anywhere;margin-bottom:12px">${esc(f.nama)}</p><a class="btn" href="${esc(f.tautan)}" target="_blank" rel="noopener noreferrer">Buka tautan</a></div></div>` : gambarkah(f) ? `<a href="${esc(alamat(f.id, "asli"))}" target="_blank" rel="noopener" title="Buka ukuran asli"><img class="besar" src="${esc(alamat(f.id, "besar"))}" alt="${esc(f.nama)}"></a>` : /^video\//.test(f.mime || "") ? S.kunci[f.id]?.d ? `<iframe class="besar" style="border:0;height:360px" src="https://drive.google.com/file/d/${encodeURIComponent(S.kunci[f.id].d)}/preview" allow="autoplay; fullscreen" allowfullscreen title="${esc(f.nama)}"></iframe><p style="margin-top:8px;font-size:13.5px"><a href="${esc(alamat(f.id, "asli"))}" target="_blank" rel="noopener">Buka di Google Drive</a></p>` : `<video class="besar" src="${esc(alamat(f.id, "asli"))}" controls preload="metadata"></video>` : `<div class="besar t"><div><p style="overflow-wrap:anywhere;margin-bottom:12px">${esc(f.nama)}, ${uk(f.ukuran)}</p><a class="btn" href="${esc(alamat(f.id, "asli"))}" target="_blank" rel="noopener">Buka file</a></div></div>`;
  const kotakFr = (x) => { const td = P.tanda.has(x.id), m = x.bentuk === "FILE" && !/^(application\/(zip|octet))/.test(x.mime || "") ? img(x) : ""; return `<button class="fr ${td ? "td" : ""}" data-a="pilih" data-v="${x.id}" aria-pressed="${x.id === P.pilih}" aria-label="${esc(x.nama)}${td ? ", ditandai untuk diulang" : ""}"><span class="k">${esc(tipe(x))}${m}</span>${td ? '<svg class="cr" viewBox="0 0 120 104" preserveAspectRatio="none" fill="none" stroke="#ff3b3b" stroke-width="5" stroke-linecap="round" aria-hidden="true"><path d="M30 16C62 2 108 10 111 48c3 36-34 50-66 46C12 90 2 62 12 38 20 20 44 9 76 13"/></svg>' : ""}<span class="nm">${esc(x.nama)}</span></button>`; };
  gambar(`<div class="per"><section class="lembar" aria-label="Hasil yang dikirim"><div class="br" style="justify-content:space-between;font-size:14px;color:#d6dae1"><a href="#papan">Kembali ke Dashboard</a><span>${t.per_sku ? `${new Set(a.map((x) => x.sku).filter(Boolean)).size} SKU, ` : ""}${a.length} hasil. Klik untuk melihat besar.</span></div>${lembarHtml(a, t, kotakFr)}</section>
  <aside><h1 style="font-size:25px">${esc(t.judul)}</h1><p class="br" style="margin:10px 0 16px;font-size:14px">${av(t.penerima, t.penerima_nama, "k")}<span>${esc(t.penerima_nama)}, dikirim ${wib(P.bagi ? t.cek_sejak : t.dikirim)}</span></p>${P.bagi ? `<p class="kt">Kiriman sebagian. Progres ${t.progres} dari ${t.target || "?"}${t.per_sku ? " SKU" : ""}, sisanya masih dikerjakan.</p>` : ""}${P.lama.length && P.a !== P.lama && P.lama.length < t.berkas.length ? `<p class="kt">${t.per_sku ? new Set(P.lama.map((x) => x.sku).filter(Boolean)).size + " SKU" : P.lama.length + " file"} sudah Anda setujui sebelumnya dan tidak ditampilkan lagi. <a href="#t/${t.id}">Lihat semua</a></p>` : ""}${t.pertama_dikirim && Date.parse(t.pertama_dikirim) > Date.parse(t.deadline) ? '<p class="tag" style="align-self:flex-start">Dikirim lewat deadline</p>' : ""}${isi}
  ${f ? `<div class="br" style="justify-content:space-between;margin-top:10px"><span style="font-weight:600;font-size:14.5px;overflow-wrap:anywhere;flex:1;min-width:120px">${esc(f.nama)}</span><button class="btn s ${kn ? "m" : ""}" style="min-height:44px;${kn ? "" : "border:2px solid var(--merah);color:var(--merahT)"}" data-a="tanda" aria-pressed="${kn}">${kn ? "Batalkan tanda" : "Tandai untuk diulang"}</button></div>` : ""}
  ${t.instruksi ? `<details style="margin-top:16px"><summary style="font-weight:600;font-size:14px;cursor:pointer">Instruksi tugas</summary><p class="ins sub" style="margin-top:6px">${esc(t.instruksi)}</p></details>` : ""}${t.catatan ? `<h2 style="font-size:14px;margin-top:16px">Catatan ${nm}</h2><p class="ins">${esc(t.catatan)}</p>` : ""}
  <label class="lb" for="pc" style="margin-top:18px">Catatan untuk ${nm}</label><textarea class="in" id="pc" rows="2" placeholder="Misalnya: ulangi, fokusnya meleset">${esc(P.cat)}</textarea>
  <div style="margin-top:20px">${n ? `<p style="color:var(--merahT);font-weight:600;margin-bottom:10px">${n} file ditandai untuk diulang. ${a.length > n ? "Yang tidak ditandai dianggap disetujui." : ""}</p><button class="btn m p" data-a="kembalikan">Kembalikan ${n} file ke ${nm}</button><button class="btn t p" data-a="tandax">Hapus semua tanda</button>` : `<button class="btn y p" data-a="setuju">${P.bagi ? `Setujui ${t.per_sku ? new Set(a.map((x) => x.sku)).size : a.length} ${satuan(t)} ini` : "Setujui hasil"}</button><button class="btn t p" data-a="kembalikan">Kembalikan dengan catatan</button>`}</div></aside></div>`);
}

// ------------------------------------------------------------------ buat & ubah
const kosongF = () => ({ jenis: "FOTO_PRODUK", judul: "", ins: "", orang: [], tgl: plus(hariIni(), 7), jam: "17:00", bln: null, target: "", bukti: ["FILE"], prio: "BIASA", toko: "", pem: [], ulang: "SEKALI", hari: [], tenggat: 0, files: [], id: null, rid: null, asal: null, per: true, fmin: 1, sku: [], qs: "" });
const PRODUK = ["FOTO_PRODUK", "UPLOAD_FOTO", "UPLOAD_PRODUK"];
let F = null;
async function opsi() { S.opsi = await rpc("tugas_opsi"); return S.opsi; }
async function hBuat(_, usang) { await opsi(); if (usang()) return; if (!F || F.id) { F = kosongF(); Pil.clear(); } if (!F.pem.length) F.pem = [S.saya.uid]; lukisForm(); }
async function hUbah(id, usang) {
  const [t] = await Promise.all([rpc("tugas_detail", { p_id: id }), opsi()]); if (usang()) return;
  if (F?.id !== id) { const w = W(t.deadline); F = { ...kosongF(), id, asal: t, jenis: t.jenis, judul: t.judul, ins: t.instruksi || "", orang: [t.penerima], tgl: w.k, jam: w.j.replace(".", ":"), target: (t.per_sku ? t.target_awal : t.target) || "", per: t.per_sku, fmin: t.foto_min, prio: t.prioritas, toko: t.toko || "", pem: t.periksa_bebas ? "BEBAS" : t.pemeriksa_ids.length ? [...t.pemeriksa_ids] : [t.dibuat_oleh] }; } lukisForm();
}
const deadlineF = () => new Date(`${F.tgl}T${F.jam}:00+07:00`);
function ketTgl() {
  const n = selisih(hariIni(), F.tgl), d = new Date(F.tgl + "T00:00:00Z"), l = S.opsi.libur.find((x) => x.t === F.tgl);
  return (n === 0 ? "Hari ini." : n === 1 ? "Besok." : n > 1 ? `${n} hari dari sekarang.` : "Sudah lewat.") + (d.getUTCDay() === 0 ? " Ini hari Minggu." : "") + (l ? ` Ini libur: ${l.n}.` : "") + (n >= 0 && deadlineF() < new Date() ? " Jamnya sudah lewat, pilih jam lain." : "");
}
function kalender() {
  const b = F.bln || F.tgl.slice(0, 7), [y, m] = b.split("-").map(Number), aw = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7, j = new Date(Date.UTC(y, m, 0)).getUTCDate(), h = hariIni();
  const cepat = [["Hari ini", 0], ["Besok", 1], ["3 hari", 3], ["5 hari", 5], ["7 hari", 7], ["14 hari", 14]];
  return `<div class="br">${cepat.map(([n, x]) => `<button type="button" class="pl" data-a="cepat" data-v="${x}" aria-pressed="${F.tgl === plus(h, x)}">${n}</button>`).join("")}</div><div class="kal"><div><div class="br" style="justify-content:space-between"><button type="button" class="btn t s" data-a="bln" data-v="-1" aria-label="Bulan sebelumnya" ${b <= h.slice(0, 7) ? "disabled" : ""}>‹</button><b style="font-weight:600">${BLN[m - 1]} ${y}</b><button type="button" class="btn t s" data-a="bln" data-v="1" aria-label="Bulan berikutnya">›</button></div><div class="kg">${["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"].map((x) => `<span>${x}</span>`).join("")}${'<i></i>'.repeat(aw)}${[...Array(j)].map((_, i) => { const k = `${b}-${p2(i + 1)}`, mg = (aw + i) % 7 === 6, l = S.opsi.libur.some((x) => x.t === k); return `<button type="button" data-a="tgl" data-v="${k}" class="${mg || l ? "lb2" : ""} ${k === h ? "kini" : ""}" aria-pressed="${k === F.tgl}" aria-label="${kTgl(k)}" ${k < h ? "disabled" : ""}>${i + 1}</button>`; }).join("")}</div></div>
  <div><label class="lb" for="jam">Jam</label><input class="in" type="time" id="jam" value="${F.jam}"><p class="tgl" id="tj"></p><p class="sub" id="ts"></p></div></div>`;
}
function lukisForm() {
  const o = S.opsi, U = !!F.id, rut = F.ulang !== "SEKALI", pb = (a, v, n, on, x = "") => `<button type="button" class="pl" data-a="${a}" data-v="${esc(v)}" aria-pressed="${on}">${x}${esc(n)}</button>`, gantiOrang = !U || F.asal.status === "BARU";
  rangka(`<p style="margin-bottom:12px"><a href="#${U ? "t/" + F.id : F.rid ? "rutin" : "papan"}">Kembali</a></p><form class="buat" id="fm"><main><h1 style="margin-bottom:22px">${U ? "Ubah tugas" : F.rid ? "Ubah tugas rutin" : "Buat tugas"}</h1>
  ${U ? "" : `<div class="bg jenis" role="group" aria-label="Jenis pekerjaan">${Object.entries(JENIS).map(([k, v]) => `<button type="button" class="jn" data-a="jenis" data-v="${k}" aria-pressed="${F.jenis === k}">${ik(v[1], 26)}${v[0]}</button>`).join("")}</div>`}
  <div class="bg"><label class="lb" for="jd">Nama tugas</label><input class="in" id="jd" maxlength="160" placeholder="Misalnya: Foto 30 produk gelang baru" value="${esc(F.judul)}"></div>
  <div class="bg"><label class="lb" for="ins">Instruksi</label><textarea class="in" id="ins" rows="3" maxlength="4000" placeholder="${esc(JENIS[F.jenis][2] || "Tulis apa yang harus dikerjakan.")}">${esc(F.ins)}</textarea></div>
  ${PRODUK.includes(F.jenis) && !(U && F.asal.berkas.some((f) => f.peran === "HASIL")) ? `<div class="bg"><span class="lb">Dihitung dari</span><div class="br">${pb("per", "1", "Per SKU", F.per)}${pb("per", "", "Jumlah biasa", !F.per)}</div><p class="sub" style="margin-top:8px">${F.per ? "Karyawan mengunggah foto di baris SKU-nya. Progres terhitung sendiri dari SKU yang fotonya sudah lengkap." : "Karyawan mengisi sendiri sudah selesai berapa."}</p></div>` : ""}
  ${F.per && !U ? `<div class="bg"><label class="lb" for="skf">Daftar SKU (boleh kosong)</label>${F.sku.length ? `<ol class="skl">${F.sku.map((k, i) => `<li><span class="nm"><b>${esc(k.kode)}</b><small>${esc(k.nama || (k.katalog === false ? "Tulisan bebas" : ""))}</small></span><button type="button" data-a="skfx" data-v="${i}" aria-label="Hapus ${esc(k.kode)}">×</button></li>`).join("")}</ol>` : ""}${kotakSku("skf", F.qs, "Cari SKU, atau tulis nama produk baru")}<p class="sub" style="margin-top:6px">Bisa pilih banyak sekaligus, atau tempel banyak baris. Untuk produk baru yang belum punya SKU, kosongkan saja: karyawan menulis kodenya sendiri. Kode itu tidak masuk ke Katalog.</p></div>` : F.per && U ? '<p class="sub bg">Daftar SKU ditambah atau dihapus di halaman tugasnya.</p>' : ""}
  ${U ? "" : `<div class="bg"><span class="lb">File panduan atau referensi</span>${rut ? '<p class="sub">Tugas rutin belum bisa memakai file. Tempel tautannya di instruksi.</p>' : S.saya.drive === "aktif" ? `<div class="br">${F.files.map((f, i) => `<span class="pl" style="background:var(--sf2);padding-right:0">${esc(f.name)}<button type="button" data-a="fx" data-v="${i}" aria-label="Hapus ${esc(f.name)}" style="border:0;background:none;min-width:42px;min-height:42px;font-size:18px">×</button></span>`).join("")}<label class="pl" style="cursor:pointer">Tambah file<input type="file" class="sr" multiple data-f="buat"></label></div><p class="sub" style="margin-top:8px">PDF, foto, video, Excel, atau Word.</p>` : pesanDrive()}</div>`}
  <div class="bg"><span class="lb">Dikerjakan oleh</span>${gantiOrang ? `<div class="br">${o.orang.map((x) => pb("org", x.id, x.nama, F.orang.includes(x.id), av(x.id, x.nama, "k"))).join("")}</div>${!U && F.orang.length > 1 ? '<p class="sub" style="margin-top:8px">Setiap orang mendapat tugasnya sendiri, jadi progres dan hasilnya tidak tercampur.</p>' : ""}` : `<p>${esc(F.asal.penerima_nama)}. Tidak bisa diganti karena sudah mulai dikerjakan.</p>`}</div>
  ${U || F.id ? "" : `<div class="bg"><span class="lb">Ulangi</span><div class="br">${[["SEKALI", "Sekali saja"], ["HARIAN", "Setiap hari"], ["MINGGUAN", "Setiap minggu"], ["BULANAN", "Setiap bulan"]].filter(([k]) => !F.rid || k !== "SEKALI").map(([k, n]) => pb("ulang", k, n, F.ulang === k)).join("")}</div>${F.ulang === "MINGGUAN" ? `<div class="br" style="margin-top:10px">${["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"].map((n, i) => pb("hari", i + 1, n, F.hari.includes(i + 1))).join("")}</div>` : ""}${F.ulang === "BULANAN" ? `<div style="margin-top:10px;max-width:220px"><label class="lb" for="tb">Setiap tanggal</label><input class="in" id="tb" type="number" min="1" max="31" value="${F.hari[0] || 1}"></div>` : ""}</div>`}
  <div class="bg"><span class="lb">Deadline</span>${rut ? `<div class="br">${[["0", "Hari yang sama"], ["1", "1 hari"], ["2", "2 hari"], ["3", "3 hari"], ["5", "5 hari"], ["7", "7 hari"]].map(([k, n]) => pb("tenggat", k, n, F.tenggat === +k)).join("")}</div><div style="margin-top:12px;max-width:220px"><label class="lb" for="jam">Jam</label><input class="in" type="time" id="jam" value="${F.jam}"></div><p class="sub" style="margin-top:8px">Dihitung dari hari tugas dibuat. Tugas dibuat otomatis mulai pukul 06.00.</p>` : kalender()}</div>
  <div class="bg br" style="gap:20px 36px;align-items:flex-start">${F.per ? `<div><label class="lb" for="fm1">Minimal foto per SKU</label><input class="in" id="fm1" type="number" inputmode="numeric" min="1" max="20" style="width:150px" value="${F.fmin}"></div>` : ""}<div><label class="lb" for="tg">${F.per ? "Target SKU" : "Target jumlah"} (boleh kosong)</label><input class="in" id="tg" type="number" inputmode="numeric" min="1" max="100000" style="width:150px" value="${F.target}">${F.per && F.sku.length ? `<p class="sub" style="max-width:210px;margin-top:6px">Kosongkan kalau cukup ${F.sku.length} SKU di atas.</p>` : ""}</div>${U ? "" : `<div><span class="lb">Bukti wajib</span><div class="br">${[["FILE", "Foto atau file"], ["TAUTAN", "Tautan"], ["CATATAN", "Catatan"]].map(([k, n]) => pb("bukti", k, n, F.bukti.includes(k) || (F.per && k === "FILE"))).join("")}</div></div>`}<div><span class="lb">Prioritas</span><div class="br">${pb("prio", "TINGGI", "Tinggi", F.prio === "TINGGI")}${pb("prio", "BIASA", "Biasa", F.prio === "BIASA")}</div></div></div>
  <div class="br" style="gap:18px 22px;align-items:flex-start">${U ? "" : `<div style="flex:1 1 200px"><label class="lb" for="tk">Toko</label><select class="in" id="tk"><option value="">Tidak terkait toko</option><option ${F.toko === "Semua toko" ? "selected" : ""}>Semua toko</option>${o.toko.map((x) => `<option value="${esc(x)}" ${F.toko === x ? "selected" : ""}>${esc(toko(x))}</option>`).join("")}</select></div>`}<div style="flex:1 1 100%"><span class="lb">Diperiksa oleh</span><div class="br">${pb("pmb", "", "Siapa saja", F.pem === "BEBAS")}${o.orang.filter((x) => x.periksa).map((x) => pb("pm", x.id, x.nama, F.pem !== "BEBAS" && F.pem.includes(x.id), av(x.id, x.nama, "k"))).join("")}</div><p class="sub" style="margin-top:8px">${F.pem === "BEBAS" ? "Semua orang di daftar ini diberi tahu. Cukup salah satu yang memeriksa." : F.pem.length > 1 ? `${F.pem.length} orang diberi tahu. Cukup salah satu yang memeriksa.` : "Bisa pilih lebih dari satu orang."}</p></div></div></main>
  <aside id="prv"></aside></form>`); lukisPrv();
}
const jmlSku = () => Math.max(F.sku.length, +F.target || 0);
function lukisPrv() {
  const e = document.getElementById("prv"); if (!e) return; const n = F.orang.map((i) => S.opsi.orang.find((x) => x.id === i)?.nama).filter(Boolean), nm = n.length > 2 ? `${n.length} orang` : n.join(" dan "), rut = F.ulang !== "SEKALI", tj = document.getElementById("tj");
  if (tj) { tj.textContent = `${kTgl(F.tgl)}, ${F.jam.replace(":", ".")}`; document.getElementById("ts").textContent = ketTgl(); }
  const bk = [(F.bukti.includes("FILE") || F.per) && "foto atau file", F.bukti.includes("TAUTAN") && "tautan", F.bukti.includes("CATATAN") && "catatan"].filter(Boolean), tanpaHp = F.orang.map((i) => S.opsi.orang.find((x) => x.id === i)).filter((x) => x && !x.hp && x.id !== S.saya.uid).map((x) => x.nama);
  e.innerHTML = `<h2 style="font-size:20px;line-height:1.25">Yang diterima ${esc(nm || "karyawan")}</h2><div class="prv"><p style="font-size:14px;font-weight:600;color:${F.prio === "TINGGI" ? "#b91c24" : "#555b66"}">Prioritas ${F.prio === "TINGGI" ? "tinggi" : "biasa"}</p><h3 style="font-size:19px;line-height:1.3;margin-top:4px">${esc(F.judul || "Nama tugas")}</h3><p style="font-size:14px;color:#555b66">${esc(toko(F.toko) || JENIS[F.jenis][0])}</p>${F.ins ? `<p class="ins" style="margin-top:12px;font-size:14.5px">${esc(F.ins)}</p>` : ""}${F.files.map((f) => `<p style="margin-top:8px;background:#fff6cc;border-radius:7px;padding:8px 11px;font-size:14px;font-weight:600">${esc(f.name)}</p>`).join("")}<p style="margin-top:12px;font-size:14px">${F.per ? `${jmlSku() ? jmlSku() + " SKU" : "SKU diisi sendiri"}, minimal ${F.fmin || 1} foto per SKU. ` : F.target ? `Target ${esc(F.target)}. ` : ""}${F.id ? "" : bk.length ? `Kirim ${bk.join(" dan ")}.` : "Tanpa bukti wajib."}</p><p style="margin-top:10px;font-weight:600">${rut ? `Dibuat otomatis ${teksUlang(F).toLowerCase()}` : `Deadline ${kTgl(F.tgl)}, ${F.jam.replace(":", ".")}`}</p></div>
  <p style="margin-top:16px;font-size:14.5px">${S.saya.ingat_jam.length ? `Diingatkan ${S.saya.ingat_jam.map(jamTeks).join(" dan ")} sebelum deadline, dan saat terlambat.` : "Diingatkan saat terlambat."} Pemeriksa diingatkan kalau hasil belum diperiksa dalam ${jamTeks(S.saya.periksa_jam)}.</p>${tanpaHp.length ? `<p style="margin-top:10px;font-size:14.5px;font-weight:600">${esc(tanpaHp.join(", "))} belum menyalakan notifikasi di HP. Tugasnya tetap muncul di aplikasi.</p>` : ""}
  <button class="btn p" id="kirimF" style="margin-top:auto;background:#16181d;border-color:#16181d;color:#fff">${F.id ? "Simpan perubahan" : F.rid ? "Simpan tugas rutin" : rut ? "Simpan tugas rutin" : `Kirim tugas${nm ? " ke " + esc(nm) : ""}`}</button>`;
}
const jamTeks = (j) => (j % 24 === 0 ? `${j / 24} hari` : `${j} jam`);
const teksUlang = (r) => { const h = r.hari || []; return r.ulang === "HARIAN" ? "Setiap hari" : r.ulang === "MINGGUAN" ? "Setiap " + (h.length ? [...h].sort((a, b) => a - b).map((x) => HARI[x % 7]).join(", ") : "minggu") : `Setiap tanggal ${h[0] || 1}`; };
async function kirimForm(b) {
  if (F.judul.trim().length < 3) { toast("Isi nama tugasnya dulu.", true); document.getElementById("jd").focus(); return; }
  if (!F.orang.length) return toast("Pilih siapa yang mengerjakan.", true);
  if (!F.pem.length) return toast("Pilih siapa yang memeriksa.", true);
  const rut = F.ulang !== "SEKALI", isi = { judul: F.judul, jenis: F.jenis, toko: F.toko, instruksi: F.ins, penerima: F.orang, pemeriksa: F.pem, prioritas: F.prio, target: F.target ? +F.target : "", bukti: F.bukti, per_sku: F.per, foto_min: +F.fmin || 1, sku: F.per ? F.sku.map((k) => k.kode) : [] };
  if (F.per && F.qs.trim()) { await tambahSkuForm(pecahSku(F.qs)); isi.sku = F.sku.map((k) => k.kode); b = document.getElementById("kirimF"); }
  b.disabled = true;
  const ok = await aman(async () => {
    if (F.id) { await rpc("tugas_ubah", { p_id: F.id, p: { judul: F.judul, instruksi: F.ins, prioritas: F.prio, target: F.target ? +F.target : "", per_sku: F.per, foto_min: +F.fmin || 1, pemeriksa: F.pem, penerima: F.orang[0], ...(Math.abs(deadlineF() - Date.parse(F.asal.deadline)) >= 6e4 ? { deadline: deadlineF().toISOString() } : {}) } }); return { h: "t/" + F.id, p: "Perubahan disimpan." }; }
    if (rut) { await rpc("tugas_rutin_simpan", { p: { id: F.rid || "", isi, ulang: F.ulang, hari: F.ulang === "BULANAN" ? [F.hari[0] || 1] : F.ulang === "MINGGUAN" ? F.hari : [], tenggat_hari: F.tenggat, tenggat_jam: F.jam } }); return { h: "rutin", p: "Tugas rutin disimpan." }; }
    const r = await rpc("tugas_buat", { p: { ...isi, deadline: deadlineF().toISOString() } });
    if (F.files.length) { b.textContent = "Mengunggah file…"; const fs = F.files; await antrekan(fs, { peran: "PANDUAN", grup_id: r.grup }, r.ids[0]); if (S.unggah.some((x) => x.tugas === r.ids[0] && x.galat)) return { h: "t/" + r.ids[0], p: "Tugas terkirim, tapi ada file yang gagal diunggah. Coba lagi di halaman ini." }; }
    return { h: "papan", p: "Tugas terkirim." };
  });
  b.disabled = false; if (ok) { F = null; S.data = null; toast(ok.p); ke(ok.h); }
}

// ------------------------------------------------------------------ notifikasi
const pushAda = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
let langganan;
const ajakNotif = () => (langganan ? "" : !pushAda() ? (/iphone|ipad/i.test(navigator.userAgent) ? '<div class="pesan">Supaya notifikasi masuk ke iPhone: ketuk Bagikan, pilih Tambah ke Layar Utama, lalu buka Business Manager dari ikonnya.</div>' : "") : langganan === undefined ? "" : `<div class="pesan br" style="justify-content:space-between"><span style="flex:1;min-width:200px">${Notification.permission === "denied" ? "Notifikasi diblokir browser. Buka pengaturan situs, ubah Notifikasi menjadi Izinkan, lalu muat ulang." : "Nyalakan notifikasi supaya tahu ada tugas baru dan deadline, walau aplikasi ditutup."}</span>${Notification.permission === "denied" ? "" : '<button class="btn u s" data-a="push">Nyalakan</button>'}</div>`);
async function cekLangganan() { if (!pushAda()) { langganan = null; return; } try { const r = await navigator.serviceWorker.register("/raksa/tugas/sw.js", { scope: "/raksa/tugas/" }); langganan = Notification.permission === "granted" ? await r.pushManager.getSubscription() : null; if (langganan) await simpanLangganan(langganan); } catch { langganan = null; } }
const simpanLangganan = (s) => { const j = s.toJSON(), u = navigator.userAgent; return rpc("tugas_push_simpan", { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_perangkat: /android/i.test(u) ? "Android" : /iphone|ipad/i.test(u) ? "iPhone" : /windows/i.test(u) ? "Windows" : /mac/i.test(u) ? "Mac" : "Lainnya" }); };
async function nyalakan() {
  if (await Notification.requestPermission() !== "granted") throw new Error("Izin notifikasi belum diberikan.");
  const r = await navigator.serviceWorker.register("/raksa/tugas/sw.js", { scope: "/raksa/tugas/" });
  for (let i = 0; !r.active && i < 50; i++) await new Promise((s) => setTimeout(s, 100));
  const b = atob(VAPID.replace(/-/g, "+").replace(/_/g, "/") + "="), s = (await r.pushManager.getSubscription()) || (await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(b, (c) => c.charCodeAt(0)) }));
  await simpanLangganan(s); langganan = s;
}
async function hNotif(_, usang) {
  const n = await rpc("tugas_notif_daftar"); if (usang()) return;
  const a = urutkan(S.data.tugas.filter((t) => tingkat(t) || (t.status === "REVISI" && t.penerima === S.saya.uid))), dg = (t) => tingkat(t) || "REVISI";
  rangka(`<div class="kep"><h1>Notifikasi</h1></div>${ajakNotif()}<h2 style="font-size:16px;margin-bottom:10px">Butuh tindakan${a.length ? ` (${a.length})` : ""}</h2>${a.map((t) => { const k = dg(t); return `<button class="nt ${k}" data-a="ke" data-v="${(perluCek(t) ? "periksa/" : "t/") + t.id}"><span class="a">${ik(IK[k], 20)}${k === "REVISI" ? "Perlu revisi" : pitaTeks(t)}</span><h3>${t.penerima === S.saya.uid ? "" : esc(t.penerima_nama) + ": "}${esc(t.judul)}</h3><p>${t.target ? `${k === "PERIKSA" ? "" : "Baru "}${t.progres} dari ${t.target} selesai.` : "Deadline " + wib(t.deadline)}</p></button>`; }).join("") || '<p class="kosong">Tidak ada yang mendesak.</p>'}
  <h2 style="font-size:16px;margin:26px 0 4px">Sebelumnya</h2>${n.map((x) => `<button class="ni ${x.dibaca ? "" : "br2"}" data-a="ke" data-v="${x.tugas_id ? "t/" + x.tugas_id : "notif"}"><span><b>${esc(x.judul)}</b><small>${esc(x.isi || "")}</small></span><small style="flex:none">${wib(x.waktu)}</small></button>`).join("") || '<p class="sub">Belum ada notifikasi.</p>'}`, "sempit");
  if (S.data.belum_dibaca) rpc("tugas_notif_baca").then(() => { S.data.belum_dibaca = 0; }).catch(() => {});
}

// ------------------------------------------------------------------ rutin
let R = [];
async function hRutin(_, usang) {
  R = await rpc("tugas_rutin_daftar"); if (usang()) return;
  rangka(`<div class="kep"><div><h1>Tugas rutin</h1><p class="sub">Dibuat otomatis sesuai jadwalnya.</p></div><button class="btn u" data-a="rbaru">Buat tugas rutin</button></div>${R.map((r) => `<div class="pn"><div class="br" style="justify-content:space-between;align-items:flex-start"><div style="flex:1;min-width:200px"><h2 style="margin:0">${esc(r.isi.judul)}</h2><p class="sub">${esc(r.penerima_nama || "")}</p><p style="margin-top:6px">${teksUlang(r)}, deadline ${r.tenggat_hari ? r.tenggat_hari + " hari kemudian" : "hari yang sama"} pukul ${r.tenggat_jam.slice(0, 5).replace(":", ".")}</p>${r.aktif ? "" : '<p style="color:var(--merahT);font-weight:600">Dihentikan</p>'}</div><div class="br"><button class="btn s" data-a="rubah" data-v="${r.id}">Ubah</button><button class="btn s" data-a="rhenti" data-v="${r.id}">${r.aktif ? "Hentikan" : "Aktifkan lagi"}</button></div></div></div>`).join("") || '<div class="tengah"><h2>Belum ada tugas rutin</h2><p>Cocok untuk pekerjaan berulang, misalnya balas ulasan setiap hari atau cek stok setiap Senin.</p></div>'}`, "sempit");
}

// ------------------------------------------------------------------ rekap
let bulan = null, K = null;
async function hRekap(_, usang) {
  bulan ||= hariIni().slice(0, 7); const [y, m] = bulan.split("-").map(Number), ak = `${bulan}-${p2(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
  K = await rpc("tugas_rekap", { p_dari: bulan + "-01", p_sampai: ak }); if (usang()) return;
  rangka(`<div class="kep"><div><h1>Rekap karyawan</h1><p class="sub">Dihitung dari tugas yang deadline-nya di bulan ini.</p></div><div class="br"><div class="navm"><button class="btn t" data-a="rb" data-v="-1" aria-label="Bulan sebelumnya">‹</button><b style="font-weight:600">${BLN[m - 1]} ${y}</b><button class="btn t" data-a="rb" data-v="1" aria-label="Bulan berikutnya">›</button></div><button class="btn s" data-a="xls" ${K.tugas.length ? "" : "disabled"}>Unduh Excel</button></div></div>
  ${K.orang.length ? `<div class="pn gul"><table><thead><tr><th>Nama</th><th class="n">Tugas</th><th class="n">Selesai</th><th class="n">Tepat waktu</th><th class="n">Terlambat</th><th class="n">Masih berjalan</th><th class="n">Dikembalikan</th></tr></thead><tbody>${K.orang.map((o) => `<tr><td><span class="br" style="flex-wrap:nowrap">${av(o.id, o.nama, "k")}${esc(o.nama)}</span></td><td class="n">${o.jumlah}</td><td class="n">${o.selesai}</td><td class="n">${o.tepat}</td><td class="n" ${o.terlambat ? 'style="color:var(--merahT);font-weight:700"' : ""}>${o.terlambat}</td><td class="n">${o.berjalan}</td><td class="n">${o.revisi} kali</td></tr>`).join("")}</tbody></table></div>
  <div class="pn gul"><h2>Semua tugas</h2><table><thead><tr><th>Tugas</th><th>Nama</th><th>Deadline</th><th>Dikirim</th><th>Status</th></tr></thead><tbody>${K.tugas.slice(0, 300).map((t) => `<tr><td><a href="#t/${t.id}">${esc(t.judul)}</a></td><td>${esc(t.nama)}</td><td style="white-space:nowrap">${wib(t.deadline)}</td><td style="white-space:nowrap;${t.dikirim && Date.parse(t.dikirim) > Date.parse(t.deadline) ? "color:var(--merahT);font-weight:600" : ""}">${t.dikirim ? wib(t.dikirim) : ""}</td><td>${esc(STATUS[t.status])}</td></tr>`).join("")}</tbody></table>${K.tugas.length > 300 ? '<p class="sub" style="padding:10px">Menampilkan 300 tugas. Sisanya ada di Excel.</p>' : ""}</div>` : '<div class="tengah"><h2>Belum ada tugas di bulan ini</h2><p>Pilih bulan lain untuk melihat rekapnya.</p></div>'}`);
}

// ------------------------------------------------------------------ pengaturan
const HASIL_DRIVE = { terhubung: ["Google Drive terhubung. Folder BM Tugas sudah dibuat.", 0], batal: ["Penghubungan dibatalkan.", 1], gagal: ["Google menolak penghubungan. Coba lagi, dan periksa kunci Google di Supabase.", 1], kedaluwarsa: ["Waktunya habis. Klik Hubungkan sekali lagi.", 1], izin: ["Centang izin Google Drive saat Google menanyakannya, lalu coba lagi.", 1] };
let A = null;
async function hSetelan(h, usang) {
  if (h && HASIL_DRIVE[h]) { const [p, g] = HASIL_DRIVE[h]; history.replaceState(null, "", "#setelan"); toast(p, g); }
  const [s, st] = await Promise.all([rpc("tugas_saya"), drive("status").catch(() => ({ siap: null }))]); if (usang()) return; S.saya = s; if (!s.setelan) { ke("saya"); return; }
  A = { susunan: s.susunan, ingat_jam: [...s.ingat_jam], periksa_jam: s.periksa_jam, st }; lukisSetelan();
}
function lukisSetelan() {
  const s = S.saya, st = A.st, c = '<span class="tk">', sus = [["bulan", "Per bulan", "BM Tugas / 2026-12 / Foto 30 produk - Rani"], ["toko", "Per toko", "BM Tugas / Shopee Toko A / 2026-12 / Foto 30 produk - Rani"], ["jenis", "Per jenis pekerjaan", "BM Tugas / Foto produk / 2026-12 / Foto 30 produk - Rani"], ["orang", "Per karyawan", "BM Tugas / Rani / 2026-12 / Foto 30 produk - Rani"]];
  rangka(`<div class="kep"><h1>Pengaturan</h1></div><div class="pn"><h2>Google Drive</h2>${s.drive === "aktif" ? `<p style="font-weight:600;color:var(--hijau)">Terhubung ke ${esc(s.drive_email || "akun Google")}</p><p class="sub">Sejak ${wib(s.drive_sejak)}. Semua file tugas disimpan di sini.</p>${s.drive_galat ? `<div class="pesan g" style="margin-top:12px">${esc(s.drive_galat)}</div>` : ""}<div class="br" style="margin-top:14px">${s.drive_root ? `<a class="btn s" href="https://drive.google.com/drive/folders/${esc(s.drive_root)}" target="_blank" rel="noopener">Buka folder BM Tugas</a>` : ""}<button class="btn t s" data-a="gputus">Putuskan</button></div>`
    : `${s.drive === "putus" ? `<div class="pesan g">Sambungan terputus. ${esc(s.drive_galat || "")}</div>` : '<p class="sub">Hubungkan sekali saja. Aplikasi hanya bisa melihat file yang dibuatnya sendiri, bukan isi Drive yang lain.</p>'}${s.demo ? '<p class="sub">Akun demo tidak bisa dihubungkan.</p>' : st.siap === false ? `<div class="pesan" style="margin-top:12px"><b>Kunci Google belum dipasang.</b> Buat OAuth Client di Google Cloud, lalu simpan di Supabase, Edge Functions, Secrets dengan nama <b>GOOGLE_CLIENT_ID</b> dan <b>GOOGLE_CLIENT_SECRET</b>. Isi Authorized redirect URI dengan:<br><code style="overflow-wrap:anywhere">${esc(st.balik)}</code><br><button class="btn s" style="margin-top:10px" data-a="salin" data-v="${esc(st.balik)}">Salin alamat</button></div>` : st.siap === null ? '<p class="pesan">Status Google Drive belum bisa dibaca. Muat ulang halaman ini.</p>' : `<button class="btn b" style="margin-top:14px" data-a="ghub">Hubungkan Google Drive</button>`}`}</div>
  <div class="pn"><h2>Susunan folder</h2><div role="radiogroup" aria-label="Susunan folder">${sus.map(([k, n, x]) => `<label class="br" style="flex-wrap:nowrap;align-items:flex-start;padding:9px 0;cursor:pointer"><input type="radio" name="sus" value="${k}" ${A.susunan === k ? "checked" : ""} style="width:18px;height:18px;margin-top:3px;accent-color:var(--biru)"><span><b style="font-weight:600">${n}</b>${c}${x}</span></span></label>`).join("")}</div><p class="sub">Perubahan berlaku untuk tugas baru. File lama tetap di tempatnya.</p></div>
  <div class="pn"><h2>Pengingat</h2><span class="lb">Ingatkan karyawan sebelum deadline</span><div class="br">${[72, 48, 24, 12, 6, 3, 1].map((j) => `<button class="pl" data-a="ij" data-v="${j}" aria-pressed="${A.ingat_jam.includes(j)}">${jamTeks(j)}</button>`).join("")}</div><div style="margin-top:18px;max-width:280px"><label class="lb" for="pj">Ingatkan pemeriksa kalau belum diperiksa dalam</label><select class="in" id="pj">${[4, 8, 12, 24, 48, 72].map((j) => `<option value="${j}" ${A.periksa_jam === j ? "selected" : ""}>${jamTeks(j)}</option>`).join("")}</select></div><p class="sub" style="margin-top:12px">Tugas yang terlambat diingatkan lagi setiap hari sampai selesai.</p></div><button class="btn u" data-a="ssimpan">Simpan pengaturan</button>`, "sempit");
}

// ------------------------------------------------------------------ tindakan
async function tambahSkuForm(a) { if (!a.length) return; const r = await aman(() => rpc("tugas_cek_sku", { p_kode: a })); if (!r) return; for (const k of r) if (!F.sku.some((x) => x.kode === k.kode)) F.sku.push(k); F.qs = ""; lukisForm(); }
async function tambahSkuTugas(a) { if (!a.length) return; ingatIsian(); const n = await aman(() => rpc("tugas_sku_tambah", { p_id: D.t.id, p_kode: a })); if (n === undefined) return; D.qs = ""; const e = document.getElementById("skd"); if (e) e.value = ""; toast(n === true || !n ? "SKU itu sudah ada di daftar." : `${n} SKU ditambahkan.`); await tampil(true); }
const tambahSku = (id, a) => (id === "skf" ? tambahSkuForm(a) : tambahSkuTugas(a));
// tautan hasil: tersimpan sendiri begitu ditempel, tekan Enter, atau pindah dari kotaknya
const tautanSah = (v) => /^(https?:\/\/)?[^\s.\/<>"]+(\.[^\s.\/<>"]+)+([\/?#:][^\s<>"]*)?$/i.test(v);
let kirimUrl = null;
function simpanTautan(teks) {
  const e = document.getElementById("url"), v = teks ?? e?.value ?? "", id = D.t?.id; if (kirimUrl) return kirimUrl;
  const a = [...new Set(v.trim().split(/\s+/).filter(Boolean))].map((x) => (/^https?:/i.test(x) ? x : "https://" + x)); if (!a.length || !id) return Promise.resolve(true);
  const salah = a.some((x) => !tautanSah(x)), ada = new Set(D.t.berkas.filter((f) => f.bentuk === "TAUTAN").map((f) => f.tautan)), baru = a.filter((x) => !ada.has(x));
  if (salah) { toast("Itu belum berupa tautan. Contohnya https://shopee.co.id/...", true); return Promise.resolve(false); }
  if (e) { e.value = ""; e.disabled = true; } ingatIsian();
  kirimUrl = (async () => {
    await null; // supaya penanda di bawah selalu dilepas sesudah dipasang
    const ok = baru.length ? await aman(async () => { for (const x of baru) await rpc("tugas_tautan", { p_id: id, p_url: x }); }, baru.length > 1 ? `${baru.length} tautan tersimpan.` : "Tautan tersimpan.") : (toast("Tautan itu sudah ada di daftar."), true);
    kirimUrl = null; const k = document.getElementById("url"); if (k) { k.disabled = false; if (!ok && !k.value) k.value = v; }
    if (D.t?.id === id && (ok ? baru.length : baru.length > 1)) { ingatIsian(); await tampil(true); } return !!ok;
  })();
  return kirimUrl;
}
const AKSI = {
  pmb: () => { F.pem = F.pem === "BEBAS" ? [S.saya.uid] : "BEBAS"; lukisForm(); }, pm: (v) => { F.pem = F.pem === "BEBAS" ? [v] : F.pem.includes(v) ? F.pem.filter((x) => x !== v) : [...F.pem, v]; lukisForm(); },
  per: (v) => { F.per = !!v; F.target = ""; lukisForm(); }, skfx: (v) => { F.sku.splice(+v, 1); lukisForm(); },
  skuplus: (v) => { const e = document.getElementById(v); if (Pil.size) return AKSI.skucentang(v); const h = [...document.querySelectorAll(`#h-${v} [data-c="satu"]`)]; if (h.length && !h.some((x) => x.value.toUpperCase() === e.value.trim().toUpperCase())) return toast("Centang SKU yang mau ditambahkan, atau klik “Pakai … di tugas ini saja”.", true); e.value.trim() ? tambahSku(v, pecahSku(e.value)) : e.focus(); }, skubebas: (v) => tambahSku(v, pecahSku(document.getElementById(v).value)),
  skucentang: (v) => { const a = [...Pil]; Pil.clear(); if (v === "skd") D.qs = ""; tambahSku(v, a); },
  skuhapus: async (v) => { ingatIsian(); if (await aman(() => rpc("tugas_sku_hapus", { p_sku: v }), "Baris SKU dihapus.")) tampil(true); },
  skuubah: async (v) => { const k = D.t.sku.find((x) => x.id === v), a = await dialog({ judul: "Ganti kode SKU", isi: `<p style="margin-bottom:14px">Nama semua foto di baris ini ikut berubah, di aplikasi dan di Google Drive.</p><label class="lb" for="kb">Kode SKU</label><input class="in" id="kb" autocapitalize="characters" value="${esc(k.kode)}">`, ok: "Ganti kode", baca: (d) => ({ k: d.querySelector("#kb").value }) }); if (!a) return; ingatIsian(); const ids = await aman(() => rpc("tugas_sku_ubah", { p_sku: v, p_kode: a.k })); if (!ids) return; await tampil(true); if (ids.length) aman(() => drive("namai", { ids }), "Kode dan nama foto sudah diganti."); else toast("Kode sudah diganti."); },
  ulang: () => tampil(), ke: (v) => ke(v), orang: (v) => { S.orang = S.orang === v ? null : v; tampil(true); }, tk: (v) => { S.tk = S.tk === v ? null : v; tampil(true); }, beres: () => { S.beres = !S.beres; tampil(true); }, bersih: () => { S.tk = S.orang = null; tampil(true); }, geser: (v) => { S.geser = v === "0" ? 0 : S.geser + +v; tampil(true); },
  n: (v) => { ingatIsian(); const t = D.t, x = D.n ?? t.progres; D.n = v === "semua" ? t.target : Math.min(Math.max(x + +v, 0), t.target); lukisDetail(); },
  simpan: async () => { ingatIsian(); if (await aman(simpanProgres, "Progres disimpan.")) ke("saya"); },
  kirim: async (_, b) => { if (!await simpanTautan()) return; b = document.querySelector(`[data-a="${b.dataset.a}"]`); if (!b) return; ingatIsian(); if (S.unggah.some((x) => x.tugas === D.t.id && !x.galat)) return toast("Tunggu sampai semua file selesai diunggah.", true); b.disabled = true; const ok = await aman(async () => { if (!D.t.per_sku && D.t.target && (D.n ?? D.t.progres) < D.t.target) throw new Error(`Progres baru ${D.n ?? D.t.progres} dari ${D.t.target}. Lengkapi dulu.`); await simpanProgres(); await rpc("tugas_kirim", { p_id: D.t.id, p_catatan: D.cat ?? D.t.catatan ?? "" }); }, "Terkirim. Tinggal tunggu diperiksa."); if (ok) { D.t = null; ke("saya"); } else b.disabled = false; },
  kirimsebagian: async (_, b) => { if (!await simpanTautan()) return; b = document.querySelector(`[data-a="${b.dataset.a}"]`); if (!b) return; ingatIsian(); if (S.unggah.some((x) => x.tugas === D.t.id && !x.galat)) return toast("Tunggu sampai semua file selesai diunggah.", true); b.disabled = true; const n = await aman(async () => { await simpanProgres(); return rpc("tugas_kirim_sebagian", { p_id: D.t.id }); }); if (n) { toast(`${n} ${satuan(D.t)} dikirim untuk diperiksa. Lanjutkan sisanya.`); await tampil(true); } else b.disabled = false; },
  hapus: async (v) => { const f = D.t.berkas.find((x) => x.id === v); if (!await dialog({ judul: "Hapus file ini?", isi: `<p>${esc(f.nama)}${f.bentuk === "FILE" ? " akan dipindahkan ke Sampah di Google Drive." : " akan dihapus dari tugas ini."}</p>`, ok: "Hapus", kls: "m" })) return; ingatIsian(); if (await aman(async () => { await rpc("tugas_file_hapus", { p_file: v }); if (f.bentuk === "FILE") drive("buang", { id: v }).catch(() => {}); }, "File dihapus.")) tampil(true); },
  skux: () => { ingatIsian(); D.sku = null; lukisDetail(); document.getElementById("sku")?.focus(); }, skup: (v) => { ingatIsian(); D.sku = v; D.q = ""; lukisDetail(); },
  ulangi: (v) => { const x = S.unggah.find((y) => y.no === +v); if (x) { x.galat = null; x.p = 0; segarAntre(); pompa(); } }, lepas: (v) => { S.unggah = S.unggah.filter((y) => y.no !== +v); segarAntre(); },
  batalkan: async () => { const a = await dialog({ judul: "Batalkan tugas ini?", isi: `<p style="margin-bottom:14px">${esc(D.t.penerima_nama)} akan diberi tahu. Tugas dan filenya tetap tersimpan.</p><label class="lb" for="als">Alasan (boleh kosong)</label><input class="in" id="als">`, ok: "Batalkan tugas", kls: "m", baca: (d) => ({ a: d.querySelector("#als").value }) }); if (a && await aman(() => rpc("tugas_batal", { p_id: D.t.id, p_alasan: a.a }), "Tugas dibatalkan.")) ke("papan"); },
  pilih: (v) => { ingatP(); P.pilih = v; lukisPeriksa(); }, tanda: () => { ingatP(); P.tanda.has(P.pilih) ? P.tanda.delete(P.pilih) : P.tanda.add(P.pilih); lukisPeriksa(); }, tandax: () => { ingatP(); P.tanda.clear(); lukisPeriksa(); },
  setuju: (_, b) => nilai(true, b), kembalikan: (_, b) => nilai(false, b),
  jenis: (v) => { F.jenis = v; F.per = v === "FOTO_PRODUK" || v === "UPLOAD_FOTO"; F.bukti = v === "UPLOAD_PRODUK" ? ["FILE", "TAUTAN"] : ["FILE"]; lukisForm(); }, org: (v) => { F.orang = F.id ? [v] : F.orang.includes(v) ? F.orang.filter((x) => x !== v) : [...F.orang, v]; lukisForm(); }, prio: (v) => { F.prio = v; lukisForm(); }, bukti: (v) => { F.bukti = F.bukti.includes(v) ? F.bukti.filter((x) => x !== v) : [...F.bukti, v]; lukisForm(); }, cepat: (v) => { F.tgl = plus(hariIni(), +v); F.bln = null; lukisForm(); }, tgl: (v) => { F.tgl = v; F.bln = v.slice(0, 7); lukisForm(); },
  bln: (v) => { const [y, m] = (F.bln || F.tgl.slice(0, 7)).split("-").map(Number); F.bln = new Date(Date.UTC(y, m - 1 + +v, 1)).toISOString().slice(0, 7); lukisForm(); },
  hari: (v) => { v = +v; F.hari = F.hari.includes(v) ? F.hari.filter((x) => x !== v) : [...F.hari, v]; lukisForm(); }, tenggat: (v) => { F.tenggat = +v; lukisForm(); }, fx: (v) => { F.files.splice(+v, 1); lukisForm(); },
  push: async () => { if (await aman(nyalakan, "Notifikasi menyala di perangkat ini.")) tampil(true); },
  rbaru: () => { F = { ...kosongF(), jenis: "LAINNYA", ulang: "HARIAN", bukti: [], per: false }; ke("buat"); }, rubah: (v) => { const r = R.find((x) => x.id === v), i = r.isi; F = { ...kosongF(), rid: r.id, jenis: i.jenis, judul: i.judul, ins: i.instruksi || "", orang: i.penerima, target: i.target || "", per: !!i.per_sku, fmin: i.foto_min || 1, sku: (i.sku || []).map((kode) => ({ kode })), bukti: i.bukti || [], prio: i.prioritas || "BIASA", toko: i.toko || "", pem: i.pemeriksa === "BEBAS" ? "BEBAS" : [].concat(i.pemeriksa || r.dibuat_oleh), ulang: r.ulang, hari: r.hari, tenggat: r.tenggat_hari, jam: r.tenggat_jam.slice(0, 5) }; ke("buat"); },
  rhenti: async (v) => { const r = R.find((x) => x.id === v); if (await aman(() => rpc("tugas_rutin_simpan", { p: { id: v, aktif: !r.aktif } }), r.aktif ? "Tugas rutin dihentikan. Tugas yang sudah dibuat tetap ada." : "Tugas rutin aktif lagi.")) tampil(); },
  rb: (v) => { const [y, m] = bulan.split("-").map(Number); bulan = new Date(Date.UTC(y, m - 1 + +v, 1)).toISOString().slice(0, 7); tampil(); },
  xls: () => unduh(buatXlsx([{ nama: "Rekap", baris: [["Nama", "Tugas", "Selesai", "Tepat waktu", "Terlambat", "Masih berjalan", "Dikembalikan"], ...K.orang.map((o) => [o.nama, o.jumlah, o.selesai, o.tepat, o.terlambat, o.berjalan, +o.revisi])] }, { nama: "Tugas", baris: [["Nomor", "Tugas", "Jenis", "Toko", "Nama", "Deadline", "Dikirim", "Disetujui", "Status", "Dikembalikan", "Target", "Progres"], ...K.tugas.map((t) => ["T" + t.nomor, t.judul, JENIS[t.jenis][0], toko(t.toko), t.nama, wib(t.deadline), t.dikirim ? wib(t.dikirim) : "", t.selesai ? wib(t.selesai) : "", STATUS[t.status], t.revisi, t.target, t.target ? t.progres : ""])] }]), `Rekap tugas ${bulan}.xlsx`),
  ghub: async (_, b) => { b.disabled = true; const r = await aman(() => drive("hubungkan")); if (r?.url) location.href = r.url; else b.disabled = false; },
  gputus: async () => { if (await dialog({ judul: "Putuskan Google Drive?", isi: "<p>Karyawan tidak bisa mengunggah, dan file lama tidak bisa dibuka dari aplikasi sampai dihubungkan lagi. File di Drive tidak dihapus.</p>", ok: "Putuskan", kls: "m" }) && await aman(() => rpc("tugas_drive_putus"), "Google Drive diputuskan.")) tampil(); },
  salin: (v) => aman(() => navigator.clipboard.writeText(v), "Alamat disalin."), ij: (v) => { v = +v; A.ingat_jam = A.ingat_jam.includes(v) ? A.ingat_jam.filter((x) => x !== v) : [...A.ingat_jam, v]; lukisSetelan(); },
  ssimpan: async () => { if (await aman(() => rpc("tugas_setelan_simpan", { p: { susunan: A.susunan, ingat_jam: A.ingat_jam, periksa_jam: A.periksa_jam } }), "Pengaturan disimpan.")) tampil(); },
};
const ingatP = () => { const e = document.getElementById("pc"); if (e) P.cat = e.value; };
async function nilai(ok, b) {
  ingatP(); if (!ok && !P.tanda.size && !P.cat.trim()) { toast("Tulis dulu apa yang harus diperbaiki.", true); document.getElementById("pc").focus(); return; }
  b.disabled = true; const r = await aman(() => (P.bagi ? rpc("tugas_periksa_sebagian", { p_id: P.t.id, p_setuju: ok, p_ids: P.a.map((x) => x.id), p_ulang: [...P.tanda], p_catatan: P.cat }) : rpc("tugas_periksa", { p_id: P.t.id, p_setuju: ok, p_ulang: [...P.tanda], p_catatan: P.cat })), ok ? "Hasil disetujui." : `Dikembalikan ke ${P.t.penerima_nama}.`);
  if (!r) { b.disabled = false; return; } P.t = null; S.data = await rpc("tugas_daftar").catch(() => null); const n = S.data?.tugas.find(perluCek); ke(n ? "cek" : "papan");
}
$app.addEventListener("click", (e) => {
  const b = e.target.closest("[data-a]"); if (!b || b.disabled) return; const a = b.dataset.a, v = b.dataset.v;
  if (a === "ulang" && v) { F.ulang = v; F.hari = v === "BULANAN" ? [1] : []; if (v !== "SEKALI") F.files = []; lukisForm(); return; }
  AKSI[a]?.(v, b);
});
$app.addEventListener("submit", (e) => { e.preventDefault(); if (e.target.id === "fm") kirimForm(document.getElementById("kirimF")); });
let tSku;
$app.addEventListener("input", (e) => {
  const x = e.target, i = x.id;
  if (F && document.getElementById("fm")) { const m = { jd: "judul", ins: "ins", jam: "jam", tg: "target", fm1: "fmin" }[i]; if (m) { if (i !== "jam" || x.value) F[m] = x.value; lukisPrv(); } if (i === "tb") F.hari = [Math.min(Math.max(+x.value || 1, 1), 31)]; }
  // papan ketik HP sering menempel tanpa memberi tahu "paste": kenali dari isi yang bertambah sekaligus
  if (i === "url") { const n = x.value.length - (x._n || 0); x._n = x.value.length; if ((n > 8 || e.inputType === "insertFromPaste") && /^https?:\/\//i.test(x.value.trim()) && x.value.trim().split(/\s+/).every(tautanSah)) simpanTautan(); return; }
  if (i === "skf") F.qs = x.value; if (i === "skd") D.qs = x.value;
  if (i === "sku" || i === "skf" || i === "skd") { if (i === "sku") D.q = x.value; clearTimeout(tSku); tSku = setTimeout(async () => { const q = x.value, r = q.trim().length < 2 ? [] : await rpc("tugas_cari_sku", { p_q: q }).catch(() => []); const h = document.getElementById(i === "sku" ? "hsku" : "h-" + i); if (!h || q !== document.getElementById(i)?.value) return; if (i !== "sku") { h.innerHTML = q.trim().length < 2 ? "" : hasilSku(i, r, q); if (h.innerHTML) segarCentang(i); return; } h.innerHTML = r.length ? `<div class="hsl">${r.map((s) => `<button type="button" data-a="skup" data-v="${esc(s.kode)}"><b>${esc(s.kode)}</b><small>${esc(s.nama || "")}</small></button>`).join("")}</div>` : q.trim().length < 2 ? "" : '<p class="sub">SKU tidak ditemukan di Katalog.</p>'; }, 250); }
});
$app.addEventListener("keydown", (e) => { const i = e.target.id; if (e.key === "Enter" && i === "url") { e.preventDefault(); simpanTautan(); return; } if (e.key === "Enter" && (i === "skf" || i === "skd")) { e.preventDefault(); clearTimeout(tSku); AKSI.skuplus(i); } });
$app.addEventListener("paste", (e) => { const i = e.target.id;
  if (i === "url") { const v = (e.clipboardData?.getData("text") || "").trim(), x = e.target, kosong = /^(https?:\/\/)?$/i.test(x.value.trim()) || x.selectionEnd - x.selectionStart === x.value.length; if (kosong && v && v.split(/\s+/).every(tautanSah)) { e.preventDefault(); simpanTautan(v); } return; }
  if (i !== "skf" && i !== "skd") return; const a = pecahSku(e.clipboardData?.getData("text")); if (a.length > 1) { e.preventDefault(); clearTimeout(tSku); tambahSku(i, a); } });
$app.addEventListener("change", (e) => {
  const x = e.target, f = x.dataset?.f;
  // jeda sebentar supaya klik tombol yang menutup kotak ini tetap terbaca
  if (x.id === "url") { if (x.value.trim() && tautanSah(x.value.trim())) setTimeout(() => { if (x.isConnected && x.value.trim()) simpanTautan(); }, 400); return; }
  if (f) {
    const a = [...x.files]; x.value = ""; if (!a.length) return;
    if (f === "buat") { F.files.push(...a.slice(0, 30 - F.files.length)); lukisForm(); return; }
    ingatIsian(); antrekan(f === "ganti" ? a.slice(0, 1) : a, f === "panduan" ? { peran: "PANDUAN", grup_id: D.t.grup_id } : { peran: "HASIL", tugas_id: D.t.id, ...(f === "ganti" ? { ganti: x.dataset.v, sku: D.t.berkas.find((y) => y.id === x.dataset.v)?.sku || "" } : f === "sku" ? { sku: x.dataset.v } : D.sku ? { sku: D.sku } : {}) }, D.t.id); return;
  }
  if (x.dataset?.c) { const id = x.dataset.v, k = document.getElementById("h-" + id); for (const y of x.dataset.c === "semua" ? k.querySelectorAll('[data-c="satu"]:not(:disabled)') : [x]) { y.checked = x.checked; if (x.checked) Pil.add(y.value); else Pil.delete(y.value); } segarCentang(id); return; }
  if (x.id === "n") { ingatIsian(); lukisDetail(); } if (x.id === "tk") { F.toko = x.value; lukisPrv(); } if (x.name === "sus") A.susunan = x.value; if (x.id === "pj") A.periksa_jam = +x.value;
});
for (const ev of ["dragover", "dragleave", "drop"]) $app.addEventListener(ev, (e) => { const u = e.target.closest?.(".unggah"); if (!u) return; e.preventDefault(); u.classList.toggle("atas", ev === "dragover"); if (ev === "drop" && e.dataTransfer.files.length) { ingatIsian(); antrekan([...e.dataTransfer.files], { peran: "HASIL", tugas_id: D.t.id, ...(D.sku ? { sku: D.sku } : {}) }, D.t.id); } });
window.addEventListener("hashchange", () => { if (!["buat", "ubah"].includes(rute().h)) F = null; tampil(); });
// segarkan sendiri supaya yang mendesak tidak terlewat
const segar = () => { if (document.hidden || document.querySelector(".dlg") || !S.saya?.akses || !["papan", "saya", "cek", "notif"].includes(rute().h)) return; const l = S.data?.belum_dibaca || 0; tampil(true).then(() => { if ((S.data?.belum_dibaca || 0) > l && rute().h !== "notif") toast("Ada notifikasi baru."); }); };
setInterval(segar, 60000); document.addEventListener("visibilitychange", segar);

async function mulai() {
  const tengah = (j, p, b = "") => gambar(`<div class="tengah"><h1>${j}</h1><p>${p}</p>${b}</div>`);
  if (!DI_BM) return tengah("Tugas", "Buka halaman ini dari Business Manager.", '<a class="btn u" href="https://business-manager-tanscode.vercel.app/raksa/tugas/">Buka Business Manager</a>');
  const { data: { session } } = await sb.auth.getSession(); if (!session) return tengah("Tugas", "Silakan masuk Business Manager dulu.", '<a class="btn u" href="/login?next=/raksa/tugas/">Masuk</a>');
  try { S.saya = await rpc("tugas_saya"); } catch (e) { return tengah("Belum bisa dibuka", esc(e.message), '<button class="btn u" onclick="location.reload()">Coba lagi</button>'); }
  if (!S.saya.akses) return S.saya.perlu_2fa ? tengah("Verifikasi 2 langkah", "Akun Pemilik perlu kode verifikasi untuk membuka Tugas.", '<a class="btn u" href="/mfa?next=/raksa/tugas/">Verifikasi</a>') : tengah("Tugas", "Akun ini belum terdaftar di usaha mana pun. Hubungi Pemilik.");
  await tampil(); cekLangganan().then(() => { if (!langganan && ["saya", "notif"].includes(rute().h)) tampil(true); });
}
mulai();

// Robot SO — Stock Opname BigSeller (Business Manager). TERPISAH dari Robot 1 & Robot 2:
// file, folder, workflow (.github/workflows/robot-so.yml) dan catatan jalannya (tabel so_robot) sendiri.
// Bagian login / captcha / impor Penambahan-Pengurangan disalin dari robot/robot2.mjs (tidak diubah di sana).
//
// Aksi (kolom so_robot.aksi, dibuat oleh aplikasi SO lewat RPC):
//   UJI    baca stok SKU sesi dari BigSeller saja (tidak mengubah apa pun).
//   KUNCI  ambil stok (foto stok) SKU & SKU Gudang, lalu NOLKAN stok Tersedia SKU utama lewat Pengurangan Stok
//          → tidak ada pesanan baru; stok yang sudah teralokasi ke pesanan tetap (paket tetap bisa diproses).
//   KIRIM  setelah otorisasi: buat stok Tersedia SKU = hitungan (rak + gudang) dan stok SKU Gudang = hitungan gudang.
//          Target-based: selisih dihitung dari stok BigSeller SAAT INI + pergerakan Raksa yang belum terkirim, jadi
//          aman diulang. Penambahan memakai Harga Satuan = modal BigSeller saat dikunci (HPP rata-rata tidak rusak).
//          Lalu dibaca ulang dan dicek: Tersedia + belum-terkirim = hitungan.
//   BATAL  kembalikan stok yang tadi dinolkan (Penambahan sebesar nol_qty).
//
// Aman: memegang kunci "robot2" selama jalan (Robot 2 tidak bisa jalan bersamaan) dan menolak mengimpor bila masih ada
// batch Raksa-R2 / SO lama yang Pending di BigSeller.

import { chromium } from "playwright";
import XLSX from "xlsx";
import fs from "node:fs/promises";

const URL_SB = (() => { const v = (process.env.SUPABASE_URL || "").trim(); try { return new URL(v).origin; } catch { return v.replace(/\/+$/, ""); } })();
const KEY = process.env.SUPABASE_SERVICE_KEY || "";
const EMAIL = process.env.BIGSELLER_EMAIL || "";
const SANDI = process.env.BIGSELLER_PASSWORD || "";
const RUN_ID = (process.env.RUN_ID || "").trim();
const LOG_URL = process.env.GITHUB_RUN_URL || null;
const GUDANG_BS = process.env.BS_WAREHOUSE_ID || "24858"; // "Default Warehouse"
const BS_LOGIN = "https://www.bigseller.com/login.htm";
const BS_STOK = "https://www.bigseller.com/web/inventory/index.htm";
const BS_URL = {
  tambah: "https://www.bigseller.com/web/inventory/inout/list/in/index.htm",
  kurang: "https://www.bigseller.com/web/inventory/inout/list/out/index.htm",
};
const NAMA = { tambah: "Penambahan", kurang: "Pengurangan" };
const SESI_BUCKET = "robot-sesi";
const SESI_PATH = "bigseller-state.json";
const OLEH = "Robot SO (server)";
const USAHA = "fdd98c7e-d5a6-4ffa-b482-6d0d32f1bf49"; // Dunia Gelang (raksa_company)

const H = (extra = {}) => ({ apikey: KEY, Authorization: `Bearer ${KEY}`, ...extra });
class Gagal extends Error {}

// ------------------------------------------------------------------ catatan
const baris = [];
let simpanLog = Promise.resolve();
function log(...a) {
  const t = `${new Date(Date.now() + 7 * 3600e3).toISOString().slice(11, 19)} ${a.join(" ")}`;
  console.log(t);
  baris.push(t);
  if (RUN_ID) simpanLog = simpanLog.then(() => ubahRun({ log: baris.join("\n").slice(-20000) })).catch(() => {});
}

async function sb(path, opt = {}) {
  const r = await fetch(`${URL_SB}${path}`, { ...opt, headers: H(opt.headers) });
  if (!r.ok) throw new Error(`Supabase ${opt.method || "GET"} ${path.slice(0, 80)} → ${r.status} ${await r.text()}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}
const patch = (tabel, filter, isi) => sb(`/rest/v1/${tabel}?${filter}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(isi) });
const ubahRun = (isi) => patch("so_robot", `id=eq.${RUN_ID}`, isi);
const ubahSesi = (id, isi) => patch("so_sesi", `id=eq.${id}`, { ...isi, diubah: new Date().toISOString() });
const ubahItem = (id, isi) => patch("so_item", `id=eq.${id}`, isi);
const catatSesi = (sesi, aksi) => sb("/rest/v1/so_log", { method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ sesi_id: sesi, company_id: USAHA, oleh: OLEH, aksi }) }).catch(() => {});

async function unggah(path, isi, tipe, bucket) {
  const r = await fetch(`${URL_SB}/storage/v1/object/${bucket}/${path}`, { method: "POST", headers: H({ "Content-Type": tipe, "x-upsert": "true" }), body: isi });
  if (!r.ok) throw new Error(`Unggah ${path} gagal: ${r.status} ${await r.text()}`);
}
async function unduhSesi() {
  const r = await fetch(`${URL_SB}/storage/v1/object/${SESI_BUCKET}/${SESI_PATH}`, { headers: H() });
  return r.ok ? r.json() : null;
}
async function notif(judul, isi) {
  try {
    await fetch(`${URL_SB}/functions/v1/kirim-notif`, {
      method: "POST", headers: H({ "Content-Type": "application/json" }),
      body: JSON.stringify({ target: "admin", judul, isi, url: "/raksa/so/", tag: "robot-so" }),
    });
  } catch {}
}

// Pergerakan Raksa yang belum masuk BigSeller (net) per SKU — sama dengan private.so_tunda.
async function tundaRaksa(skus) {
  const set = new Set(skus.filter(Boolean));
  const out = {};
  if (!set.size) return out;
  const rows = await sb(`/rest/v1/dokumen?company_id=eq.${USAHA}&koleksi=eq.movements&dihapus=is.false` +
    `&data->>status=in.(SIAP_IMPOR,DIKIRIM_ROBOT,GAGAL_BIGSELLER)&select=data`) || [];
  for (const { data: m } of rows) {
    if (!m || !set.has(m.sku)) continue;
    out[m.sku] = (out[m.sku] || 0) + (m.arah === "TAMBAH" ? 1 : -1) * Number(m.qty || 0);
  }
  return out;
}

// ------------------------------------------------------------------ file impor (format sama dengan Robot 2)
function fileStok(part, rows) {
  const aoa = part === "tambah"
    ? [["*Nomor SKU (SKU atau GTIN Wajib Diisi)", "*GTIN (SKU atau GTIN Wajib Diisi)", "*Jumlah Penambahan Stok", "Harga Satuan", "Tanggal Produksi", "Tanggal Kedaluwarsa", "Nomor Seri"],
      ...rows.map((n) => [n.sku, "", n.qty, n.harga > 0 ? Number(n.harga) : "", "", "", ""])]
    : [["*Nomor SKU", "*Jumlah Pengurangan Stok", "Nomor Seri"], ...rows.map((n) => [n.sku, n.qty, ""])];
  const wb = XLSX.utils.book_new(), ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = (part === "tambah" ? [40, 34, 24, 14, 16, 18, 14] : [32, 26, 14]).map((w) => ({ wch: w }));
  XLSX.utils.book_append_sheet(wb, ws, "SKU");
  return XLSX.write(wb, { bookType: "xlsx", type: "buffer" });
}

// ------------------------------------------------------------------ BigSeller: login (salinan Robot 2, captcha lewat so_robot)
async function login(page) {
  log("Membuka halaman login BigSeller");
  await page.goto(BS_LOGIN, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(3000);
  if (!/login/i.test(page.url())) return;
  if (!EMAIL || !SANDI) throw new Gagal("Sesi BigSeller habis dan BIGSELLER_EMAIL / BIGSELLER_PASSWORD belum diisi di GitHub Secrets.");
  for (let coba = 1; coba <= 3; coba++) {
    await page.locator("input[name=account]").first().fill(EMAIL);
    await page.locator("input[name=password]").first().fill(SANDI);
    const setuju = page.locator(".el-checkbox:not(.is-checked) .el-checkbox__inner").first();
    if (await setuju.count()) await setuju.click().catch(() => {});
    const kodeInput = page.locator("input[name=picVerificationCode]").first();
    if (await kodeInput.count()) {
      const gambar = page.locator("xpath=(//input[@name='picVerificationCode']/ancestor::*[.//img][1]//img)[1]");
      const png = await gambar.screenshot().catch(() => null) || await page.screenshot({ clip: { x: 0, y: 0, width: 800, height: 600 } });
      await ubahRun({ captcha_img: "data:image/png;base64," + png.toString("base64"), captcha_jawab: null, captcha_minta: new Date().toISOString(), hasil: "Menunggu kode captcha BigSeller di aplikasi Stock Opname" });
      await notif("Robot SO butuh kode captcha", "Buka Stock Opname lalu ketik kode captcha BigSeller.");
      log(`Menunggu kode captcha diketik di aplikasi SO (percobaan ${coba})`);
      let jawab = null;
      for (let i = 0; i < 200 && !jawab; i++) {
        await page.waitForTimeout(3000);
        const r = await sb(`/rest/v1/so_robot?id=eq.${RUN_ID}&select=captcha_jawab`);
        jawab = r && r[0] && r[0].captcha_jawab;
      }
      if (!jawab) throw new Gagal("Tidak ada yang mengisi kode captcha BigSeller dalam 10 menit. Tidak ada stok yang diubah; jalankan lagi.");
      await ubahRun({ captcha_img: null, hasil: null });
      await kodeInput.fill(String(jawab).trim());
    }
    await page.locator("button:has-text('Log In'), button:has-text('Masuk'), button:has-text('Login')").first().click();
    await page.waitForTimeout(6000);
    if (!/login/i.test(page.url())) { log("Login berhasil"); return; }
    const teks = (await page.locator("body").innerText().catch(() => "")).slice(0, 2000);
    if (/otp|sms|kode verifikasi dikirim|verification code (has been )?sent/i.test(teks))
      throw new Gagal("BigSeller meminta OTP (SMS/email). Tidak ada stok yang diubah.");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForTimeout(3000);
  }
  throw new Gagal("Login BigSeller gagal 3 kali. Tidak ada stok yang diubah.");
}
async function tutupPopup(page) {
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Escape").catch(() => {});
    const n = await page.evaluate(() => {
      const terlihat = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none"; };
      let klik = 0;
      for (const w of [...document.querySelectorAll(".ant-modal-wrap, .el-dialog__wrapper, .el-message-box__wrapper, .ant-notification, .el-notification")].filter(terlihat)) {
        if (w.querySelector("textarea.noteText")) continue;
        const tutup = w.querySelector(".ant-modal-close, .el-dialog__headerbtn, .el-message-box__headerbtn, .ant-notification-notice-close, .el-notification__closeBtn");
        if (tutup && terlihat(tutup)) { tutup.click(); klik++; continue; }
        const tombol = [...w.querySelectorAll("button")].filter(terlihat).find((b) => /^(tutup|close|ok|oke|mengerti|saya mengerti|got it|lewati|skip|nanti|later|i know|saya tahu)$/i.test((b.innerText || "").trim()));
        if (tombol) { tombol.click(); klik++; }
      }
      for (const w of [...document.querySelectorAll("[class*='guide']")].filter(terlihat)) {
        const t = [...w.querySelectorAll("button, a, span")].filter(terlihat).filter((b) => b.children.length === 0)
          .find((b) => /^(×|x|tutup|close|ok|oke|mengerti|saya mengerti|saya tahu|tahu|got it|i know|lewati|skip|selesai|done|berikutnya|next)$/i.test((b.innerText || "").trim()));
        if (t) { t.click(); klik++; }
      }
      for (const m of [...document.querySelectorAll("[class*='guide_mask'], [class*='guide-mask'], [class*='guideMask']")].filter(terlihat)) { m.remove(); klik++; }
      return klik;
    }).catch(() => 0);
    if (!n) break;
    await page.waitForTimeout(800);
  }
}
async function buka(page, url) {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForTimeout(6000);
  if (/login/i.test(page.url())) { await login(page); await page.goto(url, { waitUntil: "domcontentloaded" }); await page.waitForTimeout(5000); }
  await tutupPopup(page);
}

// ------------------------------------------------------------------ BigSeller: baca stok (daftar stok, data yang sama dengan halaman Daftar Stok)
// Pencarian BigSeller tidak persis (fuzzy), jadi dicari per 20 SKU, semua halaman, lalu disaring sama persis.
async function bacaStok(page, skus) {
  const daftar = [...new Set(skus.filter(Boolean))];
  const hasil = {};
  if (!daftar.length) return hasil;
  if (!/inventory\/index/.test(page.url())) await buka(page, BS_STOK);
  // Pencarian BigSeller memisah kata dengan koma, jadi SKU yang mengandung koma (mis. RNT-HITAM-5,5-15) dihitung
  // lebih dari 1 kata. Batasi ±20 kata per pencarian, dan SKU yang tetap tidak ketemu dicari ulang satu per satu
  // (dulu RNT-SILVER-16/17 terlewat "tidak ada di BigSeller" karena satu kelompok dengan 10 SKU berkoma).
  const kelompok = [];
  for (let cur = [], n = 0, k = 0; k < daftar.length; k++) {
    const w = daftar[k].split(",").length;
    if (cur.length && n + w > 20) { kelompok.push(cur); cur = []; n = 0; }
    cur.push(daftar[k]); n += w;
    if (k === daftar.length - 1) kelompok.push(cur);
  }
  const sudahUlang = new Set();
  for (let i = 0; i < kelompok.length; i++) {
    const potong = kelompok[i];
    const r = await page.evaluate(async ({ cari, gudang }) => {
      const rows = [];
      for (let pn = 1; pn <= 40; pn++) {
        const b = new URLSearchParams({ pageNo: pn, pageSize: 500, searchType: "skuName", searchContent: cari, inquireType: 0, stockStatus: "", isGroup: "",
          orderBy: "", desc: "", fullCid: "", queryDistribution: 1, saleState: "", zoneId: "", openFlag: false, hideZeroInventorySku: 0, warehouseIds: gudang });
        const j = await fetch("/api/v1/inventory/pageList.json", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: b, credentials: "include" }).then((x) => x.json());
        if (!j || j.code !== 0 || !j.data) return { galat: (j && (j.msg || j.code)) || "tanpa jawaban" };
        const p = j.data.page;
        for (const x of p.rows || []) rows.push({ sku: x.sku, onhand: x.onhand, alokasi: x.allocated, tersedia: x.available, promo: x.promoReservedStock, modal: x.cost, grup: x.isGroup });
        if (pn >= (p.totalPage || 1)) break;
      }
      return { rows };
    }, { cari: potong.join(","), gudang: GUDANG_BS });
    if (r.galat) {
      if (/login|未登录|not log/i.test(String(r.galat))) { await buka(page, BS_STOK); i -= 1; continue; }
      throw new Gagal(`BigSeller menolak membaca daftar stok: ${r.galat}`);
    }
    const mau = new Set(potong.map((s) => s.toUpperCase()));
    for (const x of r.rows) if (mau.has(String(x.sku).toUpperCase())) hasil[String(x.sku).toUpperCase()] = { ...x, modal: Number(x.modal) || 0 };
    if (i === kelompok.length - 1) {
      const hilang = daftar.filter((sk) => !hasil[sk.toUpperCase()] && !sudahUlang.has(sk));
      if (hilang.length) {
        log(`${hilang.length} SKU belum ketemu di pencarian kelompok, dicari ulang satu per satu`);
        for (const sk of hilang) { sudahUlang.add(sk); kelompok.push([sk]); }
      }
    }
  }
  return hasil;
}

// ------------------------------------------------------------------ BigSeller: impor Penambahan/Pengurangan (salinan Robot 2)
async function bukaImpor(page, part) {
  for (let i = 1; ; i++) {
    try { await bukaImporSekali(page); return; } catch (e) {
      if (i >= 3) throw e;
      log(`Menu Impor & Perbarui belum muncul (percobaan ${i}), muat ulang halaman…`);
      await buka(page, BS_URL[part]);
    }
  }
}
async function bukaImporSekali(page) {
  await page.evaluate(() => {
    const b = document.evaluate("(//button[normalize-space()='Impor & Ekspor'])[1]", document, null, 9, null).singleNodeValue;
    if (!b) return;
    const t = b.closest(".ant-dropdown-trigger") || b;
    t.dispatchEvent(new MouseEvent("mouseenter"));
    let v = t.__vue__;
    for (let i = 0; v && i < 6; i++) { if (typeof v.setPopupVisible === "function") { v.setPopupVisible(true); return; } v = v.$parent; }
  });
  await page.locator("xpath=(//button[normalize-space()='Impor & Ekspor'])[1]").hover().catch(() => {});
  const item = page.locator("xpath=//li[contains(@class,'ant-dropdown-menu-item') and normalize-space()='Impor & Perbarui']").last();
  await item.waitFor({ state: "visible", timeout: 45000 });
  await item.click({ timeout: 45000 });
  await page.locator("xpath=//div[contains(@class,'ant-modal')]//textarea[contains(@class,'noteText')]").first().waitFor({ timeout: 45000 });
}
const teksJendela = (page) => page.evaluate(() => [...document.querySelectorAll(".ant-modal-wrap, .ant-message, .ant-notification, .el-message, .el-message-box__wrapper")]
  .filter((m) => { const r = m.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(m).display !== "none"; })
  .map((m) => (m.innerText || "").replace(/\s+/g, " ").trim()).filter(Boolean).join(" | ")).catch(() => "");
async function bacaHasil(page, n) {
  for (let i = 0; i < 160; i++) {
    await page.waitForTimeout(1500);
    const r = await page.evaluate((n) => {
      const ms = [...document.querySelectorAll(".ant-modal-wrap")].filter((m) => m.style.display !== "none" && /Berhasil/.test(m.innerText));
      const m = ms[ms.length - 1];
      if (!m) return null;
      const tx = m.innerText.replace(/\s+/g, " ");
      const b = /Berhasil\s*:?\s*(\d+)/.exec(tx), g = /Gagal\s*:?\s*(\d+)/.exec(tx);
      const B = b ? +b[1] : 0, G = g ? +g[1] : 0;
      if (B + G < n) return null;
      return { B, G, teks: tx.slice(0, 3000) };
    }, n).catch(() => null);
    if (r) return r;
  }
  return null;
}
const jsBaris = (tok) => `[...document.querySelectorAll('.list_items_out')].filter(x=>{const t=x.querySelector('.items_tit');return t&&t.textContent.indexOf(${JSON.stringify(tok)})>=0})`;

// Mengembalikan { ok, skuGagal:Set|null, belumKirim, pesan }.
async function kirimBagian(page, part, rows, tok) {
  const L = NAMA[part];
  log(`=== ${L} stok: ${rows.length} SKU (catatan ${tok}) ===`);
  const file = `/tmp/so_${part}_${tok}.xlsx`;
  await fs.writeFile(file, fileStok(part, rows));
  await buka(page, BS_URL[part]);
  await page.waitForSelector(".list_items_out, .ant-empty, [class*='empty']", { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const lama = await page.evaluate(() => [...document.querySelectorAll(".list_items_out .items_tit")]
    .map((t) => (t.textContent || "").match(/Raksa-R2-\d+-(tambah|kurang)|SO-\d{6}-\d+-[A-Za-z]+-\d+/)).filter(Boolean).map((m) => m[0])).catch(() => []);
  if (lama.length)
    return { ok: false, belumKirim: true, skuGagal: null, pesan: `${L}: TIDAK dikirim karena masih ada batch lama di Pending BigSeller (${[...new Set(lama)].join(", ")}). Selesaikan/hapus batch itu di BigSeller dulu.` };
  await bukaImpor(page, part);
  await page.locator("xpath=//div[contains(@class,'ant-modal')]//textarea[contains(@class,'noteText')]").first().fill(tok);
  await page.locator("xpath=//div[contains(@class,'ant-modal')]//input[@type='file']").first().setInputFiles(file);
  await page.waitForTimeout(2000);
  await page.locator("xpath=//div[contains(@class,'ant-modal')]//button[normalize-space()='Impor']").first().click();
  const h = await bacaHasil(page, rows.length);
  if (!h) return { ok: false, skuGagal: null, pesan: `Jendela hasil impor ${L} tidak selesai. ${await teksJendela(page)}`.slice(0, 600) };
  log(`Hasil impor ${L}: berhasil ${h.B}, gagal ${h.G}`);
  let skuGagal = null;
  if (h.G > 0) {
    const atas = h.teks.toUpperCase();
    skuGagal = new Set(rows.map((r) => r.sku).filter((s) => atas.includes(s.toUpperCase())));
    if (skuGagal.size !== h.G) {
      const nomor = [...new Set([...h.teks.matchAll(/Baris\s*(\d+)/gi)].map((m) => +m[1]))];
      const dariBaris = new Set(nomor.map((n) => rows[n - 2] && rows[n - 2].sku).filter(Boolean));
      skuGagal = nomor.length === h.G && dariBaris.size === h.G ? dariBaris : null;
    }
  }
  await page.locator("xpath=(//button[normalize-space()='Tutup'])[last()]").click().catch(() => {});
  if (h.B === 0) return { ok: false, skuGagal: new Set(rows.map((r) => r.sku)), belumKirim: true, pesan: `Semua ${L} ditolak BigSeller. ${h.teks.slice(0, 400)}` };
  if (h.G > 0 && !skuGagal)
    return { ok: false, skuGagal: null, pesan: `${L}: ${h.G} baris ditolak tapi SKU-nya tidak terbaca, batch "${tok}" TIDAK dikonfirmasi (masih Pending di BigSeller). ${h.teks.slice(0, 300)}` };

  await buka(page, BS_URL[part]);
  let klik = "BARIS:0";
  for (let j = 0; j < 20 && klik.startsWith("BARIS:"); j++) {
    await page.waitForTimeout(3000);
    klik = await page.evaluate(`(()=>{const rows=${jsBaris(tok)};if(rows.length!==1)return 'BARIS:'+rows.length;const ic=rows[0].querySelector('.item_action .bsicon_inbound, .item_action .bsicon_outbound');if(!ic)return 'IKON-TIDAK-ADA';ic.click();return 'KLIK'})()`);
  }
  let pesanKonf = "";
  if (klik === "KLIK") {
    await page.waitForTimeout(1500);
    await page.evaluate(() => { const bs = [...document.querySelectorAll(".ant-modal-wrap button, .ant-modal-confirm button")].filter((b) => b.textContent.trim() === "Konfirmasi" && b.getBoundingClientRect().width > 0); if (bs.length) bs[bs.length - 1].click(); });
    await page.waitForTimeout(2500);
    pesanKonf = await teksJendela(page);
  }
  // Batch besar (ratusan SKU) diproses BigSeller beberapa puluh detik setelah Konfirmasi: tunggu sampai hilang dari Pending
  // (maks. ±3 menit) sebelum menyimpulkan gagal. Dulu hanya ditunggu ±6 detik → dilaporkan gagal padahal masuk.
  let sisa = -1;
  for (let j = 0; j < 18; j++) {
    await page.waitForTimeout(j === 0 ? 3000 : 10000);
    await buka(page, BS_URL[part]);
    await page.waitForSelector(".list_items_out, .ant-empty, [class*='empty']", { timeout: 20000 }).catch(() => {});
    sisa = await page.evaluate(`${jsBaris(tok)}.length`).catch(() => -1);
    if (sisa === 0) break;
    if (j === 5 && klik === "KLIK") { // belum hilang setelah ±1 menit: coba klik Konfirmasi sekali lagi
      log(`${L}: batch masih di Pending, klik Konfirmasi sekali lagi`);
      const k2 = await page.evaluate(`(()=>{const rows=${jsBaris(tok)};if(rows.length!==1)return 'BARIS:'+rows.length;const ic=rows[0].querySelector('.item_action .bsicon_inbound, .item_action .bsicon_outbound');if(!ic)return 'IKON-TIDAK-ADA';ic.click();return 'KLIK'})()`).catch(() => "ERR");
      if (k2 === "KLIK") { await page.waitForTimeout(1500); await page.evaluate(() => { const bs = [...document.querySelectorAll(".ant-modal-wrap button, .ant-modal-confirm button")].filter((b) => b.textContent.trim() === "Konfirmasi" && b.getBoundingClientRect().width > 0); if (bs.length) bs[bs.length - 1].click(); }); }
    }
  }
  if (sisa === 0) log(`${L}: batch "${tok}" sudah dikonfirmasi`);
  if (sisa !== 0)
    return { ok: false, tidakPasti: true, skuGagal: null, pesan: `${L}: impor berhasil tapi konfirmasi belum terlihat selesai (klik=${klik}). Batch "${tok}" masih Pending di BigSeller. ${pesanKonf.slice(0, 300)}` };
  return { ok: true, skuGagal: skuGagal || new Set(), pesan: h.G ? `${L}: ${h.B} SKU masuk, ${h.G} ditolak (${[...skuGagal].join(", ")}). ${h.teks.slice(0, 200)}` : `${L}: ${h.B} SKU masuk` };
}

// ------------------------------------------------------------------ aksi
const stampNow = () => { const t = new Date(Date.now() + 7 * 3600e3).toISOString(); return t.slice(2, 10).replace(/-/g, "") + t.slice(11, 16).replace(":", ""); };
const tokSO = (sesi, jenis) => `${sesi.nomor}-${jenis}-${stampNow()}`;

async function aksiUji(page, sesi, items) {
  const stok = await bacaStok(page, items.flatMap((i) => [i.sku, i.sku_gudang]));
  let ada = 0;
  for (const it of items) {
    const x = stok[it.sku.toUpperCase()], g = it.sku_gudang ? stok[it.sku_gudang.toUpperCase()] : null;
    if (x) ada++;
    log(`${it.sku}: ${x ? `on hand ${x.onhand}, teralokasi ${x.alokasi}, tersedia ${x.tersedia}${x.grup ? " (SKU KOMBINASI)" : ""}` : "TIDAK ADA di BigSeller"}` +
      (it.sku_gudang ? ` | ${it.sku_gudang}: ${g ? `tersedia ${g.tersedia}` : "TIDAK ADA"}` : ""));
    await ubahItem(it.id, { ada_di_bs: !!x && !x.grup, g_ada_di_bs: it.sku_gudang ? !!g : null });
  }
  return { ok: true, hasil: `Uji baca stok: ${ada}/${items.length} SKU ditemukan di BigSeller. Tidak ada yang diubah.` };
}

async function aksiKunci(page, sesi, items) {
  const target = items.filter((i) => !i.nol_ok);
  const stok = await bacaStok(page, target.flatMap((i) => [i.sku, i.sku_gudang]));
  const tunda = await tundaRaksa(target.flatMap((i) => [i.sku, i.sku_gudang]));
  const kurang = [];
  const sekarang = new Date().toISOString();
  for (const it of target) {
    const x = stok[it.sku.toUpperCase()], g = it.sku_gudang ? stok[it.sku_gudang.toUpperCase()] : null;
    if (!x || x.grup) {
      await ubahItem(it.id, { ada_di_bs: false, nol_ok: false, nol_pesan: !x ? "SKU tidak ada di BigSeller" : "SKU kombinasi tidak bisa di-SO (hitung komponennya)" });
      log(`${it.sku}: ${!x ? "tidak ada di BigSeller" : "SKU kombinasi"} — dilewati`);
      it._lewat = true;
      continue;
    }
    if (it.sku_gudang && !g) log(`${it.sku_gudang}: SKU Gudang tidak ada di BigSeller (hitungan gudang tetap dicatat, tapi tidak dikirim)`);
    it._snap = x;
    // Sudah pernah difoto di sesi ini (kunci ulang setelah gagal/pending): foto stok sebelum SO TIDAK ditimpa,
    // karena stok BigSeller sekarang bisa sudah (sebagian) dinolkan oleh kunci sebelumnya.
    if (it.snap_pada) {
      const sudahNol = Math.max(0, (it.snap_tersedia || 0) - x.tersedia);
      it._prevNol = sudahNol;
      await ubahItem(it.id, { ada_di_bs: true, g_ada_di_bs: it.sku_gudang ? !!g : null, nol_pesan: null });
      if (x.tersedia > 0) kurang.push({ sku: it.sku, qty: x.tersedia, item: it });
      else { await ubahItem(it.id, { nol_ok: true, nol_qty: sudahNol }); it.nol_ok = true; }
      log(`${it.sku}: kunci ulang — foto awal tetap (tersedia ${it.snap_tersedia}), sekarang tersedia ${x.tersedia}, sudah dinolkan ${sudahNol}`);
      continue;
    }
    await ubahItem(it.id, {
      snap_pada: sekarang, snap_onhand: x.onhand, snap_alokasi: x.alokasi, snap_tersedia: x.tersedia, snap_promo: x.promo, snap_modal: x.modal,
      snap_g_onhand: g ? g.onhand : null, snap_g_tersedia: g ? g.tersedia : null, snap_g_modal: g ? g.modal : null,
      snap_tunda: tunda[it.sku] || 0, snap_g_tunda: it.sku_gudang ? (tunda[it.sku_gudang] || 0) : 0,
      ada_di_bs: true, g_ada_di_bs: it.sku_gudang ? !!g : null, nol_pesan: null,
    });
    if (x.tersedia > 0) kurang.push({ sku: it.sku, qty: x.tersedia, item: it });
    else { await ubahItem(it.id, { nol_ok: true, nol_qty: 0 }); it.nol_ok = true; }
    log(`${it.sku}: on hand ${x.onhand}, teralokasi ${x.alokasi}, tersedia ${x.tersedia}${g ? ` | ${it.sku_gudang}: ${g.tersedia}` : ""}`);
  }
  let pesan = [];
  if (kurang.length) {
    const h = await kirimBagian(page, "kurang", kurang.map(({ sku, qty }) => ({ sku, qty })), tokSO(sesi, "nol"));
    log(h.pesan);
    pesan.push(h.pesan);
    if (h.ok || (!h.belumKirim && h.skuGagal) || h.tidakPasti) {
      // baca ulang: yang Tersedia-nya sudah 0 dianggap terkunci
      const baru = await bacaStok(page, kurang.map((k) => k.sku));
      for (const k of kurang) {
        const b = baru[k.sku.toUpperCase()];
        const gagal = h.skuGagal && h.skuGagal.has(k.sku);
        const pv = k.item._prevNol || 0;
        if (!gagal && b && b.tersedia <= 0) { await ubahItem(k.item.id, { nol_ok: true, nol_qty: pv + k.qty }); k.item.nol_ok = true; }
        else await ubahItem(k.item.id, { nol_ok: false, nol_qty: pv + (gagal ? 0 : k.qty - Math.max(0, b ? b.tersedia : 0)),
          nol_pesan: gagal ? "Pengurangan ditolak BigSeller" : `Tersedia belum 0 (${b ? b.tersedia : "?"}); kunci lagi` });
      }
    } else if (!h.belumKirim) {
      // tidak pasti (mis. konfirmasi gagal): tandai supaya Owner cek BigSeller
      for (const k of kurang) await ubahItem(k.item.id, { nol_ok: false, nol_pesan: "Belum pasti — cek Pending Pengurangan di BigSeller" });
      return { ok: false, hasil: pesan.join(" | ") };
    } else return { ok: false, hasil: pesan.join(" | ") };
  }
  const terkunci = target.filter((i) => i.nol_ok).length, lewat = target.filter((i) => i._lewat).length;
  return { ok: terkunci + lewat === target.length, hasil: `${terkunci} SKU terkunci (Tersedia dinolkan)${lewat ? `, ${lewat} dilewati` : ""}. ${pesan.join(" | ")}`.trim() };
}

async function aksiKirim(page, sesi, items) {
  const ok = items.filter((i) => i.nol_ok && i.hitung_ke > 0);
  const skus = ok.flatMap((i) => [i.sku, i.g_ada_di_bs ? i.sku_gudang : null]);
  const stok = await bacaStok(page, skus);
  const tunda = await tundaRaksa(skus);
  const tambah = [], kurang = [];
  for (const it of ok) {
    const x = stok[it.sku.toUpperCase()];
    if (!x) { log(`${it.sku}: tidak terbaca di BigSeller, dilewati`); continue; }
    const C = (it.hitung_rak || 0) + (it.hitung_gudang || 0);
    const dX = C - (x.tersedia + (tunda[it.sku] || 0));
    it._dX = dX; it._alokasi = x.alokasi;
    if (dX > 0) tambah.push({ sku: it.sku, qty: dX, harga: it.snap_modal || x.modal });
    if (dX < 0) kurang.push({ sku: it.sku, qty: -dX });
    if (it.sku_gudang && it.g_ada_di_bs) {
      const g = stok[it.sku_gudang.toUpperCase()];
      if (g) {
        const dG = (it.hitung_gudang || 0) - (g.tersedia + (tunda[it.sku_gudang] || 0));
        it._dG = dG;
        if (dG > 0) tambah.push({ sku: it.sku_gudang, qty: dG, harga: it.snap_g_modal || g.modal });
        if (dG < 0) kurang.push({ sku: it.sku_gudang, qty: -dG });
      }
    }
    log(`${it.sku}: hitung ${C} (rak ${it.hitung_rak}${it.sku_gudang ? ` + gudang ${it.hitung_gudang}` : ""}), BigSeller tersedia ${x.tersedia}` +
      `${tunda[it.sku] ? `, Raksa belum terkirim ${tunda[it.sku]}` : ""} → ${dX >= 0 ? "+" : ""}${dX}` + (it._dG !== undefined ? ` | gudang → ${it._dG >= 0 ? "+" : ""}${it._dG}` : ""));
  }
  const pesan = [];
  let aman = true;
  for (const [part, rows] of [["tambah", tambah], ["kurang", kurang]]) {
    if (!rows.length) continue;
    const h = await kirimBagian(page, part, rows, tokSO(sesi, part));
    log(h.pesan); pesan.push(h.pesan);
    if (!h.ok) { aman = false; if (h.belumKirim) break; }
  }
  // cek akhir (selalu, walau ada yang gagal — target-based, jadi kirim ulang aman)
  await page.waitForTimeout(3000);
  const akhir = await bacaStok(page, skus);
  const tundaAkhir = await tundaRaksa(skus);
  let cocok = 0;
  for (const it of ok) {
    const x = akhir[it.sku.toUpperCase()];
    const C = (it.hitung_rak || 0) + (it.hitung_gudang || 0);
    const g = it.sku_gudang && it.g_ada_di_bs ? akhir[it.sku_gudang.toUpperCase()] : null;
    // pesanan baru yang masuk sesudah stok diisi menambah Teralokasi & mengurangi Tersedia: tidak dihitung selisih
    const okX = !!x && x.tersedia + Math.max(0, x.alokasi - (it._alokasi ?? x.alokasi)) + (tundaAkhir[it.sku] || 0) === C;
    const okG = !(it.sku_gudang && it.g_ada_di_bs) || (!!g && g.tersedia + (tundaAkhir[it.sku_gudang] || 0) === (it.hitung_gudang || 0));
    const isi = {
      kirim_delta: it._dX ?? null, kirim_g_delta: it._dG ?? null,
      akhir_tersedia: x ? x.tersedia : null, akhir_g: g ? g.tersedia : null,
      akhir_tunda: tundaAkhir[it.sku] || 0, akhir_g_tunda: it.sku_gudang ? (tundaAkhir[it.sku_gudang] || 0) : 0,
      cek_ok: okX && okG,
      cek_pesan: okX && okG ? null : [!okX ? `SKU: BigSeller ${x ? x.tersedia : "?"}${tundaAkhir[it.sku] ? ` + Raksa ${tundaAkhir[it.sku]}` : ""} ≠ hitung ${C}` : "",
        !okG ? `Gudang: BigSeller ${g ? g.tersedia : "?"} ≠ hitung ${it.hitung_gudang}` : ""].filter(Boolean).join("; "),
    };
    if (isi.cek_ok) cocok++;
    await ubahItem(it.id, isi);
  }
  log(`Cek akhir: ${cocok}/${ok.length} SKU cocok dengan hitungan`);
  // Penentu akhir = stok BigSeller yang dibaca ulang. Semua cocok → berhasil walau konfirmasi tadi lambat terbaca.
  if (cocok === ok.length && !aman) log("Semua SKU sudah sesuai hitungan di BigSeller → dianggap berhasil (konfirmasi tadi hanya lambat).");
  return { ok: cocok === ok.length, hasil: `${cocok}/${ok.length} SKU cocok.${cocok === ok.length ? " Stok BigSeller sudah sama dengan hitungan." : ""} ${pesan.join(" | ")}`.trim() };
}

async function aksiBatal(page, sesi, items) {
  const balik = items.filter((i) => i.nol_qty > 0);
  if (!balik.length) return { ok: true, hasil: "Tidak ada stok yang perlu dikembalikan." };
  const h = await kirimBagian(page, "tambah", balik.map((i) => ({ sku: i.sku, qty: i.nol_qty, harga: i.snap_modal })), tokSO(sesi, "batal"));
  log(h.pesan);
  if (!h.ok && (h.belumKirim || !h.skuGagal)) return { ok: false, hasil: h.pesan };
  for (const it of balik) if (!(h.skuGagal && h.skuGagal.has(it.sku))) await ubahItem(it.id, { nol_qty: 0, nol_ok: false });
  return { ok: !(h.skuGagal && h.skuGagal.size), hasil: `Stok dikembalikan. ${h.pesan}` };
}

// ------------------------------------------------------------------ utama
async function main() {
  if (!URL_SB || !KEY) throw new Error("SUPABASE_URL / SUPABASE_SERVICE_KEY belum diisi di GitHub Secrets.");
  if (!RUN_ID) throw new Error("run_id kosong (robot SO hanya dijalankan dari aplikasi Stock Opname).");
  const run = (await sb(`/rest/v1/so_robot?id=eq.${RUN_ID}&select=*`))?.[0];
  if (!run) throw new Error(`Permintaan robot ${RUN_ID} tidak ditemukan.`);
  if (run.status !== "ANTRE") { console.log(`Permintaan ${RUN_ID} sudah ${run.status}, tidak dijalankan lagi.`); return; }
  const sesi = (await sb(`/rest/v1/so_sesi?id=eq.${run.sesi_id}&select=*`))[0];
  const items = (await sb(`/rest/v1/so_item?sesi_id=eq.${sesi.id}&select=*&order=sku`)) || [];
  await ubahRun({ status: "BERJALAN", mulai: new Date().toISOString(), log_url: LOG_URL });
  log(`Robot SO mulai: ${run.aksi} ${sesi.nomor} (${items.length} SKU)`);

  // Kunci bersama Robot 2 (impor stok tidak boleh bersamaan).
  let r, pegang = false;
  if (run.aksi !== "UJI") {
    const k = await sb("/rest/v1/kunci?nama=eq.robot2&select=*");
    if (k && k[0] && k[0].sampai && new Date(k[0].sampai) > new Date() && k[0].dipegang_oleh !== OLEH)
      r = { ok: false, error: true, hasil: `Robot 2 sedang jalan (${k[0].dipegang_oleh || "?"}). Tidak ada stok yang diubah; coba lagi beberapa menit lagi.` };
    else pegang = true;
  }
  if (pegang) await sb("/rest/v1/kunci?on_conflict=nama", { method: "POST", headers: { "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify({ nama: "robot2", dipegang_oleh: OLEH, user_id: null, sejak: new Date().toISOString(), sampai: new Date(Date.now() + 40 * 60e3).toISOString() }) });

  if (!r) {
  const browser = await chromium.launch({ headless: true });
  const sesiBs = await unduhSesi().catch(() => null);
  const context = await browser.newContext({
    locale: "id-ID", timezoneId: "Asia/Jakarta", acceptDownloads: true, viewport: { width: 1440, height: 900 },
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36",
    ...(sesiBs ? { storageState: sesiBs } : {}),
  });
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  try {
    if (!sesiBs) await login(page);
    await buka(page, BS_STOK);
    if (run.aksi === "UJI") r = await aksiUji(page, sesi, items);
    else if (run.aksi === "KUNCI") r = await aksiKunci(page, sesi, items);
    else if (run.aksi === "KIRIM") r = await aksiKirim(page, sesi, items);
    else if (run.aksi === "BATAL") r = await aksiBatal(page, sesi, items);
    await unggah(SESI_PATH, JSON.stringify(await context.storageState()), "application/json", SESI_BUCKET).catch(() => {});
  } catch (e) {
    await page.screenshot({ path: "gagal.png", fullPage: true }).catch(() => {});
    r = { ok: false, hasil: e instanceof Gagal ? e.message : `Robot berhenti: ${String(e.message || e).slice(0, 300)}`, error: true };
    console.error(e);
    process.exitCode = 1;
  } finally {
    await browser.close().catch(() => {});
    if (pegang)
      await sb("/rest/v1/kunci?nama=eq.robot2&dipegang_oleh=eq." + encodeURIComponent(OLEH), { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dipegang_oleh: null, user_id: null, sejak: null, sampai: null }) }).catch(() => {});
  }
  }

  // status sesi
  const fresh = (await sb(`/rest/v1/so_item?sesi_id=eq.${sesi.id}&select=nol_ok,nol_qty`)) || [];
  const adaKunci = fresh.some((i) => i.nol_ok);
  const s = {};
  if (run.aksi === "KUNCI") Object.assign(s, { status: adaKunci ? "MENGHITUNG" : "DRAF", dikunci_pada: sesi.dikunci_pada || (adaKunci ? new Date().toISOString() : null) });
  if (run.aksi === "KIRIM") Object.assign(s, { status: r.ok ? "SELESAI" : "PERLU_CEK", selesai_pada: r.ok ? new Date().toISOString() : null });
  if (run.aksi === "BATAL") Object.assign(s, r.ok ? { status: "BATAL", selesai_pada: new Date().toISOString() } : { status: adaKunci ? "MENGHITUNG" : "DRAF" });
  s.galat = r.ok ? null : r.hasil.slice(0, 1500);
  await ubahSesi(sesi.id, s).catch(() => {});
  await catatSesi(sesi.id, `${OLEH}: ${run.aksi} ${r.ok ? "berhasil" : "perlu dicek"} — ${r.hasil.slice(0, 300)}`);
  log(r.hasil);
  await simpanLog;
  await ubahRun({ status: r.ok && !r.error ? "BERHASIL" : "GAGAL", selesai: new Date().toISOString(), hasil: r.hasil.slice(0, 1500), captcha_img: null, log: baris.join("\n").slice(-20000) }).catch(() => {});
  if (!r.ok && run.aksi !== "UJI") await notif(`Stock Opname ${sesi.nomor}: perlu dicek`, r.hasil.slice(0, 300));
}

main().catch(async (e) => {
  console.error(e);
  if (RUN_ID) await ubahRun({ status: "GAGAL", selesai: new Date().toISOString(), hasil: String(e.message || e).slice(0, 1500) }).catch(() => {});
  process.exit(1);
});

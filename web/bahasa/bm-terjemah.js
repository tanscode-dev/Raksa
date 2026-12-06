/* Business Manager — penerjemah layar bersama (EN / 中文 + pinyin) untuk semua aplikasi:
   BM, PayrollKu, Seller, Raksa, Invoice, Stock Opname & Hitung.
   Bahasa dari cookie "bm-lang" (id = tidak melakukan apa pun). Kamus: bm-kamus.json di folder yang sama
   { "teks Indonesia": ["English", "中文", "pīn yīn per hanzi"] }; kunci boleh berisi {0} {1} … untuk angka/nama.
   Teks asli tidak diganti node-nya (aman untuk React): nilai teks diubah di tempat; pinyin = <span> di sebelahnya. */
(function () {
  "use strict";
  if (window.__BMTRJ) return; window.__BMTRJ = 1;
  var d = document, h = d.documentElement;
  // kamus diambil dari folder yang sama dengan skrip ini (mis. /raksa/bahasa/), versi ikut ?v= skrip
  var SRC = (d.currentScript && d.currentScript.src) || "/raksa/bahasa/bm-terjemah.js";
  var KAMUS_URL = SRC.replace(/bm-terjemah\.js(\?.*)?$/, "bm-kamus.json$1");
  function kue(n) { var m = d.cookie.match(new RegExp("(?:^|; )" + n + "=([^;]*)")); return m ? decodeURIComponent(m[1]) : null; }
  var LANG = kue("bm-lang");
  if (LANG !== "en" && LANG !== "zh") return;
  var ZH = LANG === "zh";
  // Sembunyikan halaman sebentar sampai terjemahan pertama selesai (maks. 2,5 detik) supaya tidak berkedip Indonesia → terjemahan.
  h.classList.add("bm-trj-tunggu");
  var gaya = d.createElement("style");
  gaya.textContent = "html.bm-trj-tunggu body{visibility:hidden!important}" +
    "span[data-bm-py]{line-height:2.05}span[data-bm-py] ruby{ruby-position:over;ruby-align:center}" +
    "span[data-bm-py] rt{font-size:.52em;line-height:1;font-weight:400;letter-spacing:0;opacity:.72;text-transform:none}" +
    "html[data-pinyin='0'] span[data-bm-py] rt{display:none}";
  (d.head || h).appendChild(gaya);
  function tampil() { h.classList.remove("bm-trj-tunggu"); }
  setTimeout(tampil, 2500);
  var BELUM = new Set(); // teks Indonesia yang belum ada di kamus (BMTerjemah.belum())
  function pakaiPy() { return h.getAttribute("data-pinyin") !== "0"; }
  var PERSIS = Object.create(null), POLA = [], SIAP = false;

  function norm(s) { return String(s).replace(/[\s ]+/g, " ").trim(); }
  function regexAman(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  function muat(k) {
    for (var id in k) {
      var v = k[id]; if (!v) continue;
      if (/\{\d\}/.test(id)) {
        var bag = id.split(/\{(\d)\}/), re = "^", urut = [];
        for (var i = 0; i < bag.length; i++) { if (i % 2) { re += "(.+?)"; urut.push(+bag[i]); } else re += regexAman(String(bag[i]).replace(/[\s\u00a0]+/g, " ")).replace(/ /g, "\\s+"); }
        POLA.push({ re: new RegExp(re + "$"), urut: urut, v: v, awal: norm(bag[0]).slice(0, 3) });
      } else PERSIS[norm(id)] = v;
    }
    POLA.sort(function (a, b) { return b.re.source.length - a.re.source.length; });
  }
  function cari(teks) {
    var n = norm(teks);
    if (n.length < 2 || !/[A-Za-z]/.test(n)) return null;
    var v = PERSIS[n];
    if (v) return { v: v, a: [] };
    // tanda baca di akhir (":", "…", "*") tetap dipakai
    var m = n.match(/^(.*?)(\s*[:…*]+)$/);
    if (m && PERSIS[m[1]]) return { v: PERSIS[m[1]], a: [], ekor: m[2] };
    for (var i = 0; i < POLA.length; i++) {
      var p = POLA[i];
      if (p.awal && n.slice(0, p.awal.length) !== p.awal) continue;
      var x = n.match(p.re);
      // pola yang diawali {n} (mis. "{0} karyawan") hanya untuk angka, supaya "Data karyawan" tidak ikut tertangkap
      if (x && !p.awal && p.urut.length === 1 && !/\d/.test(x[1]) && n.length - x[1].length < 25) continue;
      if (x) { var a = []; for (var j = 0; j < p.urut.length; j++) a[p.urut[j]] = x[j + 1].trim(); return { v: p.v, a: a }; }
    }
    return null;
  }
  // argumen berupa daftar ("Lihat gaji, Unduh data" / "A · B" / "Raksa: Karyawan") diterjemahkan per bagian bila semua bagiannya dikenal
  function tArg(x, d) {
    var r = cari(x); if (r) return ZH ? isi(r.v[1], r.a) : isi(r.v[0], r.a);
    if ((d || 0) > 3) return null;
    var SEP = [" · ", ", ", ": "];
    for (var s = 0; s < SEP.length; s++) {
      var bag = x.split(SEP[s]); if (bag.length < 2) continue;
      var hasil = [], ok = true;
      for (var b = 0; b < bag.length && ok; b++) { var y = bag[b].trim(); if (!/[A-Za-z]{2}/.test(y) || !KATA_ID.test(y)) { var z = cari(y); hasil.push(z ? (ZH ? isi(z.v[1], z.a) : isi(z.v[0], z.a)) : y); continue; } var tr = tArg(y, (d || 0) + 1); if (tr == null) ok = false; else hasil.push(tr); }
      if (ok) return hasil.join(ZH ? (SEP[s] === ", " ? "、" : SEP[s] === ": " ? "：" : SEP[s]) : SEP[s]);
    }
    return null;
  }
  function isi(t, a) { return String(t).replace(/\{(\d)\}/g, function (_, i) { var x = a[+i]; if (x == null) return ""; var r = tArg(x); return r != null ? r : x; }); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function rubi(hanzi, py) {
    var suku = py ? String(py).trim().split(/\s+/) : [], i = 0, out = "", buf = "";
    Array.from(String(hanzi)).forEach(function (ch) {
      if (/\p{Script=Han}/u.test(ch) && i < suku.length) { if (buf) { out += esc(buf); buf = ""; } out += "<ruby>" + esc(ch) + "<rt>" + esc(suku[i++]) + "</rt></ruby>"; }
      else buf += ch;
    });
    return out + esc(buf);
  }
  // pinyin argumen ({0}) yang juga diterjemahkan
  function pyIsi(r) {
    if (!r.a.length) return r.v[2] || "";
    var bag = String(r.v[1]).split(/\{(\d)\}/), py = String(r.v[2] || "").trim().split(/\s+/), k = 0, out = [];
    for (var i = 0; i < bag.length; i++) {
      if (i % 2) { var x = r.a[+bag[i]], t = x != null ? cari(x) : null; if (t && t.v[2]) out.push(t.v[2]); }
      else { var n = (bag[i].match(/\p{Script=Han}/gu) || []).length; out.push(py.slice(k, k + n).join(" ")); k += n; }
    }
    return out.join(" ").replace(/\s+/g, " ").trim();
  }

  var LEWAT = /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|CODE|PRE|KBD|SAMP|RT|RP|TITLE)$/;
  function boleh(el) {
    for (var e = el; e && e !== h; e = e.parentElement) {
      if (LEWAT.test(e.tagName)) return false;
      if (e.isContentEditable || e.hasAttribute("data-bm-py") || e.getAttribute("translate") === "no" || (e.classList && (e.classList.contains("notranslate") || e.classList.contains("bm-py")))) return false;
    }
    return true;
  }
  var KATA_ID = /\b(yang|dan|untuk|tidak|belum|sudah|dengan|dari|ini|bisa|akan|perlu|ada|anda|kasus|barang|stok|pesanan|denda|gudang|rak|hari|bulan|baris|karyawan|gaji|harga|toko|simpan|hapus|ubah|tambah|batal|pilih|lihat|buka|kirim|masuk|tanggal|jumlah|semua|baru|kembali|sedang|menunggu|memuat|selesai|retur|rusak|lagi|lalu|per|oleh|pada|tanpa)\b/i;
  function catat(t) { var n = norm(t); if (n.length > 2 && n.length < 400 && BELUM.size < 3000 && KATA_ID.test(n)) BELUM.add(n); }
  var STATUS = new WeakMap(); // node teks → { asli, set, py }
  function bersihPy(node) { var s = STATUS.get(node); if (s && s.py && s.py.parentNode) s.py.parentNode.removeChild(s.py); if (s) s.py = null; }
  function teks(node, paksa, asliPaksa) {
    var cur = node.nodeValue, s = STATUS.get(node);
    if (!paksa && s && cur === s.set) return;
    if (!paksa && s && s.grup) { if (cur === "") return; STATUS.delete(node); s = null; }
    if (!paksa && (!cur || !/[A-Za-z]/.test(cur) || !node.parentElement || !boleh(node.parentElement))) { if (s) { bersihPy(node); STATUS.delete(node); } return; }
    if (paksa) cur = asliPaksa;
    var r = paksa || cari(cur);
    if (!r) { if (s) { bersihPy(node); STATUS.delete(node); } catat(cur); return; }
    var depan = cur.match(/^\s*/)[0], blk = cur.match(/\s*$/)[0], ekor = r.ekor || "";
    var hasil = ZH ? isi(r.v[1], r.a) : isi(r.v[0], r.a);
    var st = s || { py: null }; st.asli = cur; st.grup = false;
    if (ZH && pakaiPy() && r.v[2]) {
      var sp = st.py;
      if (!sp || !sp.parentNode) { sp = d.createElement("span"); sp.className = "bm-py"; sp.setAttribute("data-bm-py", "1"); sp.setAttribute("lang", "zh-Hans"); st.py = sp; }
      sp.innerHTML = esc(depan) + rubi(hasil, pyIsi(r)) + esc(ekor + blk);
      if (sp.previousSibling !== node) node.parentNode.insertBefore(sp, node.nextSibling);
      st.set = "";
    } else { bersihPy(node); st.set = depan + hasil + ekor + blk; }
    STATUS.set(node, st);
    if (node.nodeValue !== st.set) node.nodeValue = st.set;
  }
  // Kalimat yang dipecah tag sebaris (<b>, <a>, <code>…) dicocokkan utuh: terjemahan di node pertama, sisanya dikosongkan.
  var SEBARIS = /^(B|STRONG|EM|I|U|SMALL|A|CODE|MARK|SPAN|SUB|SUP|ABBR|TIME|BDI)$/, GRUP = new WeakMap();
  // naik dari tag sebaris ke kalimatnya; SPAN hanya dilewati bila induknya memang berisi teks langsung (bukan deretan chip/lencana)
  function adaTeksLangsung(e) { for (var c = e.firstChild; c; c = c.nextSibling) if (c.nodeType === 3 && /\S/.test(c.nodeValue)) return true; return false; }
  function wadah(el) {
    var p = el;
    while (p && SEBARIS.test(p.tagName) && p.parentElement && p.parentElement !== d.body) {
      if (p.tagName === "SPAN" && !adaTeksLangsung(p.parentElement)) break;
      p = p.parentElement;
    }
    return p;
  }
  function nodeGrup(el) {
    var out = [], ok = true;
    (function jalanG(e, dalam) {
      for (var c = e.firstChild; c && ok; c = c.nextSibling) {
        if (c.nodeType === 3) out.push(c);
        else if (c.nodeType === 1) {
          if (c.hasAttribute("data-bm-py")) continue;
          if (!SEBARIS.test(c.tagName) || dalam > 3) { ok = false; return; }
          jalanG(c, dalam + 1);
        }
      }
    })(el, 0);
    return ok ? out : null;
  }
  function gabung(el) {
    if (!el || !el.tagName || LEWAT.test(el.tagName) || !boleh(el)) return false;
    var ns = nodeGrup(el); if (!ns || ns.length > 14) return false;
    var isi = [], ada = 0;
    for (var i = 0; i < ns.length; i++) { var s = STATUS.get(ns[i]); var v = s && ns[i].nodeValue === s.set ? s.asli : ns[i].nodeValue; isi.push(v); if (/\S/.test(v)) ada++; }
    if (ada < 2) return false;
    var semua = isi.join(""), tanda = GRUP.get(el);
    if (semua.length > 700) return false;
    if (tanda === semua) return true;
    if (tanda === false && el.__bmTrjSemua === semua) return false;
    el.__bmTrjSemua = semua;
    var r = cari(semua);
    if (!r) {
      // lebih dari satu potongan berhuruf → ini satu kalimat; potongannya dibiarkan utuh (tidak setengah-setengah)
      var huruf = 0; for (var q = 0; q < isi.length; q++) if (/[A-Za-z]{2}/.test(isi[q])) huruf++;
      // semua potongan bisa diterjemahkan sendiri-sendiri (mis. label + angka) → tetap diterjemahkan per potongan
      var semuaBisa = true;
      for (var q2 = 0; q2 < isi.length && semuaBisa; q2++) { var f = norm(isi[q2]); if (/[A-Za-z]{2}/.test(f) && KATA_ID.test(f) && !cari(f)) semuaBisa = false; }
      if (huruf >= 2 && !semuaBisa && /[A-Za-z]{2}.*\s.*[A-Za-z]{2}/.test(semua)) {
        GRUP.set(el, false); catat(semua);
        for (var z = 0; z < ns.length; z++) { var sz = STATUS.get(ns[z]); if (sz) { bersihPy(ns[z]); if (ns[z].nodeValue !== sz.asli) ns[z].nodeValue = sz.asli; STATUS.delete(ns[z]); } }
      } else GRUP.set(el, null);
      return false;
    }
    GRUP.set(el, semua);
    var pertama = -1;
    for (var j = 0; j < ns.length; j++) if (/\S/.test(isi[j])) { pertama = j; break; }
    for (var k = 0; k < ns.length; k++) {
      if (k === pertama) { teks(ns[k], r, semua); var st0 = STATUS.get(ns[k]); if (st0) st0.asli = isi[k]; }
      else { bersihPy(ns[k]); STATUS.set(ns[k], { asli: isi[k], set: "", grup: true, py: null }); if (ns[k].nodeValue !== "") ns[k].nodeValue = ""; }
    }
    return true;
  }
  var ATR = ["placeholder", "title", "aria-label", "alt"], ATRS = new WeakMap();
  function atribut(el) {
    if (!el.getAttribute || !boleh(el)) return;
    for (var i = 0; i < ATR.length; i++) {
      var n = ATR[i], v = el.getAttribute(n); if (!v) continue;
      var m = ATRS.get(el) || {}; if (m[n] === v) continue;
      var r = cari(v); if (!r) continue;
      var baru = (ZH ? isi(r.v[1], r.a) : isi(r.v[0], r.a)) + (r.ekor || "");
      m[n] = baru; ATRS.set(el, m); el.setAttribute(n, baru);
    }
    if (el.tagName === "INPUT" && /^(button|submit|reset)$/i.test(el.type) && el.value) { var r2 = cari(el.value); if (r2) el.value = ZH ? isi(r2.v[1], r2.a) : isi(r2.v[0], r2.a); }
  }
  function jalan(root) {
    if (!root) return;
    if (root.nodeType === 3) { teks(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1) { if (root.hasAttribute("data-bm-py")) return; atribut(root); }
    var w = d.createTreeWalker(root, 5 /* ELEMENT|TEXT */, null), n, sudah = new Set();
    while ((n = w.nextNode())) {
      if (n.nodeType === 3) {
        var wd = n.parentElement ? wadah(n.parentElement) : null;
        if (wd && !sudah.has(wd)) { sudah.add(wd); gabung(wd); }
        if (wd && GRUP.get(wd) === false) continue;
        if (!wd || GRUP.get(wd) == null) teks(n);
      } else if (n.hasAttribute("data-bm-py")) continue; else atribut(n);
    }
  }
  var judulAsli = null;
  function judul() { var t = d.title; if (!t || t === judulAsli) return; var r = cari(t); if (r) { judulAsli = ZH ? isi(r.v[1], r.a) : isi(r.v[0], r.a); d.title = judulAsli; } }

  var obs = new MutationObserver(function (list) {
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (m.type === "characterData") { var pe = m.target.parentElement, wd2 = pe ? wadah(pe) : null; if (wd2 && gabung(wd2)) continue; if (wd2 && GRUP.get(wd2) === false) continue; if (wd2) GRUP.delete(wd2); teks(m.target); }
      else if (m.type === "attributes") atribut(m.target);
      else {
        for (var j = 0; j < m.addedNodes.length; j++) { var a = m.addedNodes[j]; if (a.nodeType === 1 && a.hasAttribute("data-bm-py")) continue; jalan(a); }
        for (var k = 0; k < m.removedNodes.length; k++) { var r = m.removedNodes[k]; if (r.nodeType === 3) bersihPy(r); }
      }
    }
    judul();
  });
  function mulai() {
    if (!SIAP || !d.body) return;
    jalan(d.body); judul(); tampil();
    obs.observe(d.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATR.concat(["value"]) });
    var t = d.querySelector("title"); if (t) new MutationObserver(judul).observe(t, { childList: true, characterData: true, subtree: true });
  }
  // pinyin dinyalakan/dimatikan dari menu bahasa → terapkan ulang tanpa memuat ulang halaman
  new MutationObserver(function () {
    var semua = d.querySelectorAll("[data-bm-py]");
    for (var i = 0; i < semua.length; i++) semua[i].remove();
    var w = d.createTreeWalker(d.body, 4, null), n, daftar = [];
    while ((n = w.nextNode())) daftar.push(n);
    daftar.forEach(function (x) { var s = STATUS.get(x); if (s) { x.nodeValue = s.asli; STATUS.delete(x); } });
    GRUP = new WeakMap(); jalan(d.body);
  }).observe(h, { attributes: true, attributeFilter: ["data-pinyin"] });

  window.BMTerjemah = { belum: function () { return Array.from(BELUM).sort(); }, cari: cari, tambah: function (k) { muat(k); if (SIAP && d.body) jalan(d.body); } };
  var next = !!(window.__next_f || d.getElementById("__next") || d.querySelector('script[src*="/_next/"]'));
  fetch(KAMUS_URL, { credentials: "same-origin" }).then(function (r) { return r.ok ? r.json() : {}; }).then(function (k) {
    if (!k || typeof k !== "object") k = {}; if (!Object.keys(k).length) tampil();
    muat(k); SIAP = true;
    // Next.js: tunggu hidrasi selesai supaya React tidak menimpa ulang halaman
    if (next) { if (d.readyState === "complete") setTimeout(mulai, 0); else window.addEventListener("load", function () { setTimeout(mulai, 0); }); }
    else if (d.body) mulai(); else d.addEventListener("DOMContentLoaded", mulai);
  }).catch(tampil);
})();

/* Raksa: foto & video bukti kasus, diunggah langsung ke Google Drive pemilik (Edge Function raksa-bukti).
   Dipasang ke dist/app.js oleh tools/patch-bukti-drive-dist.py. window.RkBukti dipakai formulir input & rincian kasus. */
(function () {
  var G = {}, no = 0, jalan = 0, antre = [], pasangan = [], kunciT = {}, statusDrive = null;
  var R = function () { return window.__RAKSA; };
  var esc = function (v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var g = function (k) { return G[k] || (G[k] = { files: [], up: [], muat: false }); };
  var alamatFn = function () { return R().sb.supabaseUrl + "/functions/v1/raksa-bukti"; };
  function css() {
    if (document.getElementById("rkb-css")) return;
    var s = document.createElement("style"); s.id = "rkb-css";
    s.textContent = ".rkb{display:grid;gap:14px;min-width:0}.rkb-j{font-size:12px;font-weight:600;color:rgb(var(--n-700));margin-bottom:6px}.rkb-g{display:flex;flex-wrap:wrap;gap:8px}" +
      ".rkb-f{position:relative;width:92px;height:92px;border-radius:10px;overflow:hidden;background:rgb(var(--n-100));border:1px solid rgb(var(--n-200));display:grid;place-items:center;text-align:center;font-size:12px;font-weight:600;color:rgb(var(--n-700));line-height:1.25}" +
      ".rkb-f a{position:absolute;inset:0;display:grid;place-items:center;color:inherit;text-decoration:none}.rkb-f img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.rkb-f .v{position:absolute;left:6px;bottom:6px;background:rgba(16,18,22,.78);color:#fff;border-radius:5px;padding:1px 6px;font-size:11px}" +
      ".rkb-f .x{position:absolute;top:0;right:0;width:32px;height:32px;border:0;border-radius:0 0 0 10px;background:rgba(16,18,22,.74);color:#fff;font-size:18px;line-height:1;cursor:pointer}.rkb-f .b{position:absolute;left:0;right:0;bottom:0;background:rgb(var(--brand-600)/.35)}.rkb-f .p{position:relative;color:rgb(var(--n-900))}" +
      ".rkb-f.gl{background:#be123c;border-color:#be123c;color:#fff}.rkb-f.gl button.u{border:0;background:none;color:#fff;font:inherit;padding:6px 6px 0;cursor:pointer}" +
      ".rkb-t{position:relative;width:auto;min-width:148px;padding:0 16px;height:92px;border-radius:10px;border:1.5px dashed rgb(var(--n-400));display:grid;place-content:center;text-align:center;cursor:pointer;font-size:13.5px;font-weight:600;color:rgb(var(--n-900))}.rkb-t small{display:block;font-weight:400;font-size:12px;color:rgb(var(--n-600));margin-top:2px}.rkb-t:hover,.rkb-t.atas{background:rgb(var(--n-50));border-color:rgb(var(--brand-600))}.rkb-t:focus-within{outline:3px solid rgb(var(--brand-500));outline-offset:2px}" +
      ".rkb input[type=file]{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}.rkb-l{margin-top:8px;font-size:12.5px;color:rgb(var(--n-600))}.rkb-l button{border:0;background:none;padding:4px 0;font:inherit;color:rgb(var(--n-700));text-decoration:underline;text-underline-offset:3px;cursor:pointer}.rkb-l a{font-weight:600;color:rgb(var(--brand-700));text-decoration:underline;text-underline-offset:3px;overflow-wrap:anywhere}" +
      ".rkb-l input{width:100%;height:42px;border-radius:8px;border:1px solid rgb(var(--n-200));background:rgb(var(--surface));color:rgb(var(--n-900));padding:0 12px;font-size:14px}.rkb-e{margin-top:6px;font-size:12.5px;font-weight:600;color:#be123c}.dark .rkb-e{color:#fd96a0}.rkb-k{font-size:13px;color:rgb(var(--n-600))}";
    document.head.appendChild(s);
  }
  async function kirim(aksi, isi) {
    var s = await R().sb.auth.getSession(), t = s.data && s.data.session && s.data.session.access_token, r;
    try { r = await fetch(alamatFn(), { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + (t || "") }, body: JSON.stringify(Object.assign({ aksi: aksi }, isi)) }); } catch (e) { throw new Error("Koneksi terputus. Coba lagi."); }
    var j = await r.json().catch(function () { return {}; }); if (!r.ok) throw new Error(j.pesan || "Google Drive sedang bermasalah."); return j;
  }
  async function siapkan(ids) {
    var kini = Date.now() / 1000, perlu = ids.filter(function (i) { return !(kunciT[i] && kunciT[i].e > kini + 300); }); if (!perlu.length) return;
    try { var r = await kirim("tautan", { ids: perlu }); Object.keys(r.t || {}).forEach(function (i) { kunciT[i] = { t: r.t[i], e: r.e }; }); } catch (e) { /* gambar tidak tampil, sisanya tetap jalan */ }
  }
  var url = function (id, k) { var x = kunciT[id]; return x ? alamatFn() + "/buka?f=" + id + "&e=" + x.e + "&t=" + x.t + "&k=" + k : ""; };
  async function muat(kunci) {
    var r = await R().sb.rpc("raksa_bukti_daftar", { p_kunci: kunci }); if (r.error) throw new Error(r.error.message);
    var a = r.data || []; await siapkan(a.map(function (f) { return f.id; }));
    kunci.forEach(function (k) { var x = g(k), lama = {}; x.files.forEach(function (f) { lama[f.id] = f.lokal; }); x.files = a.filter(function (f) { return f.kunci === k; }); x.files.forEach(function (f) { f.lokal = lama[f.id]; }); x.muat = true; });
    segar();
  }
  var gambarkah = function (m) { return /^image\//.test(m || ""); }, videokah = function (m, n) { return /^video\//.test(m || "") || /\.(mp4|mov|avi|mkv|3gp|webm|m4v)$/i.test(n || ""); };
  function petak(f, p) {
    var u = f.drive ? "https://drive.google.com/file/d/" + encodeURIComponent(f.drive) + "/view" : url(f.id, "asli"), v = videokah(f.mime, f.nama), pdf = /pdf/.test(f.mime || ""), src = f.lokal || (pdf ? "" : url(f.id, "mini"));
    return '<span class="rkb-f" title="' + esc(f.nama) + '">' + (v ? "▶" : pdf ? "PDF" : "Foto") + (u ? '<a href="' + esc(u) + '" target="_blank" rel="noopener" aria-label="Buka ' + esc(f.nama) + '">' : "<a>") + (src ? '<img src="' + esc(src) + '" alt="" loading="lazy" onerror="this.remove()">' : "") + (v ? '<span class="v">Video</span>' : "") + "</a>" +
      (p.boleh && (p.pemilik || f.saya) ? '<button type="button" class="x" data-rkb="hapus" data-v="' + f.id + '" aria-label="Hapus ' + esc(f.nama) + '">×</button>' : "") + "</span>";
  }
  function petakUp(x) {
    return x.galat ? '<span class="rkb-f gl" title="' + esc(x.galat) + '"><button type="button" class="u" data-rkb="ulangi" data-v="' + x.no + '">' + (x.mati ? "Tidak bisa dipakai" : "Gagal.<br>Coba lagi") + '</button><button type="button" class="x" data-rkb="lepas" data-v="' + x.no + '" aria-label="Buang dari daftar">×</button></span>'
      : '<span class="rkb-f"><i class="b" style="height:' + x.p + '%"></i><span class="p">' + (x.p >= 100 ? "Memastikan" : x.p ? x.p + "%" : "Antre") + "</span></span>";
  }
  function lukis(m) {
    var p = m.ambil(); if (!m.el.isConnected) return;
    m.el.querySelectorAll("[data-kotak]").forEach(function (e) {
      var k = e.dataset.kotak, f = [], up = [], tj = p.kunci[0]; p.kunci.forEach(function (q) { f = f.concat(g(q).files.filter(function (x) { return x.kotak === k; })); up = up.concat(g(q).up.filter(function (x) { return x.kotak === k; })); });
      var galat = up.filter(function (x) { return x.galat; })[0], isi = f.map(function (x) { return petak(x, p); }).join("") + up.map(petakUp).join("");
      if (e._i !== isi) { e._i = isi; e.querySelector("[data-isi]").innerHTML = isi; }
      var er = e.querySelector("[data-galat]"); er.textContent = galat ? galat.galat : ""; er.hidden = !galat;
      var t = e.querySelector("[data-tambah]"); if (t) t.hidden = statusDrive !== null && statusDrive !== "aktif";
      var ks = e.querySelector("[data-kosong]"); if (ks) { ks.hidden = !!isi || (g(tj).muat && p.boleh && statusDrive === "aktif") || !!(p.tautan && p.tautan[k]); ks.textContent = g(tj).muat || m.galat ? (m.galat || "Belum ada foto atau video.") : "Memuat…"; }
      var dr = e.querySelector("[data-drive]"); if (dr) dr.hidden = !(p.boleh && statusDrive !== null && statusDrive !== "aktif");
    });
  }
  function segar() { pasangan.forEach(lukis); }
  function tambah(files, p, kotak) {
    Array.prototype.forEach.call(files, function (file) {
      var x = { no: ++no, file: file, p: 0, kotak: kotak, kunci: p.kunci[0], jenis: p.jenis, acuan: p.acuan || "" };
      if (!/^(image|video)\//.test(file.type) && !/\.(jpe?g|png|webp|heic|heif|mp4|mov|avi|mkv|3gp|webm|m4v|pdf)$/i.test(file.name)) { x.galat = file.name + " bukan foto, video, atau PDF."; x.mati = true; }
      g(x.kunci).up.push(x); if (!x.mati) antre.push(x);
    });
    segar(); pompa();
  }
  function pompa() { while (jalan < 3) { var x = antre.shift(); if (!x) return; jalan++; satu(x).finally(function () { jalan--; pompa(); }); } }
  async function satu(x) {
    x.jalan = true;
    try {
      var mime = x.file.type || "application/octet-stream", m = await kirim("mulai", { p: { kunci: x.kunci, kotak: x.kotak, jenis: x.jenis, acuan: x.acuan, nama_asli: x.file.name, mime: mime, ukuran: x.file.size, gagal: x.id } }); x.id = m.id;
      var did = await new Promise(function (ok, gagal) {
        var r = new XMLHttpRequest(), l = 0; r.open("PUT", m.url); r.setRequestHeader("Content-Type", mime);
        r.upload.onprogress = function (e) { var p = Math.floor(e.loaded / e.total * 100); if (p !== x.p && (p >= 100 || Date.now() - l > 200)) { x.p = p; l = Date.now(); segar(); } };
        r.onload = function () { if (r.status >= 200 && r.status < 300) { try { ok(JSON.parse(r.responseText).id); } catch (e) { ok(null); } } else gagal(new Error("Google Drive menolak file ini. Coba lagi.")); };
        r.onerror = function () { x.p >= 100 ? ok(null) : gagal(new Error("Koneksi terputus saat mengunggah.")); }; r.send(x.file);
      });
      x.p = 100; segar(); await kirim("selesai", { id: m.id, drive_id: did });
      var q = g(x.kunci); q.up = q.up.filter(function (y) { return y !== x; });
      await siapkan([m.id]);
      q.files.push({ id: m.id, kunci: x.kunci, kotak: x.kotak, nama: m.nama, mime: mime, saya: true, lokal: gambarkah(mime) && !/hei[cf]/.test(mime) ? URL.createObjectURL(x.file) : "" }); q.muat = true;
    } catch (e) { x.galat = e.message; }
    x.jalan = false; segar();
  }
  function cari(n) { for (var k in G) { var x = G[k].up.filter(function (y) { return y.no === +n; })[0]; if (x) return [k, x]; } return null; }
  function klik(m, e) {
    var b = e.target.closest("[data-rkb]"); if (!b) return; e.preventDefault(); var a = b.dataset.rkb, v = b.dataset.v, c;
    if (a === "ulangi" && (c = cari(v)) && !c[1].mati) { c[1].galat = null; c[1].p = 0; antre.push(c[1]); segar(); pompa(); }
    if (a === "lepas" && (c = cari(v))) { G[c[0]].up = G[c[0]].up.filter(function (y) { return y !== c[1]; }); segar(); }
    if (a === "hapus") {
      if (b.dataset.yakin !== "1") { b.dataset.yakin = "1"; b.textContent = "Hapus?"; b.style.width = "auto"; b.style.padding = "0 9px"; b.style.fontSize = "13px"; setTimeout(function () { m.el.querySelectorAll("[data-kotak]").forEach(function (x) { x._i = null; }); lukis(m); }, 4000); return; }
      b.disabled = true; kirim("hapus", { id: v }).then(function () { for (var k in G) G[k].files = G[k].files.filter(function (f) { return f.id !== v; }); m.pesan = ""; segar(); }, function (er) { b.disabled = false; var g2 = b.closest("[data-kotak]").querySelector("[data-galat]"); g2.hidden = false; g2.textContent = er.message; });
    }
    if (a === "link") { var l = b.closest(".rkb-l"); l.innerHTML = '<input type="url" inputmode="url" placeholder="https://" aria-label="Link bukti" value="' + esc((m.ambil().tautan || {})[v] || "") + '" data-link="' + v + '">'; l.firstChild.focus(); }
  }
  window.RkBukti = {
    baru: function () { return "grup:" + (crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, function (c) { return (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16); })); },
    ada: function (k) { return g(k).files.length > 0; },
    // pesan kenapa formulir belum boleh disimpan
    tahan: function (k) { var u = g(k).up; return u.some(function (x) { return !x.galat; }) ? "Tunggu foto atau video selesai diunggah dulu." : u.length ? "Ada file yang gagal diunggah. Klik Coba lagi, atau buang dengan tanda ×." : ""; },
    simpan: function (k, jenis, acuan, tanggal) { var isi = { kunci: k, jenis: jenis, acuan: acuan, tanggal: tanggal }; return kirim("simpan", isi).catch(function () { setTimeout(function () { kirim("simpan", isi).catch(function () {}); }, 15000); }); },
    pasang: function (el, ambil) {
      css(); var p = ambil(), m = { el: el, ambil: ambil };
      el.classList.add("rkb"); el.style.gridTemplateColumns = p.kotak.length > 1 ? "repeat(auto-fit,minmax(min(100%,250px),1fr))" : "minmax(0,1fr)"; el.innerHTML = p.kotak.map(function (k) {
        var t = p.tautan && p.tautan[k.k], id = "rkb-" + (++no);
        return '<div data-kotak="' + k.k + '">' + (k.judul ? '<div class="rkb-j">' + esc(k.judul) + "</div>" : "") + '<div class="rkb-g"><span data-isi style="display:contents"></span>' + (p.boleh ? '<label class="rkb-t" data-tambah for="' + id + '"><span>Tambah foto atau video<small>Tersimpan di Google Drive</small></span><input id="' + id + '" type="file" multiple accept="image/*,video/*,application/pdf"></label>' : "") + '</div><div class="rkb-e" data-galat role="alert" hidden></div>' +
          (p.formulir ? "" : '<div class="rkb-k" data-kosong></div>') + '<div class="rkb-l" data-drive hidden>Google Drive belum terhubung, jadi pakai link dulu. Pemilik bisa menghubungkannya di Tugas, Pengaturan.</div>' +
          (p.formulir ? (k.link === false ? "" : '<div class="rkb-l"><button type="button" data-rkb="link" data-v="' + k.k + '">Punya link? Tempel di sini</button></div>') : t ? '<div class="rkb-l">' + (/^https?:\/\//i.test(t) ? '<a href="' + esc(t) + '" target="_blank" rel="noreferrer">Buka link bukti</a>' : esc(t)) + "</div>" : "") + "</div>";
      }).join("");
      var klikH = function (e) { klik(m, e); }, ubahH = function (e) { var k = e.target.closest("[data-kotak]"); if (e.target.type === "file" && k) { var f = Array.prototype.slice.call(e.target.files); e.target.value = ""; if (f.length) tambah(f, m.ambil(), k.dataset.kotak); } }, isiH = function (e) { if (e.target.dataset.link) m.ambil().setTautan(e.target.dataset.link, e.target.value); };
      var seret = function (e) { var t = e.target.closest("[data-kotak]"); if (!t || !m.ambil().boleh || !e.dataTransfer || Array.prototype.indexOf.call(e.dataTransfer.types, "Files") < 0) return; e.preventDefault(); var l = t.querySelector("[data-tambah]"); if (l) l.classList.toggle("atas", e.type === "dragover"); if (e.type === "drop" && l && !l.hidden) tambah(e.dataTransfer.files, m.ambil(), t.dataset.kotak); };
      el.addEventListener("click", klikH); el.addEventListener("change", ubahH); el.addEventListener("input", isiH); ["dragover", "dragleave", "drop"].forEach(function (n) { el.addEventListener(n, seret); });
      pasangan.push(m); lukis(m);
      if (statusDrive !== "aktif" && p.boleh) R().sb.rpc("raksa_bukti_status").then(function (r) { if (!r.error && r.data) { statusDrive = r.data; segar(); } });
      if (!p.formulir) muat(p.kunci).catch(function () { m.galat = "Foto belum bisa dimuat. Tutup lalu buka lagi."; lukis(m); });
      return function () { pasangan = pasangan.filter(function (x) { return x !== m; }); el.removeEventListener("click", klikH); el.removeEventListener("change", ubahH); el.removeEventListener("input", isiH); ["dragover", "dragleave", "drop"].forEach(function (n) { el.removeEventListener(n, seret); }); el.innerHTML = ""; };
    },
  };
  window.addEventListener("beforeunload", function (e) { for (var k in G) if (G[k].up.some(function (x) { return !x.galat; })) { e.preventDefault(); e.returnValue = ""; } });
})();

// Service worker Raksa: membuat aplikasi bisa dipasang (PWA) dan tetap terbuka
// saat internet putus sebentar. Data selalu diambil dari server; yang disimpan
// di sini hanya file aplikasinya.
const CACHE = "raksa-__VERSI__";
const INTI = ["/", "/boot.js?v=__VERSI__", "/app.js?v=__VERSI__", "/raksa.css?v=__VERSI__", "/icon.svg", "/manifest.webmanifest"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(INTI)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  // Halaman: coba internet dulu supaya versi terbaru langsung terpakai.
  if (e.request.mode === "navigate") {
    e.respondWith(fetch(e.request).catch(() => caches.match("/")));
    return;
  }
  // Data (mis. daftar tab di bar atas) tidak pernah disimpan.
  if (u.pathname.startsWith("/api/")) return;
  const ambil = () => fetch(e.request).then((res) => {
    if (res.ok) { const salin = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, salin)); }
    return res;
  });
  // File berversi (?v=) dan gambar Raksa: pakai simpanan. Selain itu (bar atas, tema, hiasan): internet dulu supaya selalu terbaru.
  const tetap = u.pathname.startsWith("/raksa/") && (u.searchParams.has("v") || /\.(png|svg|ico|woff2?)$/.test(u.pathname));
  if (tetap) e.respondWith(caches.match(e.request).then((hit) => hit || ambil()));
  else e.respondWith(ambil().catch(() => caches.match(e.request).then((hit) => hit || Response.error())));
});

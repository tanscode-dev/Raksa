// Notifikasi Tugas (Business Manager). Hanya menampilkan notifikasi; tidak menyimpan halaman.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = { isi: e.data && e.data.text() }; }
  const mendesak = ["TELAT", "PERIKSA", "REVISI"].includes(d.tingkat);
  e.waitUntil(self.registration.showNotification(d.judul || "Tugas", { body: d.isi || "", tag: d.tugas ? "tugas-" + d.tugas : "tugas", renotify: true, requireInteraction: mendesak,
    icon: "/raksa/icon-192.png", badge: "/raksa/icon-192.png", data: { url: "/raksa/tugas/" + (d.tugas ? "#t/" + d.tugas : "#notif") } }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || "/raksa/tugas/", self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
    const c = cs.find((x) => x.url.includes("/raksa/tugas/"));
    if (c) { c.focus(); return c.navigate ? c.navigate(url).catch(() => {}) : null; }
    return self.clients.openWindow(url);
  }));
});

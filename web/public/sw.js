// Hürzeka bildirimleri: site kapalıyken gelen mesajı gösterir. Sayfaları önbelleğe almaz, istekleri değiştirmez.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data.json(); } catch { /* içerik okunamadı: genel bildirim */ }
  e.waitUntil(self.registration.showNotification(d.title || "Hürzeka", { body: d.body || "", tag: d.tag || "hz", renotify: true, icon: "/icon-192.png", badge: "/icon-192.png", data: { url: typeof d.url === "string" && d.url.startsWith("/") ? d.url : "/sohbet" } }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = e.notification.data.url, talk = new URL(url, self.location.origin).searchParams.get("talk");
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    const open = list.find(c => new URL(c.url).origin === self.location.origin && "focus" in c);
    if (!open) return self.clients.openWindow(url);
    open.postMessage({ talk });
    return open.focus();
  }));
});

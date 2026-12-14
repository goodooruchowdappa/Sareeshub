/* SareesHub service worker: shows push alerts and opens the right page when tapped. No caching. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {
    d = { title: "SareesHub", body: event.data ? event.data.text() : "" };
  }
  const title = String(d.title || "SareesHub").slice(0, 120);
  event.waitUntil(
    self.registration.showNotification(title, {
      body: d.body ? String(d.body).slice(0, 300) : undefined,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { link: typeof d.link === "string" ? d.link : "/" },
      tag: d.id ? String(d.id) : undefined,
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  let link = (event.notification.data && event.notification.data.link) || "/";
  if (typeof link !== "string" || !link.startsWith("/") || link.startsWith("//") || link.includes("://")) link = "/";
  const url = new URL(link, self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url.startsWith(self.location.origin) && "navigate" in c) return c.navigate(url).then(() => c.focus());
      }
      return self.clients.openWindow(url);
    }),
  );
});

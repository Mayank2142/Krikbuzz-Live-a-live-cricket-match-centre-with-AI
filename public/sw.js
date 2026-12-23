const cacheName = "krikbuzz-shell-v1";
self.addEventListener("install", (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      const html = await fetch("/");
      await cache.put("/", html.clone());
      await cache.addAll(
        [
          ...(await html.text()).matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g),
        ].map((m) => m[1]),
      );
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (
    u.origin !== location.origin ||
    u.pathname.startsWith("/api/") ||
    e.request.method !== "GET"
  )
    return;
  e.respondWith(
    fetch(e.request)
      .then(async (r) => {
        if (r.ok)
          await (await caches.open(cacheName)).put(e.request, r.clone());
        return r;
      })
      .catch(() => caches.match(e.request)),
  );
});
self.addEventListener("push", (event) => {
  if (!event.data) return;
  const { title, body, tag } = event.data.json();
  event.waitUntil(
    self.registration.showNotification(title, { body, tag, icon: "/icon.svg" }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((list) => list[0]?.focus() || self.clients.openWindow("/")),
  );
});

const cacheName = "krikbuzz-shell-v8";
self.addEventListener("install", (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      const html = await fetch("/");
      if (!html.ok) throw Error("Unable to load shell");
      await cache.addAll(
        [
          "/manifest.webmanifest",
          "/icon.svg",
          "/icon-192.png",
          "/icon-512.png",
          ...(await html.clone().text()).matchAll(
            /(?:href|src)="(\/assets\/[^"]+)"/g,
          ),
        ].map((m) => (typeof m === "string" ? m : m[1])),
      );
      await cache.put("/", html);
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith("krikbuzz-shell-") && name !== cacheName)
          await caches.delete(name);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== "GET") return;
  const home = e.request.mode === "navigate" && u.pathname === "/";
  if (
    !home &&
    !u.pathname.startsWith("/assets/") &&
    !["/icon.svg", "/manifest.webmanifest"].includes(u.pathname)
  )
    return;
  const key = home ? "/" : u.pathname;
  const network = fetch(e.request);
  // Persist the new shell only after its hashed bundles are available offline.
  e.waitUntil(
    network
      .then(async (response) => {
        if (!response.ok) return;
        const copy = response.clone();
        const cache = await caches.open(cacheName);
        if (home) {
          const html = await copy.clone().text();
          const assets = [
            ...html.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g),
          ].map((m) => m[1]);
          if (!assets.length) return;
          for (const url of assets)
            if (!(await cache.match(url))) await cache.add(url);
        }
        await cache.put(key, copy);
      })
      .catch(() => {}),
  );
  // Give a waking instance a short head start. Keep its refresh alive in waitUntil.
  const response = network
    .then(async (r) => (r.status >= 500 ? (await caches.match(key)) || r : r))
    .catch(async () => (await caches.match(key)) || Response.error());
  e.respondWith(
    (async () => {
      const saved = await caches.match(key);
      if (!saved) return response;
      if (!home) return saved;
      let timer;
      try {
        return await Promise.race([
          response,
          new Promise((resolve) => {
            timer = setTimeout(() => resolve(saved), 1600);
          }),
        ]);
      } finally {
        clearTimeout(timer);
      }
    })(),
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
      .then((list) => {
        const scorecard = list.find(({ url }) => {
          const page = new URL(url);
          return page.origin === self.location.origin && page.pathname === "/";
        });
        return scorecard?.focus() || self.clients.openWindow("/");
      }),
  );
});

// Only the offline screen and its two public wordmarks belong in this cache.
const prefix = "ritus-glam-offline-";
const version = prefix + "v1";
const fallback = "/offline.html";
const logos = ["/brand/horizontal-light.svg", "/brand/horizontal-dark.svg"];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(version);
    await cache.addAll([fallback, ...logos].map(path =>
      new Request(path, { cache: "reload", credentials: "omit" })
    ));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== version)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || /^\/api(?:\/|$)/.test(url.pathname)) return;

  const navigation = request.mode === "navigate" && request.destination === "document";
  const logo = request.destination === "image" && logos.includes(url.pathname);
  if (!navigation && !logo) return;

  // Always pass through genuine HTTP responses, including redirects, 404s and 5xx.
  event.respondWith(fetch(request).catch(async () => {
    const cache = await caches.open(version);
    return (await cache.match(logo ? url.pathname : fallback)) || Response.error();
  }));
});

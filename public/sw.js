// Amar Desk service worker (PRD 9). It keeps only files that are the same for everyone:
// hashed build files, icons and the offline page. Pages, API answers, documents and vault
// data are never stored.
const CACHE = "amar-desk-v1";
const SHELL = ["/offline.html", "/icons/icon.svg", "/icons/icon-192.png"];
const MAX_BUILD_FILES = 120;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match("/offline.html")));
  } else if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(buildFile(event));
  } else if (SHELL.includes(url.pathname)) {
    event.respondWith(caches.match(request).then((saved) => saved ?? fetch(request)));
  }
});

async function buildFile(event) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(event.request);
  if (saved) return saved;

  const response = await fetch(event.request);
  if (response.ok && response.type === "basic") {
    const copy = response.clone();
    event.waitUntil(cache.put(event.request, copy).then(() => dropOldBuildFiles(cache)));
  }
  return response;
}

async function dropOldBuildFiles(cache) {
  const files = (await cache.keys()).filter((key) => new URL(key.url).pathname.startsWith("/_next/static/"));
  await Promise.all(files.slice(0, Math.max(0, files.length - MAX_BUILD_FILES)).map((key) => cache.delete(key)));
}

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

// Reminders. iPhone takes the permission away from an app that receives a push and shows nothing,
// so something is always shown.
self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data.json();
  } catch {
    // An unreadable message still gets a plain notification.
  }
  const { title = "Amar Desk", body = "", url = "/", tag } = message;
  event.waitUntil(
    self.registration.showNotification(title, { body, tag, icon: "/icons/icon-192.png", data: { url } }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url ?? "/", self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
      const open = windows[0];
      if (!open) return self.clients.openWindow(url.href);
      await open.focus();
      return open.navigate(url.href).catch(() => self.clients.openWindow(url.href));
    }),
  );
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

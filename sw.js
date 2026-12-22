/* Simple app-shell cache. Bump CACHE when you change any file below. */
const CACHE = 'kv-v3';
/* where something shared from another app waits for the page to pick it up —
   the page empties it straight away, so nothing shared is ever kept */
const SHARE = 'kv-share';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './charts.js',
  './drive.js',
  './agent.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      // straight from the server: a copy the browser cached minutes ago would pin the old version
      .then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== SHARE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* Network-first for navigations (so updates land), cache-first for assets. */
/* Android's share sheet posts the photo, PDF or text here (manifest
   share_target). Hand it to the page through a short-lived cache, then open
   the app with ?share=1 so the assistant attaches it. */
async function takeShare(req) {
  const form = await req.formData();
  await caches.delete(SHARE);
  const c = await caches.open(SHARE);
  const files = form.getAll('files').filter(f => f && typeof f !== 'string').slice(0, 5);
  await Promise.all(files.map((f, i) => c.put('./shared/' + i, new Response(f, {
    headers: { 'Content-Type': f.type || 'application/octet-stream', 'X-Name': encodeURIComponent(f.name || 'shared') }
  }))));
  const text = ['title', 'text', 'url'].map(k => form.get(k))
    .filter(v => typeof v === 'string' && v.trim()).join('\n');
  if (text) await c.put('./shared/text', new Response(text));
  return Response.redirect(new URL('./index.html?share=1', self.registration.scope).href, 303);
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method === 'POST' && new URL(req.url).pathname.endsWith('/share-target')) {
    e.respondWith(takeShare(req).catch(() =>
      Response.redirect(new URL('./index.html', self.registration.scope).href, 303)));
    return;
  }
  if (req.method !== 'GET') return;

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then(res => {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html').then(r => r || caches.match('./')))
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res && res.status === 200 && res.type === 'basic') {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy));
      }
      return res;
    }).catch(() => new Response('', { status: 504, statusText: 'Offline' })))
  );
});

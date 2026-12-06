// Dompetku App-Shell Service Worker
// Strict policy: Firebase & Google Auth/API endpoints are ALWAYS NetworkOnly.
const APP_SHELL_CACHE = 'dompetku-shell-v2'
const STATIC_ASSETS = ['/', '/index.html', '/manifest.json', '/favicon.png']

const NETWORK_ONLY_HOSTS = [
  'googleapis.com',
  'firebaseio.com',
  'firebaseapp.com',
  'firebasestorage.app',
  'google.com',
  'gstatic.com',
  'googleusercontent.com',
  'recaptcha.net',
]

function isNetworkOnlyRequest(url) {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return true
  if (url.origin !== self.location.origin) {
    return NETWORK_ONLY_HOSTS.some(
      (host) => url.hostname === host || url.hostname.endsWith(`.${host}`),
    )
  }
  return url.pathname.startsWith('/__/')
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(APP_SHELL_CACHE)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('dompetku-') && key !== APP_SHELL_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (isNetworkOnlyRequest(url)) {
    return
  }

  // SPA navigation: network-first, refresh cached app-shell on success, fallback offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (
            response.ok &&
            url.origin === self.location.origin &&
            (response.headers.get('content-type') || '').includes('text/html')
          ) {
            const copy = response.clone()
            caches
              .open(APP_SHELL_CACHE)
              .then((cache) => cache.put('/index.html', copy))
              .catch(() => undefined)
          }
          return response
        })
        .catch(async () => {
          const cached = await caches.match('/index.html')
          return cached || Response.error()
        }),
    )
    return
  }

  // Hashed static bundles (/assets/*) and app icons (/icons/*): cache-first
  if (
    url.origin === self.location.origin &&
    (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/'))
  ) {
    event.respondWith(
      caches.open(APP_SHELL_CACHE).then(async (cache) => {
        const cached = await cache.match(request)
        if (cached) return cached
        const response = await fetch(request)
        if (response.ok) {
          cache.put(request, response.clone()).catch(() => undefined)
        }
        return response
      }),
    )
  }
})

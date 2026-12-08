// Dompetku App-Shell & Background Reminder Service Worker
// Firebase & Google Auth/API endpoints stay strictly NetworkOnly.
const APP_SHELL_CACHE = 'dompetku-shell-v5'
const STATIC_ASSETS = ['/', '/index.html', '/manifest.json', '/logo.svg', '/favicon.png']

const REMINDER_DB_NAME = 'dompetku-reminders-db'
const REMINDER_STORE = 'state'
const REMINDER_STATE_KEY = 'schedule'
const REMINDER_LOG_KEY = 'dispatched'
const PERIODIC_REMINDER_TAG = 'dompetku-reminder-check'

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

function openReminderDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(REMINDER_DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(REMINDER_STORE)) {
        db.createObjectStore(REMINDER_STORE)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function idbGet(key) {
  let db
  try {
    db = await openReminderDb()
    return await new Promise((resolve) => {
      const tx = db.transaction(REMINDER_STORE, 'readonly')
      const req = tx.objectStore(REMINDER_STORE).get(key)
      req.onsuccess = () => resolve(req.result ?? null)
      req.onerror = () => resolve(null)
    })
  } catch {
    return null
  } finally {
    if (db) db.close()
  }
}

async function idbSet(key, value) {
  let db
  try {
    db = await openReminderDb()
    await new Promise((resolve) => {
      const tx = db.transaction(REMINDER_STORE, 'readwrite')
      tx.objectStore(REMINDER_STORE).put(value, key)
      tx.oncomplete = () => resolve(undefined)
      tx.onerror = () => resolve(undefined)
    })
  } catch {
    // Ignore IndexedDB quota or private-mode errors inside SW.
  } finally {
    if (db) db.close()
  }
}

async function idbClearAll() {
  let db
  try {
    db = await openReminderDb()
    await new Promise((resolve) => {
      const tx = db.transaction(REMINDER_STORE, 'readwrite')
      tx.objectStore(REMINDER_STORE).clear()
      tx.oncomplete = () => resolve(undefined)
      tx.onerror = () => resolve(undefined)
    })
  } catch {
    // Ignore cleanup errors.
  } finally {
    if (db) db.close()
  }
}

function getLocalDateKey(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

async function checkAndDispatchPwaReminders(inlineState) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
    return 0
  }

  const state = inlineState || (await idbGet(REMINDER_STATE_KEY))
  if (!state || !state.prefs) return 0

  const now = new Date()
  const nowMs = now.getTime()
  const todayKey = getLocalDateKey(now)
  const dispatched = (await idbGet(REMINDER_LOG_KEY)) || {}
  const nextDispatched = {}

  // Retain only today's dispatch keys to prevent unbounded storage growth.
  for (const [k, dateStr] of Object.entries(dispatched)) {
    if (dateStr === todayKey) {
      nextDispatched[k] = dateStr
    }
  }

  let sentCount = 0

  if (state.prefs.dueDebtAlertEnabled && Array.isArray(state.targets)) {
    const horizonMs = nowMs + 24 * 60 * 60 * 1000
    for (const target of state.targets) {
      if (!target || typeof target.dueAtMs !== 'number') continue
      if (target.dueAtMs > horizonMs) continue
      if (nextDispatched[target.key] === todayKey) continue

      await self.registration.showNotification(target.title, {
        body: target.body,
        icon: '/icons/Icon-192.png',
        badge: '/icons/Icon-192.png',
        tag: `dompetku-${target.key}`,
        data: { url: target.url || '/dompet?tab=tagihan' },
      })
      nextDispatched[target.key] = todayKey
      sentCount += 1
    }
  }

  if (
    state.prefs.dailyCheckinEnabled &&
    typeof state.prefs.dailyHour === 'number' &&
    now.getHours() >= state.prefs.dailyHour &&
    nextDispatched.daily_checkin !== todayKey
  ) {
    await self.registration.showNotification('Waktunya cek catatan Dompetku', {
      body: 'Catat pemasukan dan pengeluaran hari ini agar saldo tetap akurat.',
      icon: '/icons/Icon-192.png',
      badge: '/icons/Icon-192.png',
      tag: 'dompetku-daily-checkin',
      data: { url: '/beranda' },
    })
    nextDispatched.daily_checkin = todayKey
    sentCount += 1
  }

  await idbSet(REMINDER_LOG_KEY, nextDispatched)
  return sentCount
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

self.addEventListener('message', (event) => {
  const data = event.data
  if (!data || typeof data !== 'object') return

  if (data.type === 'SYNC_REMINDER_STATE' && data.payload) {
    event.waitUntil(
      Promise.all([
        idbSet(REMINDER_STATE_KEY, data.payload),
        checkAndDispatchPwaReminders(data.payload),
      ]),
    )
    return
  }

  if (data.type === 'CHECK_REMINDERS_NOW') {
    event.waitUntil(checkAndDispatchPwaReminders())
    return
  }

  if (data.type === 'CLEAR_REMINDER_STATE') {
    event.waitUntil(idbClearAll())
  }
})

self.addEventListener('periodicsync', (event) => {
  if (event.tag === PERIODIC_REMINDER_TAG) {
    event.waitUntil(checkAndDispatchPwaReminders())
  }
})

self.addEventListener('sync', (event) => {
  if (event.tag === PERIODIC_REMINDER_TAG) {
    event.waitUntil(checkAndDispatchPwaReminders())
  }
})

function resolveSafeSameOriginUrl(raw) {
  try {
    const parsed = new URL(String(raw || '/beranda'), self.location.origin)
    if (
      parsed.origin === self.location.origin &&
      (parsed.protocol === 'https:' || parsed.protocol === 'http:')
    ) {
      return `${parsed.pathname}${parsed.search}${parsed.hash}`
    }
  } catch {
    // Fallback below on malformed URL.
  }
  return '/beranda'
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const targetUrl = resolveSafeSameOriginUrl(
    event.notification.data && event.notification.data.url,
  )

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientsList) => {
        for (const client of clientsList) {
          let sameOrigin = false
          try {
            sameOrigin = new URL(client.url).origin === self.location.origin
          } catch {
            sameOrigin = false
          }
          if (sameOrigin && 'focus' in client) {
            if ('navigate' in client) {
              return client.navigate(targetUrl).then(() => client.focus())
            }
            return client.focus()
          }
        }
        return self.clients.openWindow(targetUrl)
      }),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (isNetworkOnlyRequest(url)) {
    return
  }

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

const VERSION='33f37edd49589457', BASE='/ascend-study/', SHELL=["/ascend-study/assets/app-MFKH26RN.js","/ascend-study/assets/app-XHETV2IX.css","/ascend-study/assets/summit-192.png","/ascend-study/assets/summit-512.png","/ascend-study/assets/avatar.svg","/ascend-study/assets/core.svg","/ascend-study/assets/mark.svg","/ascend-study/assets/orbit.svg","/ascend-study/apple-touch-icon.png","/ascend-study/manifest.webmanifest","/ascend-study/"];
// build-ios.mjs prepends a content version and the list of public shell paths.
// User data, invitation codes and API responses never enter the shell cache.
// Cache Storage spans all projects on one GitHub Pages origin. Only prune
// caches belonging to this deployment. Preserve the old root namespace.
const prefix = BASE === '/' ? 'ascend-iphone-shell-' : 'ascend-iphone:' + BASE + ':'
const current = prefix + VERSION
const files = new Set(SHELL)

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(current)
      await cache.addAll(
        SHELL.map(
          (path) =>
            new Request(path, {
              credentials: 'omit',
              cache: 'reload',
            }),
        ),
      )
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== current) await caches.delete(key)
      }
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE)) return
  if (request.mode === 'navigate') {
    if (![BASE, BASE + 'index.html'].includes(url.pathname)) return
    event.respondWith(
      (async () => {
        const cache = await caches.open(current)
        const cached = await cache.match(BASE)
        const controller = new AbortController()
        const timer = cached && setTimeout(() => controller.abort(), 3500)
        try {
          const response = await fetch(request, { signal: controller.signal })
          if (response.status < 500) return response
        } catch {
        } finally {
          if (timer) clearTimeout(timer)
        }
        return cached || Response.error()
      })(),
    )
    return
  }
  if (url.pathname === BASE || !files.has(url.pathname) || url.search) return
  event.respondWith(
    (async () => {
      const cache = await caches.open(current)
      return (await cache.match(url.pathname)) || fetch(request)
    })(),
  )
})

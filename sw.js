const VERSION='b4d3f38414692f69', BASE='/ascend-study/', SHELL=["/ascend-study/assets/app-CQTC753L.js","/ascend-study/assets/app-RB3AVNJK.css","/ascend-study/assets/summit-192.png","/ascend-study/assets/summit-512.png","/ascend-study/assets/avatar.svg","/ascend-study/assets/core.svg","/ascend-study/assets/mark.svg","/ascend-study/assets/orbit.svg","/ascend-study/apple-touch-icon.png","/ascend-study/manifest.webmanifest","/ascend-study/"];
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
      try {
        // The CDN can publish the worker and the HTML at different times.
        // Never replace a working offline shell with a mixed build.
        const home = await fetch(BASE + '?ascend-install=' + VERSION, {
          credentials: 'omit',
          cache: 'no-store',
          redirect: 'error',
        })
        const html = await home.clone().text()
        const id = /<meta name="ascend-release" content="\d+\.\d+\.\d+\+([a-f0-9]{16})">/.exec(html)?.[1]
        if (!home.ok || id !== VERSION) throw Error('Inconsistent shell')
        const assets = SHELL.filter((path) => path !== BASE)
        await cache.addAll(
          assets.map((path) => new Request(path, { credentials: 'omit', cache: 'reload' })),
        )
        await cache.put(BASE, home)
      } catch (error) {
        await caches.delete(current)
        throw error
      }
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('message', (event) => {
  if (event.data === 'ascend-version') event.ports[0]?.postMessage(VERSION)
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
        const target = url.searchParams.get('ascend-update')
        if (cached && target === VERSION) return cached
        const controller = new AbortController()
        const timer = cached && setTimeout(() => controller.abort(), target ? 12000 : 3500)
        try {
          const response = await fetch(request, { signal: controller.signal, cache: 'no-store' })
          if (response.ok) return response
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

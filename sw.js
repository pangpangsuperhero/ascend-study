const VERSION='001c890fcd21819e', BASE='/ascend-study/', SHELL=["/ascend-study/assets/app-EUGWQBSV.js","/ascend-study/assets/app-6Q2FPTPA.css","/ascend-study/assets/summit-192.png","/ascend-study/assets/summit-512.png","/ascend-study/assets/avatar.svg","/ascend-study/assets/core.svg","/ascend-study/assets/mark.svg","/ascend-study/assets/orbit.svg","/ascend-study/apple-touch-icon.png","/ascend-study/manifest.webmanifest","/ascend-study/"];
// build-ios.mjs prepends a content version and the list of public shell paths.
// User data, invitation codes and API responses never enter the shell cache.
// Cache Storage spans all projects on one GitHub Pages origin. Only prune
// caches belonging to this deployment. Preserve the old root namespace.
const prefix = BASE === '/' ? 'ascend-iphone-shell-' : 'ascend-iphone:' + BASE + ':'
const current = prefix + VERSION
// A browser may replace its service worker even if the learner chose Later.
// Keep their chosen HTML separate from the most recently prepared shell.
const selection = prefix + 'selected'
const files = new Set(SHELL)
function buildOf(html) {
  return /<meta name="ascend-release" content="\d+\.\d+\.\d+\+([a-f0-9]{16})">/.exec(html)?.[1]
}

async function chosenBuild() {
  const home = await caches.match(BASE, { cacheName: selection })
  return home && buildOf(await home.text())
}

async function selectBuild() {
  const cache = await caches.open(current)
  const home = await cache.match(BASE)
  if (!home || buildOf(await home.clone().text()) !== VERSION) throw Error('Inconsistent shell')
  const paths = new Set((await cache.keys()).map((request) => new URL(request.url).pathname))
  if (!SHELL.every((path) => paths.has(path))) throw Error('Incomplete shell')
  await (await caches.open(selection)).put(BASE, home)
}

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
        if (!home.ok || buildOf(html) !== VERSION) throw Error('Inconsistent shell')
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
  if (!event.data?.select || !event.source?.url?.startsWith(self.registration.scope)) return
  if (event.data.select !== VERSION) return event.ports[0]?.postMessage(null)
  event.waitUntil(
    selectBuild().then(
      () => event.ports[0]?.postMessage(VERSION),
      () => event.ports[0]?.postMessage(null),
    ),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Bootstrap installations and the migration from the pre-choice worker.
      const previous = await chosenBuild()
      if (!previous || !(await caches.has(prefix + previous))) await selectBuild()
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && ![selection, current, prefix + previous].includes(key))
          await caches.delete(key)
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
        // A query string alone never grants consent to switch builds.
        const cached = await caches.match(BASE, { cacheName: selection })
        return (
          cached ||
          (await caches.match(BASE, { cacheName: current })) ||
          fetch(request, { cache: 'no-store' })
        )
      })(),
    )
    return
  }
  if (url.pathname === BASE || url.search) return
  const asset = /^assets\/app-[A-Z0-9]+\.(js|css)$/.test(url.pathname.slice(BASE.length))
  if (!files.has(url.pathname) && !asset) return
  event.respondWith(
    (async () => {
      const selected = await chosenBuild()
      const hit = selected && (await caches.match(url.pathname, { cacheName: prefix + selected }))
      return hit || (await caches.match(url.pathname, { cacheName: current })) || fetch(request)
    })(),
  )
})

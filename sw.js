const VERSION='b28c3169a3648911', BASE='/ascend-study/', SHELL=["/ascend-study/assets/app-IEPNLERF.js","/ascend-study/assets/app-DOYAYTBR.css","/ascend-study/assets/summit-192.png","/ascend-study/assets/summit-512.png","/ascend-study/assets/avatar.svg","/ascend-study/assets/core.svg","/ascend-study/assets/mark.svg","/ascend-study/assets/orbit.svg","/ascend-study/apple-touch-icon.png","/ascend-study/manifest.webmanifest","/ascend-study/"];
const ASSETS={"/ascend-study/assets/app-IEPNLERF.js":[806369,"pnU5S2T5SEvVYDDs0FJChztojj41YeTCCUOtd567nbI="],"/ascend-study/assets/app-DOYAYTBR.css":[124767,"BSzKcKcg4lktJRPLGiYv1HZiAvZGst71TOy7l+2uwTQ="],"/ascend-study/assets/summit-192.png":[33014,"lzktL46Ssc/7ETsGfCMOkGtDRzLzJmwsfp1EsvjW7wQ="],"/ascend-study/assets/summit-512.png":[154711,"RTWl+yXMtniIXN9QXwvmgt03TDDY4X87S3FuSRr+lrM="],"/ascend-study/assets/avatar.svg":[1268,"qZxkbnG8cta2jsB5wRY3Naz9wADTSbi9L2Cvp0x5fqg="],"/ascend-study/assets/core.svg":[1339,"1o/H0I0V9579Swk4A/FJO6H5aSPzqSkvc43ut6K3mE8="],"/ascend-study/assets/mark.svg":[716,"1S4aAb8fK9Bg5OO28exnaNyrUSplpWutg8LyaR6M5Ws="],"/ascend-study/assets/orbit.svg":[1526,"3vOj0tRABfIYR0mGKqdvwbQn2rfmuhAMgfb4tx2xvcw="],"/ascend-study/apple-touch-icon.png":[30216,"S50dKFf1mp+Yj37oY+UPgCI5HFm1/gsHCTp5ZugRXCg="],"/ascend-study/manifest.webmanifest":[574,"v8xZa8Tlb4gxtcKQHHpbH+43sM4sbn9jtTX+YMDLtMM="]};
// build-ios.mjs prepends VERSION, BASE, SHELL and the decoded asset sizes/digests.
// Only public static files are cached. A browser can install a new worker
// without permission to switch the learner's current app.
const prefix = BASE === '/' ? 'ascend-iphone-shell-' : 'ascend-iphone:' + BASE + ':'
const selection = prefix + 'selected'
const current = prefix + VERSION
const partial = prefix + 'partial:' + VERSION
const core = SHELL.filter((path) => /\.(js|css)$/.test(path))
const extras = SHELL.filter((path) => path !== BASE && !core.includes(path))
const total = core.reduce((sum, path) => sum + ASSETS[path][0], 0)
const types = {
  js: 'application/javascript',
  css: 'text/css',
  png: 'image/png',
  svg: 'image/svg+xml',
  webmanifest: 'application/manifest+json',
}
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const cached = (name, path) => caches.match(path, { cacheName: name })

function buildOf(html) {
  return /<meta name="ascend-release" content="\d+\.\d+\.\d+\+([a-f0-9]{16})">/.exec(html)?.[1]
}
async function chosenBuild() {
  const home = await cached(selection, BASE)
  return home && buildOf(await home.text())
}
async function matches(bytes, path) {
  const [size, digest] = ASSETS[path]
  if (bytes.length !== size) return false
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return btoa(String.fromCharCode(...new Uint8Array(hash))) === digest
}
function assetResponse(path, bytes) {
  return new Response(bytes, { headers: { 'Content-Type': types[path.split('.').pop()] } })
}
const request = { credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer' }
async function put(cache, path, response) {
  try {
    await cache.put(path, response)
  } catch {
    throw Error('storage')
  }
}

// Progress covers JS and CSS, including verified files already in the cache.
const listeners = new Set()
const sizes = new Map()
let lastProgress
function report(path, size, retry = 0) {
  sizes.set(path, size)
  const done = [...sizes.values()].reduce((sum, value) => sum + value, 0)
  lastProgress = { type: 'progress', done, total, retry }
  for (const port of listeners) port.postMessage(lastProgress)
}

// Save a prefix on interruption and every 128 KiB. Only the final validated
// 200 response is served to a page. A 200 in response to Range starts afresh.
async function download(path, cache, parts, attempt) {
  const size = ASSETS[path][0]
  const bytes = new Uint8Array(size)
  const saved = await parts.match(path)
  let filled = 0
  if (saved) {
    const prefix = new Uint8Array(await saved.arrayBuffer())
    if (prefix.length < size) {
      bytes.set(prefix)
      filled = prefix.length
    }
  }
  let stored = filled
  const controller = new AbortController()
  let timer
  function reset() {
    clearTimeout(timer)
    timer = setTimeout(() => controller.abort(), 12000)
  }
  async function checkpoint() {
    if (filled > stored && filled < size) {
      await put(parts, path, new Response(bytes.slice(0, filled)))
      stored = filled
    }
  }
  // Some proxies compress partial responses incorrectly. Fall back to a
  // normal request on the last attempt, still requiring the same digest.
  const ranged = filled > 0 && attempt < 2
  report(path, filled, attempt)
  try {
    reset()
    const response = await fetch(path, {
      ...request,
      signal: controller.signal,
      headers: ranged ? { Range: 'bytes=' + filled + '-' } : {},
    })
    if (response.status === 206 && ranged) {
      const range = response.headers.get('Content-Range')
      if (range !== 'bytes ' + filled + '-' + (size - 1) + '/' + size) throw Error('range')
    } else if (response.status === 200) {
      filled = 0
    } else throw Error('network')
    const reader = response.body.getReader()
    while (true) {
      reset()
      const { done, value } = await reader.read()
      if (done) break
      if (filled + value.length > size) throw Error('verify')
      bytes.set(value, filled)
      filled += value.length
      report(path, filled)
      if (filled - stored >= 131072) await checkpoint()
    }
    if (filled < size) throw Error('network')
    if (!(await matches(bytes, path))) throw Error('verify')
    await put(cache, path, assetResponse(path, bytes))
    await parts.delete(path)
  } catch (error) {
    controller.abort()
    if (error.message === 'verify') {
      await parts.delete(path)
      report(path, 0)
    } else if (error.message !== 'storage') await checkpoint()
    throw error
  } finally {
    clearTimeout(timer)
  }
}

async function retry(action) {
  for (let i = 0; i < 3; i++) {
    try {
      return await action(i)
    } catch (error) {
      if (i === 2 || ['mixed', 'storage'].includes(error.message)) throw error
      await wait(i === 0 ? 650 : 1600)
    }
  }
}
async function ensureHome(cache) {
  if (await cache.match(BASE)) return
  const home = await fetch(BASE + '?ascend-install=' + VERSION, {
    ...request,
    signal: AbortSignal.timeout(10000),
  })
  if (!home.ok) throw Error('network')
  const html = await home.clone().text()
  if (buildOf(html) !== VERSION || !core.every((path) => html.includes('"' + path + '"')))
    throw Error('mixed')
  await put(cache, BASE, home)
}
async function prepareFiles() {
  const cache = await caches.open(current)
  const parts = await caches.open(partial)
  const active = await chosenBuild()
  await retry((attempt) => {
    if (attempt) report(BASE, 0, attempt)
    return ensureHome(cache)
  })
  // Keep successful files when a different download fails. Wait for both
  // writers to finish so a retry never races a previous partial write.
  const jobs = await Promise.allSettled(
    core.map(async (path) => {
      let hit = await cache.match(path)
      if (!hit && active && active !== VERSION) hit = await cached(prefix + active, path)
      if (hit) {
        const bytes = new Uint8Array(await hit.arrayBuffer())
        if (await matches(bytes, path)) {
          if (!(await cache.match(path))) await put(cache, path, assetResponse(path, bytes))
          report(path, bytes.length)
          return
        }
        await cache.delete(path)
      }
      await retry((i) => download(path, cache, parts, i))
    }),
  )
  const failed = jobs.find((job) => job.status === 'rejected')
  if (failed) throw failed.reason
  await caches.delete(partial)
}
let pending
function prepare() {
  if (!pending) {
    sizes.clear()
    lastProgress = null
    pending = prepareFiles().finally(() => {
      pending = null
    })
  }
  return pending
}

// Icons and decoration can be restored from the previous public cache or
// fetched later. Neither installation nor the confirmation waits for them.
let decorating
function warmExtras(previous) {
  if (!decorating)
    decorating = (async () => {
      const cache = await caches.open(current)
      const active = previous || (await chosenBuild())
      await Promise.allSettled(
        extras.map(async (path) => {
          if (await cache.match(path)) return
          const copy = active && (await cached(prefix + active, path))
          if (copy) {
            const bytes = new Uint8Array(await copy.arrayBuffer())
            if (await matches(bytes, path)) return put(cache, path, assetResponse(path, bytes))
          }
          const res = await fetch(path, { ...request, signal: AbortSignal.timeout(6500) })
          if (!res.ok) return
          const bytes = new Uint8Array(await res.arrayBuffer())
          if (await matches(bytes, path)) await put(cache, path, assetResponse(path, bytes))
        }),
      )
    })()
      .catch(() => {})
      .finally(() => {
        decorating = null
      })
  return decorating
}
async function selectBuild() {
  const cache = await caches.open(current)
  const home = await cache.match(BASE)
  if (!home || buildOf(await home.clone().text()) !== VERSION) throw Error('mixed')
  for (const path of core) {
    const response = await cache.match(path)
    if (!response || !(await matches(new Uint8Array(await response.arrayBuffer()), path)))
      throw Error('verify')
  }
  await put(await caches.open(selection), BASE, home)
}

// Do not block activation on a download when v5.2.0 already has a working
// shell. That client has an immutable 30 s deadline including cloud sync.
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const previous = await chosenBuild()
      if (!previous || !(await caches.has(prefix + previous))) await prepare()
      await self.skipWaiting()
    })(),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const previous = await chosenBuild()
      if (!previous || !(await caches.has(prefix + previous))) await selectBuild()
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && ![selection, current, partial, prefix + previous].includes(key))
          await caches.delete(key)
      }
      await self.clients.claim()
    })(),
  )
})

async function handleMessage(event, port) {
  const message = event.data
  const caller = event.source?.url || (event.source?.id && (await self.clients.get(event.source.id))?.url)
  if (!caller?.startsWith(self.registration.scope)) return port.postMessage(null)
  if (message === 'ascend-version') return port.postMessage(VERSION)
  if (message?.prepare === VERSION) {
    listeners.add(port)
    try {
      const job = prepare()
      if (lastProgress) port.postMessage(lastProgress)
      await job
      port.postMessage({ type: 'ready', build: VERSION })
    } catch (error) {
      port.postMessage({ type: 'failure', code: error.message })
    } finally {
      listeners.delete(port)
    }
    return
  }
  if (message?.select !== VERSION) return port.postMessage(null)
  if (!message.prepared) {
    // Legacy clients send only { select }. Reply promptly on slow links,
    // finish staging in the background, and never commit after a timeout.
    const job = prepare().then(
      () => true,
      () => false,
    )
    if (!(await Promise.race([job, wait(16000).then(() => false)]))) {
      port.postMessage(null)
      await job
      return
    }
  }
  const previous = await chosenBuild()
  await selectBuild()
  port.postMessage(VERSION)
  await warmExtras(previous)
}
self.addEventListener('message', (event) => {
  const port = event.ports[0]
  if (!port) return
  event.waitUntil(handleMessage(event, port).catch(() => port.postMessage(null)))
})

// Warm a newer candidate when an older pinned app reopens. Version checks
// always go straight to the network; no private URLs enter Cache Storage.
let primed = false
async function prime() {
  if (primed) return
  primed = true
  try {
    const selected = await chosenBuild()
    if (selected !== VERSION) await prepare()
    await warmExtras()
  } catch {
    primed = false
  }
}
self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE)) return
  if (request.mode === 'navigate') {
    if (![BASE, BASE + 'index.html'].includes(url.pathname)) return
    event.respondWith(
      (async () => {
        const active = await cached(selection, BASE)
        if (active) return active
        return fetch(request, { cache: 'no-store' }).catch(
          async () => (await cached(current, BASE)) || Response.error(),
        )
      })(),
    )
    event.waitUntil(prime())
    return
  }
  if (url.pathname === BASE && url.searchParams.has('ascend-check')) event.waitUntil(prime())
  if (url.pathname === BASE || url.search) return
  const asset = /^assets\/app-[A-Z0-9]+\.(js|css)$/.test(url.pathname.slice(BASE.length))
  if (!SHELL.includes(url.pathname) && !asset) return
  event.respondWith(
    (async () => {
      const selected = await chosenBuild()
      const hit = selected && (await cached(prefix + selected, url.pathname))
      return hit || (await cached(current, url.pathname)) || fetch(request)
    })(),
  )
})

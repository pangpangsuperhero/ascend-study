const VERSION='07480022e324d4d8', BASE='/ascend-study/', SHELL=["/ascend-study/assets/app-HY7EW6AM.js","/ascend-study/assets/app-HR6V7WMT.css","/ascend-study/assets/summit-192.png","/ascend-study/assets/summit-512.png","/ascend-study/assets/avatar.svg","/ascend-study/assets/core.svg","/ascend-study/assets/mark.svg","/ascend-study/assets/orbit.svg","/ascend-study/apple-touch-icon.png","/ascend-study/manifest.webmanifest","/ascend-study/"];
const ASSETS={"/ascend-study/assets/app-HY7EW6AM.js":[943322,"jzz4mOknuU8jrmsb2W5FT055qxwWvVRjQGezUyhnPag="],"/ascend-study/assets/app-HR6V7WMT.css":[143494,"+bXIcm0guTwehm5GqD83pvwII4+rKj9H0lNkbV0DOr8="],"/ascend-study/assets/summit-192.png":[33014,"lzktL46Ssc/7ETsGfCMOkGtDRzLzJmwsfp1EsvjW7wQ="],"/ascend-study/assets/summit-512.png":[154711,"RTWl+yXMtniIXN9QXwvmgt03TDDY4X87S3FuSRr+lrM="],"/ascend-study/assets/avatar.svg":[1268,"qZxkbnG8cta2jsB5wRY3Naz9wADTSbi9L2Cvp0x5fqg="],"/ascend-study/assets/core.svg":[1339,"1o/H0I0V9579Swk4A/FJO6H5aSPzqSkvc43ut6K3mE8="],"/ascend-study/assets/mark.svg":[716,"1S4aAb8fK9Bg5OO28exnaNyrUSplpWutg8LyaR6M5Ws="],"/ascend-study/assets/orbit.svg":[1526,"3vOj0tRABfIYR0mGKqdvwbQn2rfmuhAMgfb4tx2xvcw="],"/ascend-study/apple-touch-icon.png":[30216,"S50dKFf1mp+Yj37oY+UPgCI5HFm1/gsHCTp5ZugRXCg="],"/ascend-study/manifest.webmanifest":[574,"v8xZa8Tlb4gxtcKQHHpbH+43sM4sbn9jtTX+YMDLtMM="]};
// build-ios.mjs prepends VERSION, BASE, SHELL and the decoded asset sizes/digests.
// Only public static files are cached. A browser can install a new worker
// without permission to switch the learner's current app.
const prefix = BASE === '/' ? 'ascend-iphone-shell-' : 'ascend-iphone:' + BASE + ':'
const selection = prefix + 'selected'
const recovery = prefix + 'recovery'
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
const cached = (name, path) => caches.match(path, { cacheName: name }).catch(() => undefined)
const buildID = (id) => typeof id === 'string' && /^[a-f0-9]{16}$/.test(id)
const bundle = (path) =>
  path.startsWith(BASE) && /^assets\/app-[A-Z0-9]+\.(js|css)$/.test(path.slice(BASE.length))

function buildOf(html) {
  return /<meta name="ascend-release" content="\d+\.\d+\.\d+\+([a-f0-9]{16})">/.exec(html)?.[1]
}
// A cache hit can belong to a partial deployment. Validate the release and
// both asset paths before serving a shell or trusting a staged home.
async function inspect(response, expected) {
  if (response?.status !== 200) return
  try {
    const html = await response.clone().text()
    const id = buildOf(html)
    if (!id || (expected && id !== expected)) return
    const js = /<script\b[^>]*\bsrc="([^"]+)"/i.exec(html)?.[1]
    const css = /<link\b[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+)"/i.exec(html)?.[1]
    if (!bundle(js || '') || !js.endsWith('.js') || !bundle(css || '') || !css.endsWith('.css')) return
    const paths = [css, js]
    if (id === VERSION && !core.every((path) => paths.includes(path))) return
    return { id, response, paths }
  } catch {}
}
async function chosen() {
  return (await inspect(await cached(selection, BASE))) || inspect(await cached(recovery, BASE))
}
async function chosenBuild() {
  return (await chosen())?.id
}
async function matches(bytes, path) {
  const [size, digest] = ASSETS[path]
  if (bytes.length !== size) return false
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return btoa(String.fromCharCode(...new Uint8Array(hash))) === digest
}
async function findBundle(path, names) {
  for (const name of new Set(names)) {
    if (!name) continue
    const response = await cached(name, path)
    if (response?.status !== 200) continue
    try {
      const bytes = new Uint8Array(await response.arrayBuffer())
      if (await matches(bytes, path)) return { name, response: assetResponse(path, bytes) }
    } catch {}
  }
}
function assetResponse(path, bytes) {
  return new Response(bytes, { headers: { 'Content-Type': types[path.split('.').pop()] } })
}
const request = {
  credentials: 'omit',
  cache: 'no-store',
  redirect: 'error',
  referrerPolicy: 'no-referrer',
  priority: 'low',
}
async function openCache(name) {
  try {
    return await caches.open(name)
  } catch {
    throw Error('storage')
  }
}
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
  for (const port of listeners) {
    try {
      port.postMessage(lastProgress)
    } catch {
      listeners.delete(port)
    }
  }
}

// Save a prefix on interruption and every 128 KiB. Only the final validated
// 200 response is served to a page. A 200 in response to Range starts afresh.
async function download(path, cache, parts, attempt) {
  const size = ASSETS[path][0]
  const bytes = new Uint8Array(size)
  const saved = await parts.match(path)
  let filled = 0
  if (saved) {
    const prefix = new Uint8Array(await saved.arrayBuffer().catch(() => new ArrayBuffer(0)))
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
      if (i === 2 || error.message === 'storage') throw error
      await wait(i === 0 ? 650 : 1600)
    }
  }
}
async function ensureHome(cache) {
  if (await inspect(await cache.match(BASE), VERSION)) return
  const saved =
    (await inspect(await cached(selection, BASE), VERSION)) ||
    (await inspect(await cached(recovery, BASE), VERSION))
  if (saved) return put(cache, BASE, saved.response)
  const home = await fetch(BASE + '?ascend-install=' + VERSION + '&attempt=' + crypto.randomUUID(), {
    ...request,
    signal: AbortSignal.timeout(10000),
  })
  if (!home.ok) throw Error('network')
  if (!(await inspect(home, VERSION))) throw Error('mixed')
  await put(cache, BASE, home)
}
async function prepareFiles() {
  const cache = await openCache(current)
  const active = await chosenBuild()
  await retry((attempt) => {
    if (attempt) report(BASE, 0, attempt)
    return ensureHome(cache)
  })
  // Verify reusable files before opening a network connection. Keep just
  // one low-priority transfer active so foreground study requests can run.
  const missing = []
  for (const path of core) {
    const hit = await findBundle(path, [current, active && prefix + active])
    if (hit) {
      if (hit.name !== current) await put(cache, path, hit.response)
      report(path, ASSETS[path][0])
    } else missing.push(path)
  }
  if (missing.length) {
    const parts = await openCache(partial)
    for (const path of missing) await retry((i) => download(path, cache, parts, i))
    await caches.delete(partial).catch(() => {})
  }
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
      const cache = await openCache(current)
      const active = previous || (await chosenBuild())
      for (const path of extras) {
        if (pending || listeners.size) break
        try {
          if (await cache.match(path)) continue
          const copy = active && (await cached(prefix + active, path))
          if (copy) {
            const bytes = new Uint8Array(await copy.arrayBuffer())
            if (await matches(bytes, path)) {
              await put(cache, path, assetResponse(path, bytes))
              continue
            }
          }
          const res = await fetch(path, { ...request, signal: AbortSignal.timeout(6500) })
          if (!res.ok) continue
          const bytes = new Uint8Array(await res.arrayBuffer())
          if (await matches(bytes, path)) await put(cache, path, assetResponse(path, bytes))
        } catch {}
      }
    })()
      .catch(() => {})
      .finally(() => {
        decorating = null
      })
  return decorating
}
// Keep one extra copy of only the tiny approved HTML, never another set
// of bundles. Repairing a missing pointer must not race an explicit switch.
let pinning = Promise.resolve()
function pin(home, confirmed = false) {
  const job = pinning.then(async () => {
    const active = await inspect(await cached(selection, BASE))
    const backup = await inspect(await cached(recovery, BASE))
    const prior = active || backup
    if (!confirmed && prior && prior.id !== home.id) return
    if (active?.id !== home.id) await put(await openCache(selection), BASE, home.response.clone())
    if (backup?.id !== home.id)
      await openCache(recovery)
        .then((cache) => put(cache, BASE, home.response.clone()))
        .catch(() => {})
  })
  pinning = job.catch(() => {})
  return job
}
async function selectBuild() {
  const home = await inspect(await cached(current, BASE), VERSION)
  if (!home) throw Error('mixed')
  for (const path of core) {
    if (!(await findBundle(path, [current]))) throw Error('verify')
  }
  await pin(home, true)
}

// Activation must never wait for the network. Existing clients (including
// v5.4) can contact the worker immediately, even during a slow prefetch.
let firstInstall = false
let running
self.addEventListener('install', (event) => {
  firstInstall = !self.registration.active
  event.waitUntil(self.skipWaiting())
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      if (firstInstall)
        firstInstall = !(await caches.keys().catch(() => [selection])).some((key) => key.startsWith(prefix))
      const previous = await chosen()
      if (previous) await pin(previous).catch(() => {})
      await self.clients.claim()
      // Best effort for clients predating the running message. Subsequent
      // fetch/message events extend the lifetime of this same shared job.
      prime()
      if (previous) trim(previous.id).catch(() => {})
    })(),
  )
})
async function trim(previous) {
  if ((await self.clients.matchAll({ type: 'window' })).length > 1) return
  for (const key of await caches.keys()) {
    if (!key.startsWith(prefix) || [current, partial, prefix + previous].includes(key)) continue
    if (/^(partial:)?[a-f0-9]{16}$/.test(key.slice(prefix.length))) await caches.delete(key)
  }
}

async function handleMessage(event, port) {
  const message = event.data
  const caller = event.source?.url || (event.source?.id && (await self.clients.get(event.source.id))?.url)
  if (!caller?.startsWith(self.registration.scope)) return port?.postMessage(null)
  if (!port) {
    if (!buildID(message?.running)) return
    running = message.running
    return prime()
  }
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
  if (!port && !buildID(event.data?.running)) return
  event.waitUntil(
    handleMessage(event, port).catch((error) =>
      port?.postMessage({ type: 'failure', code: error.message }),
    ),
  )
})

// The current worker is a candidate, not necessarily the approved app.
// Bootstrap only a first installation or the version already on screen.
let priming,
  lastPrime = 0
function prime() {
  if (priming) return priming
  if (Date.now() - lastPrime < 30000) return Promise.resolve()
  priming = (async () => {
    let selected = await chosen()
    if (!selected && running) selected = await inspect(await cached(prefix + running, BASE), running)
    if (selected) await pin(selected)
    if (selected?.id !== VERSION) await prepare()
    if (!selected && (running ? running === VERSION : firstInstall)) {
      const home = await inspect(await cached(current, BASE), VERSION)
      if (home) await pin(home)
    }
    lastPrime = Date.now()
    await warmExtras(selected?.id)
  })()
    .catch(() => {})
    .finally(() => {
      priming = null
    })
  return priming
}

// A previously approved bundle may be evicted independently of its HTML.
// Request that exact immutable URL; never substitute a newer JS or CSS file.
async function serveAsset(event, path) {
  const selected = await chosen()
  const name = selected && prefix + selected.id
  const prior = name && (await cached(name, path))
  const hit = prior || (name !== current && (await cached(current, path)))
  if (hit?.status === 200) return hit
  const response = await fetch(event.request)
  if (response.status === 200 && selected?.paths.includes(path)) {
    const copy = response.clone()
    event.waitUntil(
      (async () => {
        const bytes = new Uint8Array(await copy.arrayBuffer())
        if (
          ASSETS[path]
            ? !(await matches(bytes, path))
            : !bytes.length || !/javascript|text\/css/i.test(copy.headers.get('Content-Type'))
        )
          return
        await put(await openCache(name), path, assetResponse(path, bytes))
      })().catch(() => {}),
    )
  }
  return response
}

// Only public shell URLs enter Cache Storage. Checks and API requests always
// bypass it, including on installations that share an origin with the API.
self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE)) return
  if (request.mode === 'navigate') {
    if (![BASE, BASE + 'index.html'].includes(url.pathname)) return
    event.respondWith(
      (async () => {
        const active = await chosen()
        if (active) return active.response
        const id = running || (firstInstall && VERSION)
        const prior = id && (await inspect(await cached(prefix + id, BASE), id))
        if (prior) return prior.response
        return fetch(request, { cache: 'no-store' })
      })(),
    )
    event.waitUntil(prime())
    return
  }
  if (url.pathname === BASE && url.searchParams.has('ascend-check')) event.waitUntil(prime())
  if (url.pathname === BASE || url.search) return
  if (!SHELL.includes(url.pathname) && !bundle(url.pathname)) return
  event.respondWith(serveAsset(event, url.pathname))
})

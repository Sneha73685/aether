#!/usr/bin/env node
/**
 * End-to-end browser smoke test for the full Aether user journey, run
 * against a production build (`vite preview`), not the dev server.
 *
 * Uses the `playwright` library directly (already a devDependency for the
 * benchmark harness) rather than adding @playwright/test. Chromium runs
 * headless with SwiftShader WebGL and a synthetic camera, so this checks
 * behavior and lifecycle — it says nothing about real-GPU performance or
 * how the scenes look on real hardware (see docs/benchmarks for that).
 *
 * The page is instrumented before any app code runs to count:
 *   - getUserMedia calls and whether every acquired track ends up stopped
 *   - WebGL contexts created vs. released (webglcontextlost)
 *   - requestAnimationFrame calls per second (a leaked render loop keeps
 *     ticking on the Studio page after a simulation is closed)
 * plus console errors, uncaught page errors, and failed network requests.
 *
 * Usage:
 *   npm run smoke
 *   npm run smoke -- --skip-build --headed --screenshots=/tmp/aether-shots
 */
import { execFileSync, spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '../..')

const args = {
  skipBuild: process.argv.includes('--skip-build'),
  headed: process.argv.includes('--headed'),
  port: 4174,
  screenshots: null,
}
for (const raw of process.argv.slice(2)) {
  const match = /^--([\w-]+)=(.*)$/.exec(raw)
  if (match?.[1] === 'port') args.port = Number(match[2])
  if (match?.[1] === 'screenshots') args.screenshots = path.resolve(match[2])
}

const BROWSER_ARGS = [
  '--use-fake-device-for-media-stream',
  '--use-fake-ui-for-media-stream',
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist',
]

/** Installed before any page script. Plain browser JS — no app imports. */
function instrument() {
  const probe = { gumCalls: 0, tracks: [], contextsCreated: 0, contextsLost: 0, rafCalls: 0 }
  window.__aetherProbe = probe

  const md = navigator.mediaDevices
  if (md?.getUserMedia) {
    const original = md.getUserMedia.bind(md)
    md.getUserMedia = async (constraints) => {
      probe.gumCalls++
      const stream = await original(constraints)
      probe.tracks.push(...stream.getTracks())
      return stream
    }
  }

  // A context counts as released on whichever comes first: its
  // webglcontextlost event, or an explicit WEBGL_lose_context.loseContext()
  // call (what three's forceContextLoss() uses). The explicit call matters
  // for throwaway canvases, which can be garbage-collected before their
  // asynchronous lost event is ever dispatched.
  const released = new WeakSet()
  const markReleased = (canvas) => {
    if (released.has(canvas)) return
    released.add(canvas)
    probe.contextsLost++
  }
  const originalGetContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    const ctx = originalGetContext.call(this, type, ...rest)
    if (ctx && /webgl/.test(type) && !this.__aetherCounted) {
      this.__aetherCounted = true
      probe.contextsCreated++
      const canvas = this
      canvas.addEventListener('webglcontextlost', () => {
        markReleased(canvas)
      })
      const originalGetExtension = ctx.getExtension.bind(ctx)
      ctx.getExtension = (name) => {
        const ext = originalGetExtension(name)
        if (ext && name === 'WEBGL_lose_context' && !ext.__aetherWrapped) {
          ext.__aetherWrapped = true
          const originalLose = ext.loseContext.bind(ext)
          ext.loseContext = () => {
            markReleased(canvas)
            originalLose()
          }
        }
        return ext
      }
    }
    return ctx
  }

  const originalRaf = window.requestAnimationFrame.bind(window)
  window.requestAnimationFrame = (cb) => {
    probe.rafCalls++
    return originalRaf(cb)
  }
}

const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`)
}

function waitForServer(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  const poll = async () => {
    try {
      if ((await fetch(url)).ok) return
    } catch {
      // not up yet
    }
    if (Date.now() > deadline) throw new Error(`Preview server not ready at ${url}`)
    await sleep(300)
    return poll()
  }
  return poll()
}

const probe = (page) => page.evaluate(() => window.__aetherProbe)
const liveTracks = (page) =>
  page.evaluate(() => window.__aetherProbe.tracks.filter((t) => t.readyState === 'live').length)

async function rafPerSecond(page) {
  const before = (await probe(page)).rafCalls
  await sleep(1000)
  return (await probe(page)).rafCalls - before
}

async function shot(page, name) {
  if (!args.screenshots) return
  await page.screenshot({ path: path.join(args.screenshots, `${name}.png`) })
}

async function noHorizontalOverflow(page) {
  return page.evaluate(() => {
    const el = document.querySelector('.studio') ?? document.documentElement
    return el.scrollWidth <= el.clientWidth + 1
  })
}

/** Opens a module from Studio and exercises it. */
async function exerciseModule(page, { card, kind, label, keys, expectedIds }) {
  await page.getByRole('button', { name: card }).click()
  await page.waitForSelector('canvas', { timeout: 30000 })
  check(`${label}: URL reflects module`, new URL(page.url()).search === `?simulation=${kind}`)
  check(`${label}: document title`, (await page.title()).includes('Aether'), await page.title())

  await page.waitForFunction(() => /particles: [1-9]\d*/.test(document.body.innerText), null, {
    timeout: 30000,
  })
  const count = /particles: (\d+)/.exec(await page.evaluate(() => document.body.innerText))[1]
  check(`${label}: simulation registered and stepping`, Number(count) > 0, `${count} bodies`)

  const fpsText = await page.evaluate(() => /(\d+) fps/.exec(document.body.innerText)?.[1])
  check(`${label}: render loop running`, Number(fpsText) > 0, `${fpsText} fps (SwiftShader)`)

  // Keyboard switching.
  for (let i = 0; i < keys.length; i++) {
    await page.keyboard.press(keys[i])
    await page.waitForFunction(
      (id) => document.body.innerText.includes(`interaction: ${id}`),
      expectedIds[i],
      { timeout: 15000 },
    )
  }
  check(`${label}: keyboard switches all ${keys.length} interactions`, true)
  check(
    `${label}: overlay key hint matches module`,
    (await page.evaluate(() => document.body.innerText)).includes(`[1-${keys.length}]`),
  )

  // On-screen panel switching.
  const panelButtons = page.getByRole('toolbar', { name: 'Interaction mode' }).getByRole('button')
  check(
    `${label}: panel shows one button per interaction`,
    (await panelButtons.count()) === keys.length,
  )
  await panelButtons.first().click()
  await page.waitForFunction(
    (id) => document.body.innerText.includes(`interaction: ${id}`),
    expectedIds[0],
    { timeout: 15000 },
  )
  check(`${label}: panel button activates interaction`, true)

  // Orbit drag on the canvas.
  const box = await page.locator('canvas').boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 40, { steps: 8 })
  await page.mouse.up()

  // Hand tracking with Chromium's synthetic camera: proves the camera +
  // MediaPipe pipeline starts. The fake feed contains no hand, so gesture
  // recognition itself is not exercised here.
  let handStatus = 'unknown'
  try {
    await page.waitForFunction(() => /hand: (running|error)/.test(document.body.innerText), null, {
      timeout: 45000,
    })
    handStatus = /hand: (\w+)/.exec(await page.evaluate(() => document.body.innerText))[1]
  } catch {
    handStatus = /hand: (\w+)/.exec(await page.evaluate(() => document.body.innerText))?.[1]
  }
  check(
    `${label}: hand-tracking pipeline starts (fake camera)`,
    handStatus === 'running',
    handStatus,
  )
  check(`${label}: camera acquired`, (await liveTracks(page)) > 0)
  await shot(page, `${kind}`)

  await page.getByRole('button', { name: 'Back to Studio' }).click()
  await page.getByRole('heading', { name: 'Aether Studio' }).waitFor()
  await sleep(500)
  check(`${label}: back to Studio clears URL`, new URL(page.url()).search === '')
  check(`${label}: camera tracks stopped after leaving`, (await liveTracks(page)) === 0)
  const p = await probe(page)
  check(
    `${label}: WebGL context released`,
    p.contextsCreated === p.contextsLost,
    `${p.contextsCreated} created / ${p.contextsLost} lost`,
  )
  const raf = await rafPerSecond(page)
  check(`${label}: no animation loop left running on Studio`, raf <= 1, `${raf} rAF/s`)
}

async function main() {
  if (!args.skipBuild) {
    console.log('Building production bundle...')
    execFileSync('npm', ['run', 'build'], { cwd: REPO_ROOT, stdio: 'inherit' })
  }
  if (args.screenshots) await mkdir(args.screenshots, { recursive: true })

  // Vite's own entry script under the current Node, not `npx vite`: on
  // Linux, killing an npx wrapper doesn't reliably reach the server it
  // spawned, and the orphan's open pipes keep this script from exiting.
  const viteBin = path.join(REPO_ROOT, 'node_modules/vite/bin/vite.js')
  const preview = spawn(
    process.execPath,
    [viteBin, 'preview', '--port', String(args.port), '--strictPort'],
    { cwd: REPO_ROOT, stdio: 'ignore' },
  )
  const baseUrl = `http://localhost:${args.port}`
  const browser = await chromium.launch({ headless: !args.headed, args: BROWSER_ARGS })

  try {
    await waitForServer(baseUrl, 30000)
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    await context.grantPermissions(['camera'])
    await context.addInitScript(instrument)

    const consoleErrors = []
    const failedRequests = []
    const watch = (page) => {
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text())
      })
      page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`))
      page.on('requestfailed', (req) =>
        failedRequests.push(`${req.url()} (${req.failure()?.errorText})`),
      )
      page.on('response', (res) => {
        if (res.status() >= 400) failedRequests.push(`${res.url()} (${res.status()})`)
      })
    }

    const page = await context.newPage()
    watch(page)

    // 1-3. Studio loads without touching the camera or the 3D stack.
    const studioRequests = []
    page.on('request', (req) => studioRequests.push(req.url()))
    await page.goto(baseUrl, { waitUntil: 'networkidle' })
    await page.getByRole('heading', { name: 'Aether Studio' }).waitFor()
    check('Studio: landing page renders', true)
    check('Studio: no camera request', (await probe(page)).gumCalls === 0)
    check(
      'Studio: 3D vendor chunk not downloaded',
      !studioRequests.some((u) => /three-vendor|SimulationHost/.test(u)),
    )
    check('Studio: no canvas / WebGL context', (await probe(page)).contextsCreated === 0)
    check('Studio: no horizontal overflow at 1280px', await noHorizontalOverflow(page))
    await shot(page, 'studio-desktop')

    // 14. Coming Soon cards.
    const comingSoon = page.getByRole('button', { name: /\(coming soon\)/ })
    check('Studio: three Coming Soon cards', (await comingSoon.count()) === 3)
    let allDisabled = true
    for (let i = 0; i < 3; i++) allDisabled &&= await comingSoon.nth(i).isDisabled()
    check('Studio: Coming Soon cards are disabled', allDisabled)
    await comingSoon.first().click({ force: true })
    check('Studio: clicking Coming Soon does nothing', new URL(page.url()).search === '')

    // 4-13. Each module.
    await exerciseModule(page, {
      card: 'Launch Particle Playground',
      kind: 'particles',
      label: 'Particles',
      keys: ['1', '2', '3', '4', '5', '6'],
      expectedIds: ['attract', 'repel', 'vortex', 'grab', 'shockwave', 'focus'],
    })
    await exerciseModule(page, {
      card: 'Launch Atlas',
      kind: 'galaxy',
      label: 'Galaxy',
      keys: ['1', '2', '3'],
      expectedIds: ['gravity-well', 'compression', 'density-wave'],
    })
    await exerciseModule(page, {
      card: 'Launch Flock',
      kind: 'boids',
      label: 'Boids',
      keys: ['1', '2', '3'],
      expectedIds: ['predator', 'leader', 'scatter'],
    })

    // 15. Browser history, refresh, direct URLs.
    await page.getByRole('button', { name: 'Launch Atlas' }).click()
    await page.waitForSelector('canvas')
    await page.goBack()
    await page.getByRole('heading', { name: 'Aether Studio' }).waitFor()
    check('History: Back returns to Studio', true)
    await page.goForward()
    await page.waitForSelector('canvas')
    check('History: Forward reopens module', new URL(page.url()).search === '?simulation=galaxy')
    await page.reload()
    await page.waitForSelector('canvas')
    check('Refresh: stays on the module', new URL(page.url()).search === '?simulation=galaxy')
    await page.goBack()
    await page.getByRole('heading', { name: 'Aether Studio' }).waitFor()
    await sleep(500)
    check('History: camera released after Back', (await liveTracks(page)) === 0)

    const direct = await context.newPage()
    watch(direct)
    await direct.goto(`${baseUrl}/?simulation=boids&count=300`)
    await direct.waitForFunction(() => document.body.innerText.includes('particles: 300'), null, {
      timeout: 30000,
    })
    check('Direct URL: ?simulation=boids&count=300 launches boids with override', true)
    await direct.goto(`${baseUrl}/?simulation=particles&backend=cpu&count=2000`)
    await direct.waitForFunction(() => /particles: 2000/.test(document.body.innerText), null, {
      timeout: 30000,
    })
    check(
      'Direct URL: backend=cpu honoured',
      (await direct.evaluate(() => document.body.innerText)).includes('(cpu)'),
    )
    await direct.goto(`${baseUrl}/?simulation=nonsense`)
    await direct.waitForSelector('canvas')
    check('Direct URL: invalid module falls back to particles', true)
    const spaFallback = await fetch(`${baseUrl}/some/deep/path`)
    check('Server: unknown path still serves the app (SPA fallback)', spaFallback.ok)

    // Branding: every icon the page and manifest reference is served as the
    // right type (not the SPA fallback's HTML), and the manifest parses.
    const iconHrefs = await page.evaluate(() =>
      [...document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"]')].map(
        (link) => link.getAttribute('href'),
      ),
    )
    const manifestHref = await page.evaluate(() =>
      document.querySelector('link[rel="manifest"]')?.getAttribute('href'),
    )
    const manifest = manifestHref ? await (await fetch(`${baseUrl}${manifestHref}`)).json() : null
    const assetUrls = [...iconHrefs, ...(manifest?.icons ?? []).map((icon) => icon.src)]
    const badAssets = []
    for (const href of assetUrls) {
      const res = await fetch(`${baseUrl}${href}`)
      const type = res.headers.get('content-type') ?? ''
      if (!res.ok || !/image\//.test(type)) badAssets.push(`${href} (${res.status} ${type})`)
    }
    check(
      'Branding: favicon, touch icon and manifest icons all served as images',
      assetUrls.length >= 5 && badAssets.length === 0,
      badAssets.join(', ') || `${assetUrls.length} assets`,
    )
    check('Branding: manifest names the app Aether', manifest?.name === 'Aether Studio')
    const faviconSvg = await (await fetch(`${baseUrl}/favicon.svg`)).text()
    check('Branding: no scaffold (Vite) logo in favicon', !faviconSvg.includes('#863bff'))
    await direct.close()

    // 16. Repeated open/close cycles: leaks accumulate, so loop.
    const heapBefore = await page.evaluate(() => performance.memory?.usedJSHeapSize ?? 0)
    for (let i = 0; i < 5; i++) {
      await page.getByRole('button', { name: 'Launch Particle Playground' }).click()
      await page.waitForFunction(() => /particles: [1-9]/.test(document.body.innerText))
      await page.getByRole('button', { name: 'Back to Studio' }).click()
      await page.getByRole('heading', { name: 'Aether Studio' }).waitFor()
    }
    await sleep(1000)
    const cycled = await probe(page)
    check(
      'Lifecycle: 5 open/close cycles leave no WebGL context alive',
      cycled.contextsCreated === cycled.contextsLost,
      `${cycled.contextsCreated} created / ${cycled.contextsLost} lost`,
    )
    check('Lifecycle: no live camera tracks after cycles', (await liveTracks(page)) === 0)
    const raf = await rafPerSecond(page)
    check('Lifecycle: no leftover animation loops after cycles', raf <= 1, `${raf} rAF/s`)
    const cdp = await context.newCDPSession(page)
    await cdp.send('HeapProfiler.collectGarbage')
    const heapAfter = await page.evaluate(() => performance.memory?.usedJSHeapSize ?? 0)
    check(
      'Lifecycle: JS heap roughly stable across cycles',
      heapBefore === 0 || heapAfter < heapBefore * 2 + 20e6,
      `${(heapBefore / 1e6).toFixed(1)} MB -> ${(heapAfter / 1e6).toFixed(1)} MB after GC`,
    )

    // Error handling: simulation chunk fails to download.
    const offline = await context.newPage()
    await offline.route(/SimulationHost-.*\.js$/, (route) => route.abort())
    await offline.goto(`${baseUrl}/?simulation=galaxy`)
    await offline.getByRole('alert').waitFor({ timeout: 15000 })
    check(
      'Errors: failed chunk download shows recoverable error',
      (await offline.getByRole('alert').innerText()).includes('Could not load the simulation'),
    )
    await offline.getByRole('button', { name: 'Return to Studio' }).click()
    await offline.getByRole('heading', { name: 'Aether Studio' }).waitFor()
    check('Errors: error screen returns to Studio', true)
    await offline.close()

    // Error handling: no WebGL.
    const noGl = await context.newPage()
    await noGl.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        return /webgl/.test(type) ? null : original.call(this, type, ...rest)
      }
    })
    await noGl.goto(`${baseUrl}/?simulation=particles`)
    await noGl.getByRole('alert').waitFor({ timeout: 15000 })
    const noGlText = await noGl.getByRole('alert').innerText()
    check(
      'Errors: missing WebGL shows explanation',
      noGlText.includes('WebGL'),
      noGlText.split('\n')[0],
    )
    await noGl.waitForTimeout(500)
    await noGl.close()

    // Camera denied: simulation still runs, panel explains.
    const deniedContext = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    await deniedContext.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = () =>
        Promise.reject(new DOMException('Permission denied', 'NotAllowedError'))
    })
    const denied = await deniedContext.newPage()
    await denied.goto(`${baseUrl}/?simulation=galaxy`)
    await denied.getByText(/Camera unavailable/).waitFor({ timeout: 15000 })
    // The notice can appear before the overlay's first poll reports the
    // star count on a slow runner, so wait for the count rather than read it.
    const stillRunning = await denied
      .waitForFunction(() => /particles: [1-9]/.test(document.body.innerText), null, {
        timeout: 30000,
      })
      .then(() => true)
      .catch(() => false)
    check('Errors: denied camera keeps simulation running with a clear notice', stillRunning)
    await shot(denied, 'galaxy-camera-denied')
    await deniedContext.close()

    // Small screens.
    const mobile = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    })
    await mobile.grantPermissions(['camera'])
    const phone = await mobile.newPage()
    watch(phone)
    await phone.goto(baseUrl)
    await phone.getByRole('heading', { name: 'Aether Studio' }).waitFor()
    check('Mobile: Studio has no horizontal overflow at 390px', await noHorizontalOverflow(phone))
    await shot(phone, 'studio-mobile')
    await phone.getByRole('button', { name: 'Launch Flock' }).tap()
    await phone.waitForSelector('canvas')
    await phone.getByRole('toolbar', { name: 'Interaction mode' }).waitFor()
    await phone.getByRole('button', { name: /Scatter/ }).tap()
    check(
      'Mobile: interaction panel usable by touch',
      (await phone.getByRole('button', { name: /Scatter/ }).getAttribute('aria-pressed')) ===
        'true',
    )
    const panelBox = await phone.locator('.interaction-panel').boundingBox()
    const homeBox = await phone.getByRole('button', { name: 'Back to Studio' }).boundingBox()
    check(
      'Mobile: panel and Home button fit on screen',
      panelBox.x >= 0 && panelBox.x + panelBox.width <= 390 && homeBox.x + homeBox.width <= 390,
    )
    await phone.waitForTimeout(1500)
    await shot(phone, 'boids-mobile')
    await mobile.close()

    // MediaPipe's own CDN assets are external; report but don't fail on
    // those if this machine is offline.
    const appFailures = failedRequests.filter((u) => u.startsWith(baseUrl))
    check(
      'Network: no failed same-origin requests',
      appFailures.length === 0,
      appFailures.join(', '),
    )
    const external = failedRequests.filter((u) => !u.startsWith(baseUrl))
    if (external.length) console.log(`note: external request failures: ${external.join(', ')}`)

    // Expected noise: the deliberate error-path tests above log errors.
    const unexpected = consoleErrors.filter(
      (t) => !/Simulation failed to load|Error creating WebGL|WebGL context|ERR_FAILED/.test(t),
    )
    check(
      'Console: no unexpected errors',
      unexpected.length === 0,
      unexpected.slice(0, 5).join(' | '),
    )
  } finally {
    await browser.close()
    preview.kill()
  }

  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
  // Explicit exit: nothing should be left running, but a lingering handle
  // must not turn a finished run into a hung CI job.
  process.exit(failed.length ? 1 : 0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

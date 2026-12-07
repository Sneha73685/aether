#!/usr/bin/env node
/**
 * Particle-simulation performance benchmark harness (see
 * `docs/benchmarks/README.md`). Drives a real, headed Chromium (not
 * headless — headless Chromium falls back to a software GL rasterizer,
 * which would make the "gpu" backend's numbers meaningless) against a
 * production build of the app, across every requested backend/particle-
 * count combination, and records:
 *
 *   - "actual observed frame rate": raw requestAnimationFrame-to-
 *     requestAnimationFrame deltas sampled directly in the page, not the
 *     engine's own smoothed/rounded fps readout. This is the metric the
 *     methodology calls honestly comparable across backends.
 *   - `SimulationEngine`'s per-step CPU-side timing and the backend
 *     actually selected, both read straight off `DebugOverlay`'s rendered
 *     text — no source changes needed, since the overlay already surfaces
 *     both (see ARCHITECTURE.md's "DebugOverlay: one new line, not a
 *     redesign").
 *
 * Deliberately does not touch app source or write to the production
 * bundle: this is a standalone Node script (`npm run bench:particles`),
 * outside `src/`, that talks to the app only through its existing
 * `?backend=`/`?count=` URL contract and its existing debug overlay.
 *
 * Usage:
 *   npm run bench:particles
 *   npm run bench:particles -- --counts=10000,100000 --backends=cpu,gpu
 *   npm run bench:particles -- --skip-build --out=/tmp/results.json
 */
import { execFileSync, spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { computeFrameStats } from './stats.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '../..')

const DEFAULT_BACKENDS = ['cpu', 'gpu', 'auto']
const DEFAULT_COUNTS = [10000, 100000, 250000, 500000]

/** Chromium flags that let `getUserMedia` (MediaPipe's hand-tracking
 * camera request) resolve instantly with a synthetic video feed instead
 * of either hanging on a real permission prompt or requiring this
 * machine's actual webcam. The benchmark has no interest in hand
 * tracking — `HumanInputSystem.start()` failures are already caught and
 * swallowed by the app itself (see `HumanInputSystem.tsx`) — this just
 * keeps that codepath from stalling page load. */
const FAKE_CAMERA_ARGS = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']

function parseArgs(argv) {
  const args = {
    backends: DEFAULT_BACKENDS,
    counts: DEFAULT_COUNTS,
    warmupMs: 8000,
    sampleMs: 8000,
    port: 4173,
    deviceScaleFactor: 2,
    viewportWidth: 1280,
    viewportHeight: 720,
    skipBuild: false,
    out: path.join(REPO_ROOT, 'docs/benchmarks/results.json'),
  }
  for (const raw of argv.slice(2)) {
    if (raw === '--skip-build') {
      args.skipBuild = true
      continue
    }
    const match = /^--([\w-]+)=(.*)$/.exec(raw)
    if (!match) throw new Error(`Unrecognized argument: ${raw}`)
    const [, key, value] = match
    switch (key) {
      case 'backends':
        args.backends = value.split(',')
        break
      case 'counts':
        args.counts = value.split(',').map(Number)
        break
      case 'warmup-ms':
        args.warmupMs = Number(value)
        break
      case 'sample-ms':
        args.sampleMs = Number(value)
        break
      case 'port':
        args.port = Number(value)
        break
      case 'dpr':
        args.deviceScaleFactor = Number(value)
        break
      case 'out':
        args.out = path.resolve(value)
        break
      default:
        throw new Error(`Unknown flag: --${key}`)
    }
  }
  return args
}

function waitForServer(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  const poll = async () => {
    try {
      const res = await fetch(url)
      if (res.ok) return
    } catch {
      // Not up yet.
    }
    if (Date.now() > deadline) {
      throw new Error(`Preview server at ${url} did not become ready within ${timeoutMs}ms`)
    }
    await sleep(300)
    return poll()
  }
  return poll()
}

async function probeGpuInfo(context) {
  const page = await context.newPage()
  const info = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl')
    if (!gl) return null
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info')
    return {
      vendor: debugInfo
        ? String(gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL))
        : String(gl.getParameter(gl.VENDOR)),
      renderer: debugInfo
        ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL))
        : String(gl.getParameter(gl.RENDERER)),
      glVersion: String(gl.getParameter(gl.VERSION)),
    }
  })
  await page.close()
  return info
}

/**
 * Runs one backend/count combination: navigates, waits for the overlay to
 * confirm the requested particle count actually loaded, warms up past
 * startup/settling, then samples raw frame timings and periodic overlay
 * readouts over a fixed window.
 */
async function runOne(context, baseUrl, backend, count, args) {
  const page = await context.newPage()
  await page.goto(`${baseUrl}/?simulation=particles&backend=${backend}&count=${count}`, {
    waitUntil: 'load',
  })

  await page.waitForFunction(
    (expectedCount) => document.body.innerText.includes(`particles: ${expectedCount}`),
    count,
    { timeout: 30000 },
  )

  // Past MediaPipe/shader-compile/initial-scatter settle — none of which
  // this benchmark wants attributed to steady-state simulation
  // performance (see the measurement rules in docs/benchmarks/README.md).
  await sleep(args.warmupMs)

  // Raw rAF-to-rAF deltas, captured independently of SimulationEngine's
  // own exponentially-smoothed, rounded `fps` field — this is "actual
  // observed frame rate," sampled the same way any frame-time profiler
  // would.
  await page.evaluate(() => {
    window.__benchFrameDeltas = []
    let last = performance.now()
    const tick = (now) => {
      window.__benchFrameDeltas.push(now - last)
      last = now
      window.__benchRafHandle = requestAnimationFrame(tick)
    }
    window.__benchRafHandle = requestAnimationFrame(tick)
  })

  const overlaySamples = []
  const pollIntervalMs = 250
  const pollCount = Math.max(1, Math.ceil(args.sampleMs / pollIntervalMs))
  for (let i = 0; i < pollCount; i++) {
    await sleep(pollIntervalMs)
    const text = await page.evaluate(() => document.body.innerText)
    const match = /step: ([\d.]+)ms \((\w+|n\/a)\)/.exec(text)
    if (match) {
      overlaySamples.push({ stepMs: Number(match[1]), backend: match[2] })
    }
  }

  const frameDeltasMs = await page.evaluate(() => {
    cancelAnimationFrame(window.__benchRafHandle)
    return window.__benchFrameDeltas
  })

  await page.close()

  const frameStats = computeFrameStats(frameDeltasMs)
  const avgStepMs =
    overlaySamples.length > 0
      ? overlaySamples.reduce((sum, s) => sum + s.stepMs, 0) / overlaySamples.length
      : null
  const actualBackend = overlaySamples.at(-1)?.backend ?? null

  return {
    requestedBackend: backend,
    actualBackend,
    count,
    ...frameStats,
    avgStepMs,
  }
}

function formatTable(results) {
  const header =
    '| Backend (requested) | Backend (actual) | Count   | Avg FPS | Min FPS | 1% Low FPS | Avg step (ms) |'
  const divider =
    '| -------------------- | ----------------- | ------- | ------- | ------- | ---------- | ------------- |'
  const rows = results.map((r) => {
    const count = r.count.toLocaleString('en-US')
    const avgStep = r.avgStepMs === null ? 'n/a' : r.avgStepMs.toFixed(2)
    return `| ${r.requestedBackend.padEnd(20)} | ${(r.actualBackend ?? 'n/a').padEnd(18)} | ${count.padEnd(7)} | ${r.avgFps.toFixed(1).padStart(7)} | ${r.minFps.toFixed(1).padStart(7)} | ${r.p1LowFps.toFixed(1).padStart(10)} | ${avgStep.padStart(13)} |`
  })
  return [header, divider, ...rows].join('\n')
}

async function main() {
  const args = parseArgs(process.argv)

  if (!args.skipBuild) {
    console.log('Building production bundle (npm run build)...')
    execFileSync('npm', ['run', 'build'], { cwd: REPO_ROOT, stdio: 'inherit' })
  }

  console.log(`Starting preview server on port ${args.port}...`)
  const preview = spawn('npx', ['vite', 'preview', '--port', String(args.port), '--strictPort'], {
    cwd: REPO_ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let previewOutput = ''
  preview.stdout.on('data', (chunk) => (previewOutput += String(chunk)))
  preview.stderr.on('data', (chunk) => (previewOutput += String(chunk)))
  let stoppingPreview = false
  preview.on('exit', (code) => {
    // Our own kill() at the end exits with SIGTERM (143); only report
    // exits we didn't ask for.
    if (!stoppingPreview && code !== null && code !== 0) {
      console.error(`Preview server exited early (code ${code}):\n${previewOutput}`)
    }
  })

  const baseUrl = `http://localhost:${args.port}`

  let browser
  try {
    await waitForServer(baseUrl, 30000)

    console.log('Launching headed Chromium (real GPU, not the software-rendered headless path)...')
    browser = await chromium.launch({ headless: false, args: FAKE_CAMERA_ARGS })
    const context = await browser.newContext({
      viewport: { width: args.viewportWidth, height: args.viewportHeight },
      deviceScaleFactor: args.deviceScaleFactor,
    })

    const gpuInfo = await probeGpuInfo(context)
    const browserVersion = browser.version()

    const results = []
    for (const backend of args.backends) {
      for (const count of args.counts) {
        console.log(`Running backend=${backend} count=${count}...`)
        const result = await runOne(context, baseUrl, backend, count, args)
        console.log(
          `  -> actual=${result.actualBackend} avgFps=${result.avgFps.toFixed(1)} ` +
            `minFps=${result.minFps.toFixed(1)} p1LowFps=${result.p1LowFps.toFixed(1)} ` +
            `avgStepMs=${result.avgStepMs?.toFixed(2) ?? 'n/a'}`,
        )
        results.push(result)
      }
    }

    const report = {
      timestamp: new Date().toISOString(),
      platform: {
        os: process.platform,
        arch: process.arch,
      },
      browser: {
        name: 'chromium',
        version: browserVersion,
      },
      gpu: gpuInfo,
      viewport: { width: args.viewportWidth, height: args.viewportHeight },
      deviceScaleFactor: args.deviceScaleFactor,
      warmupMs: args.warmupMs,
      sampleMs: args.sampleMs,
      results,
    }

    await mkdir(path.dirname(args.out), { recursive: true })
    await writeFile(args.out, JSON.stringify(report, null, 2) + '\n')
    console.log(`\nWrote ${args.out}`)
    console.log('\n' + formatTable(results) + '\n')
    console.log(`GPU renderer: ${gpuInfo?.renderer ?? 'unavailable'}`)
    console.log(`Browser: Chromium ${browserVersion}`)
  } finally {
    await browser?.close()
    stoppingPreview = true
    preview.kill()
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

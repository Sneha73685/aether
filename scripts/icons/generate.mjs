#!/usr/bin/env node
/**
 * Generates Aether's favicon and app-icon set into public/ from one SVG
 * definition, so every size stays in sync with the mark:
 *
 *   favicon.svg            — scalable tab icon (modern browsers)
 *   favicon.ico            — 16/32/48 px, for legacy browsers and the
 *                            implicit /favicon.ico request
 *   apple-touch-icon.png   — 180 px, iOS home screen / Safari bookmarks
 *   icon-192.png, icon-512.png       — web app manifest icons
 *   icon-maskable-512.png  — manifest "maskable" icon (full-bleed, content
 *                            inside the 80% safe zone)
 *
 * Rasterised with the Playwright Chromium already used by the smoke test
 * and benchmark harness — no image-processing dependency. The .ico packs
 * PNG-encoded entries, which every browser that still reads .ico accepts.
 *
 * Usage: npm run icons
 */
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PUBLIC_DIR = path.resolve(__dirname, '../../public')

/** Palette taken from the app itself: the Studio background (#05050a),
 * its indigo glow (rgb 99,102,241 / #818cf8) and the sky accent used for
 * focus rings and the active interaction (#7dd3fc). */
function markSvg({ rounded = true, scale = 1 } = {}) {
  const content = `
    <g transform="translate(32 32) scale(${scale}) translate(-32 -32)">
      <ellipse cx="32" cy="32" rx="23" ry="9" fill="none" stroke="#818cf8"
        stroke-opacity="0.85" stroke-width="2.6" transform="rotate(-28 32 32)"/>
      <circle cx="32" cy="32" r="17" fill="url(#core)"/>
      <circle cx="32" cy="32" r="5.2" fill="#ffffff"/>
      <circle cx="52.3" cy="21.2" r="3.2" fill="#7dd3fc"/>
    </g>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <radialGradient id="bg" cx="28%" cy="18%" r="95%">
      <stop offset="0" stop-color="#1e1b4b"/>
      <stop offset="1" stop-color="#05050a"/>
    </radialGradient>
    <radialGradient id="core">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="0.28" stop-color="#e0f2fe"/>
      <stop offset="0.55" stop-color="#7dd3fc" stop-opacity="0.75"/>
      <stop offset="1" stop-color="#7dd3fc" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="64" height="64" ${rounded ? 'rx="14"' : ''} fill="url(#bg)"/>${content}
</svg>
`
}

async function renderPng(page, svg, size) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(
    `<html><body style="margin:0;background:transparent">
      <img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}"
        width="${size}" height="${size}" style="display:block"></body></html>`,
  )
  await page.waitForFunction(() => document.images[0].complete)
  return page.screenshot({ omitBackground: true, type: 'png' })
}

/** ICONDIR + ICONDIRENTRY[] + PNG payloads. */
function packIco(entries) {
  const header = Buffer.alloc(6 + 16 * entries.length)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(entries.length, 4)
  let offset = header.length
  entries.forEach(({ size, png }, i) => {
    const at = 6 + 16 * i
    header.writeUInt8(size >= 256 ? 0 : size, at)
    header.writeUInt8(size >= 256 ? 0 : size, at + 1)
    header.writeUInt8(0, at + 2)
    header.writeUInt8(0, at + 3)
    header.writeUInt16LE(1, at + 4)
    header.writeUInt16LE(32, at + 6)
    header.writeUInt32LE(png.length, at + 8)
    header.writeUInt32LE(offset, at + 12)
    offset += png.length
  })
  return Buffer.concat([header, ...entries.map((e) => e.png)])
}

const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  const mark = markSvg()
  // Full-bleed square background; content shrunk to sit inside the
  // maskable 80% safe-zone circle.
  const maskable = markSvg({ rounded: false, scale: 0.72 })
  // Apple applies its own corner mask, so no transparent corners there.
  const square = markSvg({ rounded: false })

  await writeFile(path.join(PUBLIC_DIR, 'favicon.svg'), mark)
  const icoEntries = []
  for (const size of [16, 32, 48]) icoEntries.push({ size, png: await renderPng(page, mark, size) })
  await writeFile(path.join(PUBLIC_DIR, 'favicon.ico'), packIco(icoEntries))
  await writeFile(path.join(PUBLIC_DIR, 'apple-touch-icon.png'), await renderPng(page, square, 180))
  await writeFile(path.join(PUBLIC_DIR, 'icon-192.png'), await renderPng(page, mark, 192))
  await writeFile(path.join(PUBLIC_DIR, 'icon-512.png'), await renderPng(page, mark, 512))
  await writeFile(
    path.join(PUBLIC_DIR, 'icon-maskable-512.png'),
    await renderPng(page, maskable, 512),
  )
  console.log('Icons written to public/')
} finally {
  await browser.close()
}

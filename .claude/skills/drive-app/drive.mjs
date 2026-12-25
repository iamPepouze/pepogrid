// What only the drive-app skill's scripts need. The helpers that open and inspect the game, shared with
// the browser tests, live in browser-tests/helpers.mjs. `eachOpen()` runs a script's opens. For service
// worker checks, `preview()`, `deploy()` and `resume()` serve a build and stand in for a deploy.
import { spawn } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { PORT, URL, openGame, root } from '../../../browser-tests/helpers.mjs'

/** Opens `eachOpen()` runs at once, as many as the browser tests' workers (playwright.config.mjs). */
const OPENS_AT_ONCE = 4

/**
 * Whether the open `label` should run: true without a `--only` argument, else when `label` is in its
 * comma-separated list (`--only de,320x2`). Lets a re-run after a fix cover just the opens it touches.
 * @param {string} label
 */
export function only(label) {
  const i = process.argv.indexOf('--only')
  return i < 0 || (process.argv[i + 1] ?? '').split(',').includes(label)
}

/**
 * Opens the game once per entry of `opens` that `only()` lets through, in one shared browser, OPENS_AT_ONCE at a
 * time, and awaits `visit(app, open)` on each. Then prints, per open and in the order given, what `visit` returned,
 * `clipped()` and `errors`, or `FAILED`, the reason and `errors`. The other opens finish when one fails, and it throws at the end.
 * @param {({ label: string } & Parameters<typeof openGame>[0])[]} opens a label and `openGame` options, as in `SIZES`
 * @param {(app: Awaited<ReturnType<typeof openGame>>, open: { label: string }) => unknown} visit
 */
export async function eachOpen(opens, visit) {
  const chosen = opens.filter(({ label }) => only(label))
  // Not an error: `--only` may name an open of the script's other `eachOpen()` call.
  if (!chosen.length) return console.log(`No open to run: the labels are ${opens.map(({ label }) => label).join(', ')}`)
  const lines = []
  const failed = []
  const queue = [...chosen.entries()]
  const browser = await chromium.launch({ channel: 'msedge' })
  const run = async (open) => {
    let app
    try {
      app = await openGame({ ...open, browser })
      const result = await visit(app, open)
      return `${open.label}: ${result === undefined ? '' : `${JSON.stringify(result)} `}clipped ${JSON.stringify(await app.clipped())} errors ${JSON.stringify(app.errors)}`
    } catch (e) {
      failed.push(open.label)
      return `${open.label}: FAILED ${e.message} errors ${JSON.stringify(app?.errors ?? [])}`
    } finally {
      await app?.close()
    }
  }
  const work = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) lines[next[0]] = await run(next[1])
  }
  try {
    await Promise.all(Array.from({ length: OPENS_AT_ONCE }, work))
  } finally {
    await browser.close()
    console.log(lines.join('\n'))
  }
  if (failed.length) throw new Error(`failed: ${failed.join(', ')}`)
}

/**
 * Serves the last `npm run build` with `vite preview` on PORT, where the service worker runs
 * (the dev server never registers it). Resolves once the page answers; `stop()` ends the server.
 */
export async function preview() {
  const server = spawn(process.execPath, [`${root}node_modules/vite/bin/vite.js`, 'preview', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'ignore' })
  for (let i = 0; i < 60; i++) {
    if (await fetch(URL).then((r) => r.ok, () => false)) return { stop: () => server.kill() }
    await new Promise((r) => setTimeout(r, 500))
  }
  server.kill()
  throw new Error(`vite preview didn't answer on ${URL}`)
}

/**
 * Stands in for a deploy: stops `server`, changes dist/sw.js so the browser finds a new worker,
 * and serves again. The server restarts because preview caches file sizes at startup.
 */
export async function deploy(server) {
  server.stop()
  appendFileSync(`${root}dist/sw.js`, `\n// deploy ${Date.now()}\n`)
  return preview()
}

/** The app going to the background and back, as an iOS resume does without reloading the page. */
export function resume(page) {
  return page.evaluate(() => {
    for (const state of ['hidden', 'visible']) {
      Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    }
  })
}

// What only the drive-app skill's scripts need. The helpers that open and inspect the game, shared with
// the browser tests, live in browser-tests/helpers.mjs. For service worker checks, `preview()`,
// `deploy()` and `resume()` serve a build and stand in for a deploy.
import { spawn } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { PORT, URL, root } from '../../../browser-tests/helpers.mjs'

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

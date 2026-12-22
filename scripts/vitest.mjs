// Starts Vitest from a path with an uppercase drive letter. On Windows a shell can hand Node a lowercase
// one (c:\...), and Vitest then fails every file with "failed to find the runner". The letter has to be
// fixed before Vitest loads: passing --root doesn't help.
// Usage: node scripts/vitest.mjs run [vitest arguments], as `npm test` and test-seeds.sh do.
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

process.chdir(process.cwd().replace(/^[a-z]:/, (drive) => drive.toUpperCase()))
await import(pathToFileURL(resolve('node_modules/vitest/vitest.mjs')).href)

import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const hook = join(import.meta.dirname, 'block-scripted-writes.mjs')

/** What the hook decides for a Bash command: `'deny'`, or `'allow'` when it prints nothing. */
function run(command) {
  const { stdout } = spawnSync(process.execPath, [hook], { input: JSON.stringify({ tool_input: { command } }), encoding: 'utf8' })
  return stdout.trim() ? JSON.parse(stdout).hookSpecificOutput.permissionDecision : 'allow'
}

/** A script file in a temporary directory, returned as its path with forward slashes. */
function script(text) {
  const path = join(mkdtempSync(join(tmpdir(), 'hook-test-')), 'edit.mjs')
  writeFileSync(path, text)
  return path.replaceAll('\\', '/')
}

const scratchFile = join(tmpdir(), 'claude', 'scratchpad', 'notes.txt').replaceAll('\\', '/')

describe('the scripted-writes hook', () => {
  it('denies sed -i on a repo file', () => {
    expect(run('sed -i \'s/a/b/\' src/App.vue')).toBe('deny')
  })

  it('denies perl -i on a repo file', () => {
    expect(run('perl -pi -e \'s/a/b/\' src/App.vue')).toBe('deny')
  })

  it('denies node -e that calls a write function', () => {
    expect(run('node -e "require(\'fs\').writeFileSync(\'a.txt\', \'x\')"')).toBe('deny')
  })

  it('denies node --eval that calls a write function', () => {
    expect(run('node --eval "fs.rmSync(\'a.txt\')"')).toBe('deny')
  })

  it('denies a node script file whose text writes', () => {
    expect(run(`node ${script('import { writeFileSync } from \'node:fs\'\nwriteFileSync(\'a.txt\', \'x\')')}`)).toBe('deny')
  })

  it('denies a Python write', () => {
    expect(run('python -c "open(\'a.txt\', \'w\').write(\'x\')"')).toBe('deny')
  })

  it('allows sed -i on a scratchpad file', () => {
    expect(run(`sed -i 's/a/b/' ${scratchFile}`)).toBe('allow')
  })

  it('allows sed -i on a branch file in .scratch/', () => {
    expect(run('sed -i \'s/^Reviewed up to: .*/Reviewed up to: abc/\' .scratch/feat-x.md')).toBe('allow')
  })

  it('allows sed -i on a branch file by its absolute path', () => {
    expect(run('sed -i \'s/a/b/\' C:/Users/me/pepogrid/.scratch/feat-x.md')).toBe('allow')
  })

  it('denies sed -i on a branch file whose script runs a command substitution', () => {
    expect(run('sed -i "s/^Reviewed up to: .*/Reviewed up to: $(git rev-parse HEAD)/" .scratch/feat-x.md')).toBe('deny')
  })

  it('denies sed -i with its script attached to -e, beside a repo file', () => {
    expect(run('sed -i -e\'s/a/b/\' src/App.vue .scratch/x.md')).toBe('deny')
  })

  it('denies sed -i with --expression=, beside a repo file', () => {
    expect(run('sed -i --expression=s/a/b/ src/App.vue .scratch/x.md')).toBe('deny')
  })

  it('denies sed -i on a path that climbs out of .scratch/', () => {
    expect(run('sed -i \'s/a/b/\' .scratch/../src/App.vue')).toBe('deny')
  })

  it('denies sed -i on a path whose backslash the shell drops to climb out of .scratch/', () => {
    expect(run('sed -i \'s/a/b/\' .scratch/.\\./src/App.vue')).toBe('deny')
  })

  it('denies sed -i on a path whose braces the shell expands to a repo file', () => {
    expect(run('sed -i \'s/a/b/\' {src/App.vue,./.scratch/x}')).toBe('deny')
  })

  it('denies sed -i on a quoted repo file next to a quoted script', () => {
    expect(run('sed -i \'s/.scratch\\//x/\' "src/App.vue"')).toBe('deny')
  })

  it('denies sed -i on a repo file and a branch file together', () => {
    expect(run('sed -i \'s/a/b/\' src/App.vue .scratch/x.md')).toBe('deny')
  })

  it('denies sed -i on a repo file chained after a branch file mention', () => {
    expect(run('cat .scratch/x.md && sed -i \'s/a/b/\' src/App.vue')).toBe('deny')
  })

  it('denies sed -i on a repo file whose expression mentions .scratch/', () => {
    expect(run('sed -i \'s/.scratch\\//x/\' src/App.vue')).toBe('deny')
  })

  it('denies sed -i on a repo file whose path only contains .scratch', () => {
    expect(run('sed -i \'s/a/b/\' src/notes.scratch/App.vue')).toBe('deny')
  })

  it('allows sed -i with the many-files marker', () => {
    expect(run('sed -i \'s/a/b/\' src/*.vue # many-files')).toBe('allow')
  })

  it('allows node -e that carries the many-files marker', () => {
    expect(run('node -e "// many-files\nfs.writeFileSync(\'a.txt\', \'x\')"')).toBe('allow')
  })

  it('allows a node script that carries the many-files marker', () => {
    expect(run(`node ${script('// many-files\nwriteFileSync(\'a.txt\', \'x\')')}`)).toBe('allow')
  })

  it('allows node -e that only prints', () => {
    expect(run('node -e "console.log(1 + 1)"')).toBe('allow')
  })

  it('allows a node script that only reads', () => {
    expect(run(`node ${script('import { readFileSync } from \'node:fs\'\nconsole.log(readFileSync(\'a.txt\', \'utf8\'))')}`)).toBe('allow')
  })

  it('denies a node script written by a heredoc in the same command, whatever its path', () => {
    expect(run('cat > "$TEMP/e.js" <<\'EOF\'\nfs.writeFileSync(\'a.txt\', \'x\')\nEOF\nnode "$(cygpath -w "$TEMP/e.js")"')).toBe('deny')
  })

  it('denies a heredoc node script written to a path held in a variable', () => {
    expect(run('F="$TEMP/e.mjs"\ncat > "$F" <<\'EOF\'\nfs.writeFileSync(\'a.txt\', \'x\')\nEOF\nnode "$F"')).toBe('deny')
  })

  it('denies node reading a script that writes from a heredoc', () => {
    expect(run('node - <<EOF\nfs.writeFileSync(\'a.txt\', \'x\')\nEOF')).toBe('deny')
  })

  it('denies a node script that writes when the heredoc beside it doesn\'t', () => {
    expect(run(`node ${script('writeFileSync(\'a.txt\', \'x\')')} <<EOF\nhello\nEOF`)).toBe('deny')
  })

  it('allows a heredoc node script that carries the many-files marker', () => {
    expect(run('cat > e.js <<\'EOF\'\n// many-files\nfs.writeFileSync(\'a.txt\', \'x\')\nEOF\nnode "$PWD/e.js"')).toBe('allow')
  })

  it('allows a heredoc node script that only reads', () => {
    expect(run('node - <<EOF\nconsole.log(fs.readFileSync(\'a.txt\', \'utf8\'))\nEOF')).toBe('allow')
  })

  it('allows a search for a write function beside a node command', () => {
    expect(run('grep -rn writeFileSync scripts; node --version')).toBe('allow')
    expect(run('grep -rn writeFileSync scripts; node - <<\'EOF\'\nconsole.log(1)\nEOF')).toBe('allow')
  })

  it('allows heredoc prose that mentions node and a write function', () => {
    expect(run('git commit -m "$(cat <<\'EOF\'\nstop using writeFileSync in node scripts\nEOF\n)"')).toBe('allow')
    expect(run('gh issue create --title "a node crash" --body-file - <<\'EOF\'\nnode with writeFileSync\nEOF')).toBe('allow')
  })

  it('allows sed without -i', () => {
    expect(run('sed -n \'s/a/b/p\' src/App.vue')).toBe('allow')
  })

  it('allows sed without -i piped into grep -i', () => {
    expect(run('sed -n \'s/a/b/p\' src/App.vue | grep -i foo')).toBe('allow')
  })

  it('allows a plain npm test', () => {
    expect(run('npm test')).toBe('allow')
  })
})

describe('the hook on a commit after a piped check', () => {
  it('denies a commit after npm test piped into tail', () => {
    expect(run('npm test 2>&1 | tail -6 && git commit -qam "x"')).toBe('deny')
  })

  it('denies a commit after a piped npm run script or the seed rerun', () => {
    expect(run('npm run typecheck | tail -3 && git commit -m x')).toBe('deny')
    expect(run('scripts/test-seeds.sh 2>&1 | tail -3 && git commit -m x')).toBe('deny')
  })

  it('denies a commit on a later line, and one with git options', () => {
    expect(run('npm test | tail\ngit -C . commit -m x')).toBe('deny')
  })

  it('allows it once pipefail is set', () => {
    expect(run('set -o pipefail; npm test | tail && git commit -m x')).toBe('allow')
    expect(run('set -euo pipefail\nnpm test | tail && git commit -m x')).toBe('allow')
    expect(run('set -e -o pipefail; npm test | tail && git commit -m x')).toBe('allow')
  })

  it('denies it when pipefail comes after the check', () => {
    expect(run('npm test | tail && git commit -m "set -o pipefail"')).toBe('deny')
  })

  it('allows a commit after an unpiped check', () => {
    expect(run('npm test && git commit -m x')).toBe('allow')
    expect(run('npm test > log.txt 2>&1 || exit 1; git commit -m x')).toBe('allow')
  })

  it('allows a piped check without a commit', () => {
    expect(run('npm test 2>&1 | tail -6')).toBe('allow')
  })

  it('denies it across a line continuation, a brace group and quoted arguments', () => {
    expect(run('npm test 2>&1 \\\n  | tail -6 && git commit -m x')).toBe('deny')
    expect(run('{ npm test && npm run lint; } | tail && git commit -m x')).toBe('deny')
    expect(run('npm test -- -t "a;b" | tail && git commit -m x')).toBe('deny')
    expect(run('npm test | tail && git -c user.name="A B" commit -m x')).toBe('deny')
  })

  it('denies it after a brace group with a redirect or a closing brace on its own line', () => {
    expect(run('{ npm test; } 2>&1 | tail && git commit -m x')).toBe('deny')
    expect(run('{ npm test\n} | tail && git commit -m x')).toBe('deny')
  })

  it('denies it when the piped check runs inside a quoted substitution', () => {
    expect(run('out="$(npm test 2>&1 | tail -5)" && git commit -m x')).toBe('deny')
  })

  it('allows a commit after reading the seed script through a pipe', () => {
    expect(run('git diff scripts/test-seeds.sh | head; git commit -m x')).toBe('allow')
    expect(run('bash scripts/test-seeds.sh | tail && git commit -m x')).toBe('deny')
  })

  it('denies it for npm\'s short and flagged forms', () => {
    expect(run('npm t | tail && git commit -m x')).toBe('deny')
    expect(run('npm --silent test | tail && git commit -m x')).toBe('deny')
  })

  it('denies it when pipefail is only mentioned before the check', () => {
    expect(run('echo pipefail; npm test | tail && git commit -m x')).toBe('deny')
  })

  it('denies it when the commit message is a heredoc', () => {
    expect(run('npm test | tail && git commit -F - <<\'EOF\'\nfix: x\nEOF')).toBe('deny')
  })

  it('allows text that only mentions the sequence', () => {
    expect(run('git commit -m "docs: say why npm test | tail hides failures"')).toBe('allow')
    expect(run('git commit -F - <<\'EOF\'\nrefuse npm test | tail && git commit\nEOF')).toBe('allow')
    expect(run('gh pr create --body "npm test | tail && git commit is refused"')).toBe('allow')
    expect(run('grep -n \'npm test | tail && git commit\' README.md')).toBe('allow')
  })

  it('allows a commit after another command is piped', () => {
    expect(run('npm test && git diff | cat && git commit -m x')).toBe('allow')
  })
})

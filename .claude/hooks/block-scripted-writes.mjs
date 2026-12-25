// PreToolUse hook on Bash and PowerShell: refuses a command that writes files from a script, which
// should be Edit tool calls. On Windows, Python's default code page turns a `’` into byte 0x92 and its
// text mode can rewrite line endings, and multi-site replace scripts abort halfway on one stale string.
// Denied: Python with a file write in the command's text; `node -e` whose text calls a write function;
// `node <file>` whose file text does, or beside a heredoc script that does; `sed -i` / `perl -i` on a path outside
// the scratchpad, except `sed -i '<script>' .scratch/<file>` on a gitignored branch file (BRANCH_FILE_EDIT).
// It also refuses a `git commit` after a piped check (`npm test | tail && git commit`) unless `pipefail` is
// set first: the pipe returns the last command's exit code, so a failing check still commits.
// The literal text `many-files` (`// many-files`, `# many-files`) in node text or a sed/perl command
// allows it: the same mechanical change across many files. Python has no marker.
// It sees text only: paths computed at run time and shell redirects get through, so `npm run lint`'s
// UTF-8 check stays the backstop. PowerShell write cmdlets aren't blocked.
// Reads the hook's JSON on stdin; prints a deny decision, or nothing to let the command run.
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'

const { tool_input: input, cwd } = JSON.parse(readFileSync(0, 'utf8'))
const command = input?.command ?? ''

const MARKER = 'many-files'
const commandWord = (names) => `(^|[\\s;&|(])(${names})(\\.exe)?(?=\\s|$)`

// `python`, `python3` or `py` as a command word, not a `.py` file name.
const runsPython = new RegExp(commandWord('python3?|py'), 'm').test(command)
// Opening a file to write, or writing through a file object; printing to stdout or stderr isn't a write.
const pythonWrites = /open\([^)]*['"][wax]b?\+?['"]|\bwrite_(text|bytes)\(|(?<!std(out|err))\.write\(/.test(command)

// A heredoc: its opening line up to `<<`, its tag, the rest of that line, and its body.
const HEREDOC = /^(.*)<<-?[ \t]*(['"]?)(\w+)\2(.*)\r?\n([\s\S]*?)^[ \t]*\3\b/gm
/** The text with quoted strings emptied, except a double-quoted one with a `$(…)`, which the shell runs. */
const withoutQuotes = (text) => text.replace(/'[^']*'|"(?:\\.|[^"\\])*"/g, (quoted) => (quoted[0] === '"' && quoted.includes('$(') ? quoted.slice(1, -1) : '""'))
const WRITES_SCRIPT = /(>|\btee\b)[^;&|]*(\.[cm]?js\b|\s"?\$\{?\w+\}?"?\s*$)/

/** The bodies of the command's heredocs that are scripts: fed to `node`, or written to a `.js` file or a `$VARIABLE` path. */
function heredocScripts() {
  return [...command.matchAll(HEREDOC)]
    .filter(([, before, , , after]) => {
      const opening = `${before} ${after}`
      return new RegExp(commandWord('node')).test(withoutQuotes(opening)) || WRITES_SCRIPT.test(opening)
    })
    .map((match) => match[5])
}

const nodeWrites = (text) => /\b(writeFileSync|appendFileSync|writeFile|rmSync|renameSync)\b/.test(text) && !text.includes(MARKER)

/** Whether `node -e` text, a script in a heredoc beside `node`, or the script file `node` runs writes a file. */
function nodeWrite() {
  if (!new RegExp(commandWord('node')).test(command)) return false
  if (/\s(-e|--eval)(?=[\s=]|$)/.test(command)) return nodeWrites(command)
  if (!command.includes(MARKER) && heredocScripts().some(nodeWrites)) return true
  const file = /(^|[\s;&|(])node(\.exe)?\s+(?:-\S+\s+)*["']?([^\s"';&|]+\.[cm]?js)["']?/m.exec(command)?.[3]
  if (!file) return false
  try {
    return nodeWrites(readFileSync(resolve(cwd ?? process.cwd(), file), 'utf8'))
  } catch {
    return false
  }
}

/** Whether the command edits in place with sed or perl, outside the scratchpad and the branch files. */
function inPlaceEdit() {
  const inPlace = new RegExp(`${commandWord('sed|perl')}\\s+(?:[^\\s;&|]+\\s+)*?(-[a-zA-Z]*i\\S*|--in-place\\S*)(?=\\s|$)`, 'm')
  if (!inPlace.test(command) || command.includes(MARKER)) return false
  const text = command.replaceAll('\\', '/').toLowerCase()
  return !(editsOnlyBranchFiles() || text.includes('/scratchpad/') || text.includes(tmpdir().replaceAll('\\', '/').toLowerCase()))
}

// The one in-place edit allowed on a branch file: `sed -i '<script>' <path>/.scratch/<file>`. The script is
// single-quoted, so the shell expands nothing in it, and nothing else may follow. The path takes plain
// characters only, so no backslash, brace, glob or `~` lets the shell turn it into another file.
const BRANCH_FILE_EDIT = /^\s*sed[ \t]+-i[ \t]+'[^']*'[ \t]+((?:[\w.:/-]*\/)?\.scratch\/[\w./-]+)\s*$/

/**
 * Whether the command is the one shape of in-place edit allowed on `.scratch/`, which holds the gitignored
 * branch files: nothing written there reaches a commit. One exact shape, rather than a parse of sed's
 * options, so a `.scratch/` mention can't carry a repo edit through (an attached `-e`, a second file,
 * a chained command, a `$(…)`, a `..` out of the folder).
 */
function editsOnlyBranchFiles() {
  const path = BRANCH_FILE_EDIT.exec(command)?.[1]
  return path !== undefined && !/[$`]/.test(command) && !path.split('/').includes('..')
}

// A check piped into another command, up to its pipe: alone, or last in a `{ …; }` group. `2>&1` and `&>` are
// redirects, not the end of the command. The seed script counts where a command starts, not as an argument.
const PIPED_CHECK = /(npm\s+(-\S+\s+)*(t|test|run\s+\S+)|vitest(\.mjs)?\s+run|(?:^|[;&|({\n])\s*(bash\s+)?[^\s;&|]*test-seeds\.sh)(?![\w-])(?:[^;&|\n]|[<>]&|&>)*([;\n]\s*\}(?:[^;&|\n]|[<>]&|&>)*)?\|(?!\|)/
const GIT_COMMIT = /\bgit\s+(?:-\S+\s+(?:[^\s-]\S*\s+)?)*commit\b/
const SET_PIPEFAIL = /\bset\s+(-\w+\s+)*-\w*o\s+pipefail\b/

/**
 * Whether a commit follows a piped check whose failure the pipe hides, with no `pipefail` set before it.
 * Heredoc bodies and quoted text are dropped first, so a message or PR body that mentions the sequence passes.
 */
function commitsPastPipedCheck() {
  const shell = withoutQuotes(command.replace(HEREDOC, '$1 $4\n').replace(/\\\r?\n/g, ' '))
  const check = PIPED_CHECK.exec(shell)
  if (!check || SET_PIPEFAIL.test(shell.slice(0, check.index))) return false
  return GIT_COMMIT.test(shell.slice(check.index + check[0].length))
}

function deny(reason) {
  console.log(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason },
    }),
  )
}

if ((runsPython && pythonWrites) || nodeWrite() || inPlaceEdit()) {
  deny('Scripted file writes are blocked in this repo (Python, node -e, a node script that writes, sed -i, perl -i). Edit a file with the Edit tool, one call per site, even for several edits to one file. A branch file also takes `sed -i \'<script>\' .scratch/<file>`, alone in its call, with one script and no `$` or backtick. For the same mechanical change across many files, add a `many-files` comment: `// many-files` inside the script file that `node` runs (on the command line it does not count) or in the `node -e` text, `# many-files` after a sed or perl command. Python has no such marker. Node readFileSync/writeFileSync with utf8 keep line endings.')
} else if (commitsPastPipedCheck()) {
  deny('This commits after a check piped into another command, whose exit code hides a failing check. Run the check in its own call and commit once it passes, or start the Bash command with `set -o pipefail` and join the check and the commit with `&&`.')
}

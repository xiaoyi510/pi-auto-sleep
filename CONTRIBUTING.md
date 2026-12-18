# Contributing

Use a Node.js distribution of Pi and a disposable test home. Start with `npm ci --ignore-scripts` and `npm test`. No credentials or live model are required. Do not exercise sleep or wake against an existing user's sessions. Never attach real session files, console captures or local settings to bug reports.

## Implementation

- `index.js` tracks terminal focus, work, holds, input and lifecycle events. `policy.js` holds the eligibility and launch-option allowlists. Unknown or unsafe options keep the process running.
- `session.js` checks the saved header and file identity. Both backends pass arguments individually. Never build a shell command from a session label, file path or prompt.
- `runtime.js`, `wake.sh` and `resume.mjs` implement process replacement on Unix. The shell program is read and syntax-checked before shutdown. Keep arguments separate and make updates atomic. A waiter started by an older release may still have the old script open.
- `launcher.js` and `handoff.js` implement supervised startup and terminal ownership. Only a clean exit with a valid handoff may trigger a restart. `windows.js` checks direct children via CIM and verifies registry snapshots against process start times. A failed check must prevent sleep.
- `registry.js` implements local reporting. The optional macOS Rex adapter is isolated in `focus.js` and `rex-label.mjs`.

## Verification

1. Run `npm run test:terminal` on each OS. The test uses a real Pi child, private home, synthetic session and PTY or ConPTY. It checks two sleep cycles, focus, Enter, paste, status and clean quit. Windows also requires a passing native CIM child test in `npm test`.
2. On Unix, run `npm run test:unix` and `python3 -B test/pty_check.py --auto --guards`. Allow about 140 seconds for the real draft and idle timer checks. If Rex is installed on macOS, `python3 -B test/rex_check.py` tests it against a private server.
3. Inspect `npm pack --dry-run` for unintentional files. Test the resulting tarball in an isolated directory with `npm install --prefix <temp> --ignore-scripts <tarball>`. On Unix run `python3 -B test/pty_check.py --package <temp>/node_modules/pi-auto-sleep`.

## Before a public release

Contributions are accepted under the [MIT license](LICENSE). Please keep changes focused and include a regression test for behavior changes. For security-sensitive reports, follow [SECURITY.md](SECURITY.md).

Before publishing, check the version against `CHANGELOG.md`, verify the package name, review the exact tarball and require the platform tests for every supported environment. Create the tag only from the verified commit. Attach the package and its SHA-256 checksum to the GitHub release. No workflow in this repository publishes packages or creates releases.

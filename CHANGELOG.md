# Changelog

## 0.2.0

First public release of Pi Auto Sleep.

- Sleep eligible interactive sessions after 30 idle minutes in the background, or explicitly with `/sleep`.
- Reopen the exact saved session on focus or Enter. Preserve the PID on macOS and Linux and use `pi-sleep run` for Windows.
- Protect drafts, active work, pending messages, approvals and child processes. Refuse unsafe startup arguments and changed session files.
- Inspect idle timers and blockers with `/sleep status`, `/sleep list` or `pi-sleep --json`.
- Keep sleep titles separate from saved session names and restore stale labels after manual restarts in Rex on macOS.
- Preserve the validated Unix waiter during updates and avoid delaying the idle deadline during status refreshes.

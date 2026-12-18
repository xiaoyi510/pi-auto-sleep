# pi-auto-sleep

[![CI](https://github.com/xiaoyi510/pi-auto-sleep/actions/workflows/test.yml/badge.svg)](https://github.com/xiaoyi510/pi-auto-sleep/actions/workflows/test.yml) · [MIT](LICENSE) · [简体中文](README.zh-CN.md)

Release the memory used by an idle [Pi](https://pi.dev) terminal session. Return to the tab or press Enter to reopen the same saved session in the same working directory. The extension does not send prompts to a model. The interface currently uses Chinese.

The default is **30 minutes of inactivity and confirmed loss of focus**. Running tasks, pending messages, approval dialogs, drafts, child processes and unsafe launch arguments block sleep. A terminal that does not report focus stays awake until you explicitly request sleep or enable foreground idle sleep.

## Compatibility

| Host | Start Pi | While asleep | Verification |
| --- | --- | --- | --- |
| macOS | `pi` | Bash, same PID | Local ARM64, Node 26 |
| Linux | `pi` | Bash, same PID | Debian ARM64, Node 24 |
| Windows | `pi-sleep run` | Node supervisor, new Pi PID on wake | Native ConPTY and CIM tests included, pending Windows run |

Use the Node.js distribution of `@earendil-works/pi-coding-agent` (tested with 1.10.0) and Node 24 LTS or newer. Node 22.19+ is allowed by the package. The Unix backend needs `process.execve`, `/bin/bash`, `/bin/stty`, `ps` (procps on Linux) and a controlling terminal. WSL follows the Linux path. Windows uses the system Windows PowerShell and CIM. Rex is optional. RPC, JSON and print modes do not start a sleep timer.

## Install from GitHub

On macOS or Linux, install the extension and start a fresh Pi session.

```sh
pi install git:github.com/xiaoyi510/pi-auto-sleep
pi
```

On Windows, install the launcher in PowerShell with Node.js, Git and Pi on PATH.

```powershell
npm install -g github:xiaoyi510/pi-auto-sleep
pi-sleep run
```

To try it, open a saved conversation, enter `/sleep`, then press Enter. Wait for the editor to reappear. `/sleep status` explains why a session stays awake. Use `/sleep off` to disable the timer for the current conversation.

For a fixed version, append `@v0.2.0` to the Pi Git source or `#v0.2.0` to the npm Git source. To remove the Git installation, use `pi remove git:github.com/xiaoyi510/pi-auto-sleep` with the same version suffix if pinned. Wake all sessions first.

## Install from a local checkout

Run the following commands from the project root. There is no build or runtime npm dependency. Choose one installation method to avoid loading two copies of the extension.

### macOS and Linux

```sh
pi install .
pi
```

For a one-off test, `pi -e ./index.js` loads the extension without changing Pi settings. Use `node ./list.mjs` in this checkout for a read-only status report. To add the `pi-sleep` command to PATH, run `npm install -g .` as well. A global npm install alone does not register an extension with Pi.

### Windows PowerShell

```powershell
npm install -g @earendil-works/pi-coding-agent
npm install -g .
pi-sleep run
```

The launcher supplies `-e` itself. Use an interactive console such as Windows Terminal. You can also run `node .\list.mjs run` without installing the launcher globally. If Pi is installed somewhere unusual, set `PI_AUTO_SLEEP_CLI` to the absolute path to Pi's Node entry (`dist\bundle\cli.js`). No `.cmd` shim is evaluated by the launcher.

To keep typing `pi`, define a function for the current PowerShell session. The package does not modify your profile.

```powershell
function pi { pi-sleep run @args }
# Undo in this shell
Remove-Item Function:\pi
```

Windows cannot replace a running process using Node's `execve`. The launcher keeps the foreground console while Pi runs as a child. A clean sleep handoff over private IPC lets Pi exit. The launcher waits in raw mode and starts a new Pi process on wake. A normal `/quit` ends the launcher. A Windows Pi started directly without a supervisor keeps running if the extension is loaded. It will show a launch hint when asked to sleep.

## Usage

| In Pi | Effect |
| --- | --- |
| `/sleep` | Request sleep now, subject to the safety checks |
| `/sleep status` | Show the current timer and blockers |
| `/sleep list` | Show local terminal sessions |
| `/sleep 15` | Enable a 15-minute timeout for this session |
| `/sleep off` or `/sleep on` | Disable or enable automatic sleep for this session |
| `/sleep settings` | Global timeout, focus requirement and optional macOS memory pressure policy |
| `/sleep reset` | Remove the per-session override |
| `/sleep release` | Clear the external task hold after confirming the task has finished |

From another terminal, run `pi-sleep` or `pi-sleep --json`. Reports use local snapshots checked against process birth times. Uninstrumented Windows Node processes are omitted. The sleeping Windows entry shows the supervisor PID. Status reads never inject terminal input. Use `PI_AUTO_SLEEP_DISABLED=1` to skip activation.

Pi must have written the current session to disk. A blank session with no saved messages cannot sleep. Wait for the editor to reappear before typing. Bracketed paste is ignored while waiting. Terminals differ in their handling of focus and paste. Enter is the fallback. If focus reporting is unavailable, the `允许前台闲置休眠` setting permits timed sleep even while the terminal is visible.

## Recovery and boundaries

- The saved session is authoritative. The plugin checks its ID, working directory, latest branch tip and file metadata. Prompts, API keys and unknown startup arguments are never replayed. Some launch configurations therefore stay awake.
- A changed or removed session stops automated recovery. Inspect it before using `pi -r` or `pi --session <uuid>` in its original directory. Never open the same file for writing from two terminals. Closing a sleeping tab, rebooting a terminal server or uninstalling the package while asleep may require manual recovery.
- Sleep releases the active process. Undo stacks, extension memory and connections are lost. Detached remote work cannot always be detected. Use `/sleep off` for long-running monitors. Extensions can emit `auto-sleep:hold` and `auto-sleep:release` with the same unique string on `pi.events` and must renew holds on reload.
- Settings and status snapshots are under `auto-sleep/` in the Pi agent directory. They contain session labels, timestamps, process IDs and reasons, not prompts or credentials. Optional macOS Rex label receipts live in `~/.local/state/pi-auto-sleep/`. Only auto-named single-pane windows are relabeled. User labels are preserved.
- Wake all sessions before upgrading or removing the package. Unix waiters keep the validated shell program in memory, but the Pi and resume entry points must still exist. To uninstall, use `pi remove .` from the same checkout if registered, and `npm uninstall -g pi-auto-sleep` if installed globally.

## Development

```sh
npm ci --ignore-scripts
npm test
npm run test:terminal
npm run test:unix  # macOS/Linux with Python 3 and Pi on PATH
npm pack --dry-run
```

The terminal test runs the actual Pi CLI offline against a synthetic history in a temporary home. `@lydell/node-pty` is a test-only dependency. The CI matrix targets macOS, Linux and Windows. See [CONTRIBUTING.md](CONTRIBUTING.md) for validation and release checks.

## License

[MIT](LICENSE) © 2026 xiaoyi510.

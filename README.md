# pi-auto-sleep

[![CI](https://github.com/xiaoyi510/pi-auto-sleep/actions/workflows/test.yml/badge.svg)](https://github.com/xiaoyi510/pi-auto-sleep/actions/workflows/test.yml) · [MIT 许可证](LICENSE) · [English](README.en.md)

面向 Pi 交互式终端的独立扩展，按空闲时间休眠，默认 30 分钟且已确认失焦。切回支持焦点上报的终端或按 Enter 唤醒。恢复后再输入，等待程序不会向 Pi 转发按键或粘贴内容。插件不依赖 Rex 或 Orca。

## 从 GitHub 安装

macOS 和 Linux 用户在终端运行以下命令。

```sh
pi install git:github.com/xiaoyi510/pi-auto-sleep
pi
```

Windows 用户安装好 Node.js、Git 和 Pi 后，在 PowerShell 中运行以下命令。

```powershell
npm install -g github:xiaoyi510/pi-auto-sleep
pi-sleep run
```

打开已保存的会话，输入 `/sleep`，按 Enter 唤醒，等编辑器重新出现后继续输入。使用 `/sleep status` 查看阻止休眠的原因，或用 `/sleep off` 关闭当前会话的自动休眠。

如需固定版本，在 Pi 的 Git 地址后加 `@v0.2.0`，或在 npm 的 Git 地址后加 `#v0.2.0`。卸载前请先唤醒所有会话。Pi 的 Git 安装可用 `pi remove git:github.com/xiaoyi510/pi-auto-sleep` 移除，固定版本时带上同样的版本后缀。

## 平台与源码安装

使用 Node.js 版 `@earendil-works/pi-coding-agent`。已在 Pi 1.10.0 上测试，推荐 Node 24 LTS 或更新版本。以下命令从源码根目录执行，无需构建。避免同时加载多份插件。

| 系统 | 启动方式 | 休眠机制 | 验证范围 |
| --- | --- | --- | --- |
| macOS | `pi` | 同 PID 切换到 Bash | ARM64、Node 26 |
| Linux | `pi` | 同 PID 切换到 Bash | Debian ARM64、Node 24 |
| Windows | `pi-sleep run` | Node 启动器等候，唤醒后 Pi 更换 PID | Windows CI 覆盖原生 ConPTY 和 CIM |

### macOS 和 Linux

```sh
pi install .
pi
```

单次试用可运行 `pi -e ./index.js`。查询状态可直接使用 `node ./list.mjs`，或执行 `npm install -g .` 安装 `pi-sleep` 命令。Linux 需要 Bash、stty 和 procps。WSL 使用 Linux 方式。

### Windows PowerShell

```powershell
npm install -g @earendil-works/pi-coding-agent
npm install -g .
pi-sleep run
```

也可直接运行 `node .\list.mjs run`。启动器会自动加载扩展，无需再次 `pi install`。使用系统 Windows PowerShell 和 CIM 检查进程。找不到 Pi 时，把 `PI_AUTO_SLEEP_CLI` 指向 Pi 的 `dist\bundle\cli.js` 绝对路径。

如果希望继续输入 `pi`，可在当前 PowerShell 会话定义函数。插件不会改写配置文件。

```powershell
function pi { pi-sleep run @args }
# 撤销
Remove-Item Function:\pi
```

Windows 无法直接用 Node `execve` 替换进程。启动器持有终端，Pi 通过专用 IPC 通知启动器后正常退出。启动器在等待期间保留少量内存，唤醒后启动新的 Pi 进程。直接运行的 Windows Pi 即使加载了扩展也会保持常驻，并提示使用启动器。正常 `/quit` 会一同退出启动器。

## 标签和焦点

休眠期间终端标题显示为「💤 Pi 已进入休眠 · 原会话名」，唤醒时去掉前缀，由 Pi 重新接管标题。此操作不修改 `/name` 或 `name_session` 保存的名称。终端使用固定标签名时可能看不到动态标题。

macOS 上的 Rex 可能用 `bash` 和目录代替终端标题。插件检测到本机 Rex 后，会核对窗格、前台进程和标题归属，临时为默认命名的单窗格窗口设置休眠标签。唤醒时仅在原标签未被修改时恢复自动命名。跳过手动命名和分屏窗口。恢复标记保存在 `~/.local/state/pi-auto-sleep/`，CLI 不可用时仍可正常休眠和唤醒。异常退出后，如果用 `pi --session` 在同一窗格重新进入 Pi，插件会核实当前 Pi 是前台进程，并且窗口、窗格和休眠标签仍与原标记一致，再恢复自动命名。用户自行修改的标签会保留。

更新插件前可用 `lsof -nP wake.sh` 检查是否有旧版 Bash 仍打开脚本。原地改写会让旧进程在唤醒时按旧位置读取新内容，可能报语法错误并关闭直启标签。保留正在使用的旧文件，使用同目录的临时文件原子替换。新版在 Pi 退出前读取并检查 `wake.sh`，将同一份脚本通过 `bash -p -c` 传给等待进程，文件路径、标签和启动参数独立传递。等待期间不再打开脚本文件。

## 使用

- 在任意终端执行 `pi-sleep` 或 `pi-sleep --json` 查看本机 Pi 终端的闲置时长、预计休眠时间或阻止原因。也可在 Pi 内用 `/sleep list`。外部查询不发送输入、不唤醒进程、不重置计时。状态通常每 20 秒更新，未上报的终端显示为未知。只统计终端中的 Pi 进程。Windows 只列出本插件已上报的进程，休眠时显示启动器 PID。
- `/sleep status` 查看当前策略和阻止原因。查询命令本身不计入闲置时间。切换焦点、编辑草稿和真正的任务活动仍然会重新计时。
- `/sleep` 立即尝试安全休眠。即使关闭自动休眠也可手动使用。
- `/sleep 15` 把当前会话设为闲置 15 分钟后自动休眠，范围 1 到 1440 分钟。
- `/sleep off` 让当前会话常驻，`/sleep on` 重新开启。`/sleep reset` 清除当前会话的覆盖设置。
- `/sleep settings` 修改全局开关、时间、焦点和 macOS 内存压力联动。当前会话覆盖设置优先。压力联动默认关闭，打开后警告和严重状态分别把阈值缩短至最多 10 分钟和 3 分钟。
- `/sleep release` 在确认本会话的后台任务都已结束后解除工具保护。它不会停止任何任务，也不会跳过其他检查。

配置单独保存在 Pi Agent 目录下的 `auto-sleep/`，包括 `settings.json` 和以会话 ID 哈希命名的覆盖文件。`live/` 保存本地状态快照，权限为 0600，包含 PID、进程开始时间、会话名、时间和状态，不记录输入内容。查询按 PID 和进程启动时间校验，异常退出残留的记录不参与统计。无需改 Pi 自己的 settings.json。全局设置每次检查时读取，睡眠中的会话在唤醒后读取。

重载时结合当前分支最后一条消息与新版在内存中保留的交互时间计算闲置时长，忽略元数据写入。重载后至少等待 1 分钟再检查。初次启动、主动恢复和唤醒从当前时间开始。macOS Rex 环境在没有明确焦点事件时可通过本机 CLI 只读核对当前 Pi PID 和非活动窗格。其他环境只用终端焦点事件，无法证明失焦时保持运行。

## 范围和安全条件

Unix 原地替换方式需要 `process.execve`、`/bin/bash`、`ps`、`/bin/stty` 和控制终端。RPC、JSON 和 print 不启动计时。没有失焦上报时默认不自动休眠，可使用手动命令，或在设置中允许前台闲置休眠。终端焦点上报取决于终端和复用器，分包或混合输入可能使一次焦点事件未被识别。

检查包含 `isIdle()`、待处理消息、工具、确认框、遮罩、编辑器草稿、直接子进程、前台进程组、会话文件和分支位置。子进程检查只豁免 Pi Agent npm 目录下路径匹配、参数恰为 `agent` 且处在睡眠状态的 `recheck` 正则助手。它随管道关闭退出。使用 `interactive_shell`、`subagent`、`intercom`、`bg_wait` 后保守地阻止休眠，必要时使用 `/sleep release`。检查不会识别所有第三方插件的远端任务、独立守护进程或重载前的状态。有此类工作时使用 `/sleep off`。扩展可在任务期间发送 `pi.events.emit('auto-sleep:hold', id)`，结束时发送 `pi.events.emit('auto-sleep:release', id)`，使用唯一的字符串 id。重载后需重新声明。

只恢复已经保存的会话。未发送的编辑器文本会阻止休眠。未保存的扩展状态、撤销栈、审批和后台连接不会随进程保留。命令行使用白名单，未知参数、启动提示词、API 密钥参数和无法确认的工作目录会阻止休眠。不要在另一个窗口同时编辑同一会话文件。

Unix 下 Pi 正常关闭界面和扩展后，进程在退出阶段通过 execve 切换到 Bash，保持原 PID 和终端。唤醒时 `resume.mjs` 核对文件设备、inode、大小和修改时间，通过原 Node 和 Pi 入口执行 `--session` 加绝对路径。入口或文件变化会中止恢复。此时可检查文件并用 `pi -r` 选择。休眠不是跨终端重启的保证，正常关停会清除终端的原生恢复记录。关闭休眠窗格或重启终端服务后可能需要手动恢复。

## 更新与卸载

新启动的 Pi 会自动加载已注册的插件。已打开的空闲会话可用 `/reload` 重载所有扩展。临时禁用可设置环境变量 `PI_AUTO_SLEEP_DISABLED=1`。更新或卸载前先唤醒所有休眠中的会话。源码注册安装可在原目录执行 `pi remove .`，全局 npm 安装可用 `npm uninstall -g pi-auto-sleep` 移除。

## 回归

从插件目录运行。测试使用临时 HOME、私有 PTY、合成历史和离线 Pi，不需要模型凭据。`--ui` 需要本机的 pi-powerline-footer 和 pi-polish。

```sh
npm ci --ignore-scripts
npm test
npm run test:terminal
npm run test:unix
python3 -B test/pty_check.py --guards --auto
python3 -B test/pty_check.py --regular --auto
python3 -B test/pty_check.py --ui
python3 -B test/pty_check.py --checker --guards  # 需要本机 macOS arm64 recheck
python3 -B test/pty_check.py --changed
python3 -B test/pty_check.py --upgrade  # 脚本损坏时阻止休眠，等待期间更新脚本后仍可唤醒
python3 -B test/rex_check.py  # 私有 Rex 服务，覆盖直启、交互式 zsh、同窗格手动恢复与标签清理
```

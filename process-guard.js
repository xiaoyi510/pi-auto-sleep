import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { knownHelper } from "./activity.js";
import { checkWindowsChildren } from "./windows.js";

const ps = fs.existsSync("/bin/ps") ? "/bin/ps" : "/usr/bin/ps";
// Only the matching native MCP regex checker, asleep on its parent pipe, can be ignored.
function idleChecker(dir, pid, command) {
  const platform = process.platform === "darwin" ? "macos" : process.platform;
  const exe = path.join(
    dir,
    "npm",
    "node_modules",
    `recheck-${platform}-${process.arch}`,
    "recheck",
  );
  if (command !== exe || !fs.existsSync(exe) || fs.realpathSync(exe) !== exe) return false;
  const info = spawnSync(ps, ["-ww", "-p", String(pid), "-o", "ppid=,stat=,command="], {
    encoding: "utf8",
    timeout: 600,
  });
  const match = info.stdout?.trim().match(/^(\d+)\s+(\S+)\s+(.+)$/);
  return (
    info.status === 0 &&
    match &&
    Number(match[1]) === process.pid &&
    knownHelper(exe, match[3], match[2])
  );
}

export function processBlocker(dir) {
  if (process.platform === "win32") return checkWindowsChildren();
  const result = spawnSync(ps, ["-axww", "-o", "pid=,ppid=,pgid=,tpgid=,comm="], {
    encoding: "utf8",
    timeout: 1500,
    maxBuffer: 4 * 1024 * 1024,
  });
  if (result.status !== 0) return "进程检查失败";
  let foreground = false;
  for (const row of result.stdout.trim().split("\n")) {
    const entry = row.trim().match(/^(\d+)\s+(\d+)\s+(-?\d+)\s+(-?\d+)\s+(.+)$/);
    if (!entry) continue;
    const [pid, parent, group, fg] = entry.slice(1, 5).map(Number);
    if (parent === process.pid && pid !== result.pid && !idleChecker(dir, pid, entry[5]))
      return "有子进程 · PID " + pid;
    if (pid === process.pid) foreground = fg > 0 && fg === group;
  }
  return foreground ? null : "终端进程组不在前台";
}

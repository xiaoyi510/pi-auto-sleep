import path from "node:path";
import { spawnSync } from "node:child_process";

// The first PowerShell launch on a fresh Windows host can take over five seconds.
let coldStart = true;

// Never include the session path, label, environment values or user input in PowerShell code.
function query(script) {
  const exe = path.win32.join(
    process.env.SystemRoot || "C:\\Windows",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  const result = spawnSync(
    exe,
    [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "$ErrorActionPreference='Stop'; " + script,
    ],
    { encoding: "utf8", windowsHide: true, timeout: coldStart ? 15000 : 5000, stdio: ["ignore", "pipe", "ignore"] },
  );
  coldStart = false;
  if (result.error?.code === "ETIMEDOUT") throw Error("Windows 进程检查超时");
  if (result.status !== 0) throw Error("Windows 进程检查失败，请检查 PowerShell 和 CIM");
  return { value: JSON.parse(result.stdout.trim()), pid: result.pid };
}

export function windowsBlocker(info, probePid) {
  if (
    !Number.isInteger(probePid) ||
    probePid <= 0 ||
    info?.self !== probePid ||
    !Array.isArray(info.children) ||
    !info.children.every((id) => Number.isSafeInteger(id) && id > 0) ||
    !info.children.includes(probePid)
  )
    return "Windows 进程检查失败";
  const child = info.children.find((id) => id !== probePid);
  return child ? `有子进程 · PID ${child}` : null;
}

export function checkWindowsChildren() {
  const { value, pid } = query(
    `$children=@(Get-CimInstance -ClassName Win32_Process -Filter 'ParentProcessId=${process.pid}' | ForEach-Object { [int]$_.ProcessId }); [pscustomobject]@{self=$PID; children=$children} | ConvertTo-Json -Compress`,
  );
  return windowsBlocker(value, pid);
}

export function windowsProcesses(rows) {
  if (!Array.isArray(rows)) throw Error("Windows 进程列表无效");
  return rows.map(({ pid, started, name }) => {
    if (
      !Number.isSafeInteger(pid) ||
      pid <= 0 ||
      typeof started !== "string" ||
      !/^\d+$/.test(started) ||
      !["node", "pi"].includes(name)
    )
      throw Error("Windows 进程记录无效");
    return { pid, started, program: name, tty: "Windows" };
  });
}

export function listWindowsProcesses() {
  const { value } = query(
    `$rows=@(Get-Process -Name node,pi -ErrorAction SilentlyContinue | ForEach-Object { try { [pscustomobject]@{pid=$_.Id; started=$_.StartTime.ToUniversalTime().Ticks.ToString(); name=$_.ProcessName.ToLowerInvariant()} } catch {} }); ConvertTo-Json -InputObject $rows -Compress`,
  );
  return windowsProcesses(value);
}

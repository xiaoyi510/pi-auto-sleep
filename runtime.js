import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { defaults, resumeFlags, validSettings } from "./policy.js";
import { sessionStamp } from "./session.js";
import { hostConnected, protocol } from "./handoff.js";

const waiter = fileURLToPath(new URL("./wake.sh", import.meta.url));
const resume = fileURLToPath(new URL("./resume.mjs", import.meta.url));
const cli = process.argv[1];
const flags = resumeFlags(process.argv.slice(2));
const startDir = process.cwd();
let validatedSource;

// Give Bash the exact program that passed validation. A later update to wake.sh
// must not affect a waiter that is already blocked inside read.
function waiterSource() {
  const source = fs.readFileSync(waiter, "utf8");
  if (source !== validatedSource) {
    if (!source.includes('exec "$@"') || source.includes("\0") || Buffer.byteLength(source) > 32768)
      throw Error("唤醒脚本不完整，保留会话");
    const check = spawnSync("/bin/bash", ["-p", "-n", "-c", source, waiter], {
      stdio: "ignore",
      timeout: 1000,
    });
    if (check.status !== 0) throw Error("唤醒脚本检查失败，保留会话");
    validatedSource = source;
  }
  return validatedSource;
}

export function preferences(dir, id) {
  const base = path.join(dir, "auto-sleep");
  const global = path.join(base, "settings.json");
  const local = path.join(base, createHash("sha256").update(id).digest("hex") + ".json");
  function read(file) {
    if (!fs.existsSync(file)) return {};
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!validSettings(data)) throw Error("休眠配置无效");
    return data;
  }
  return {
    load: () => ({ ...defaults, ...read(global), ...read(local) }),
    update(patch, all = false) {
      const target = all ? global : local;
      const data = { ...read(target), ...patch };
      if (!validSettings(data)) throw Error("休眠配置无效");
      fs.mkdirSync(base, { recursive: true, mode: 0o700 });
      const tmp = target + "." + randomUUID();
      fs.writeFileSync(tmp, JSON.stringify(data) + "\n", { mode: 0o600, flag: "wx" });
      fs.renameSync(tmp, target);
    },
    reset: () => fs.rmSync(local, { force: true }),
  };
}

export function pressure() {
  if (process.platform === "darwin") {
    const r = spawnSync("/usr/sbin/sysctl", ["-n", "kern.memorystatus_vm_pressure_level"], {
      encoding: "utf8",
      timeout: 800,
    });
    return Number(r.stdout) || 1;
  }
  return 1;
}

export function prepare(ctx) {
  const hosted = hostConnected();
  if (!hosted && process.platform === "win32")
    throw Error("Windows 请使用 pi-sleep run 启动 Pi，当前会话保持运行");
  if (
    !hosted &&
    (typeof process.execve !== "function" || !["darwin", "linux"].includes(process.platform))
  )
    throw Error("需要支持 execve 的 Node.js 或 pi-sleep run");
  if (
    !flags ||
    process.execArgv.length ||
    !cli ||
    !path.isAbsolute(cli) ||
    (path.basename(cli) !== "cli.js" && path.basename(cli) !== "pi")
  )
    throw Error("启动参数无法安全重放");
  fs.accessSync(cli, fs.constants.R_OK);
  if (!hosted) {
    for (const file of [waiter, resume]) fs.accessSync(file, fs.constants.R_OK);
    for (const file of ["/bin/bash", "/bin/stty"]) fs.accessSync(file, fs.constants.X_OK);
  }
  const sm = ctx.sessionManager;
  const file = sm.getSessionFile();
  if (!file || !path.isAbsolute(file) || !fs.existsSync(file)) throw Error("会话尚未落盘");
  if (startDir !== ctx.cwd || ctx.cwd !== process.cwd() || ctx.cwd !== sm.getCwd())
    throw Error("会话工作目录已变化");
  const id = sm.getSessionId();
  const stamp = sessionStamp(file, id, startDir);
  if (sm.getEntries().at(-1)?.id !== sm.getLeafId()) throw Error("当前会话分支不是最新保存位置");
  const label = (sm.getSessionName() || path.basename(ctx.cwd) || id)
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .slice(0, 65);
  if (hosted) return { type: protocol, file, id, label, stamp };
  return [
    "/bin/bash",
    "-p",
    "-c",
    waiterSource(),
    waiter, // $0. Labels, flags and paths remain separate positional arguments.
    label,
    process.execPath,
    resume,
    stamp,
    id,
    cli,
    ...flags,
    "--session",
    file,
  ];
}

// Run after Pi has torn down extensions, drained input and restored terminal state.
export function park(args) {
  try {
    process.execve("/bin/bash", args, process.env);
  } catch {
    fs.writeSync(2, "无法进入休眠，请使用上方 Pi 命令继续会话。\n");
  }
}

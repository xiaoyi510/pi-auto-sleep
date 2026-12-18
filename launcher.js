import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { protocol, resumeArgs, wakeParser } from "./handoff.js";
import { publisher } from "./registry.js";

const extension = fileURLToPath(new URL("./index.js", import.meta.url));
const packagePath = path.join(
  "node_modules",
  "@earendil-works",
  "pi-coding-agent",
  "dist",
  "bundle",
  "cli.js",
);

// Resolve the Node entry directly. Do not evaluate a .cmd shim or a shell command.
export function findPi() {
  const override = process.env.PI_AUTO_SLEEP_CLI;
  if (override) {
    if (!path.isAbsolute(override) || !fs.statSync(override).isFile())
      throw Error("PI_AUTO_SLEEP_CLI 必须指向 Pi 的 cli.js 绝对路径");
    return fs.realpathSync(override);
  }
  const install = path.join(os.homedir(), ".pi", "agent", "install");
  const roots = (process.env.PATH || "").split(path.delimiter).filter((p) => path.isAbsolute(p));
  for (const root of roots) {
    const shim = path.join(root, process.platform === "win32" ? "pi.cmd" : "pi");
    if (!fs.existsSync(shim)) continue;
    const target = fs.realpathSync(shim);
    if (path.basename(target) === "cli.js") return target;
    for (const base of [root, path.resolve(root, "../.."), path.resolve(root, "../lib")]) {
      const file = path.join(base, packagePath);
      if (fs.existsSync(file)) return fs.realpathSync(file);
    }
  }
  const current = path.join(install, "current-version");
  if (fs.existsSync(current)) {
    const version = fs.readFileSync(current, "utf8").trim();
    if (/^\d+\.\d+\.\d+[\w.-]*$/.test(version)) {
      const entry = path.join(install, "releases", version, packagePath);
      if (fs.existsSync(entry)) return fs.realpathSync(entry);
    }
  }
  throw Error("找不到 Pi，请安装 @earendil-works/pi-coding-agent 或设置 PI_AUTO_SLEEP_CLI");
}

function launch(cli, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, ...args], {
      stdio: ["inherit", "inherit", "inherit", "ipc"],
      env: { ...process.env, PI_AUTO_SLEEP_HOST: String(process.pid) },
      shell: false,
    });
    let plan;
    child.on("message", (message) => {
      if (message?.type === protocol) plan = message;
    });
    child.once("error", reject);
    child.once("close", (code, signal) =>
      resolve({ code: code ?? 1, plan: code === 0 && !signal ? plan : undefined }),
    );
  });
}

function waitForWake(label) {
  const input = process.stdin;
  const oldMode = input.isRaw;
  const read = wakeParser();
  return new Promise((resolve) => {
    function finish(value) {
      input.off("data", data);
      input.off("end", end);
      input.off("error", error);
      input.pause();
      try {
        input.setRawMode(!!oldMode);
      } catch {
        value = "cancel";
      }
      process.stdout.write(`\x1b[?1004l\x1b[?2004l\x1b]0;${label}\x07\r\n`);
      resolve(value === true);
    }
    function data(chunk) {
      const value = read(chunk);
      if (value) finish(value);
    }
    function end() {
      finish("cancel");
    }
    function error() {
      finish("cancel");
    }
    input.setRawMode(true);
    input.on("data", data);
    input.once("end", end);
    input.once("error", error);
    process.stdout.write(
      `\x1b]0;💤 Pi 已进入休眠 · ${label}\x07\x1b[?2004h\x1b[?1004h\r\n💤 Pi 已进入休眠 · ${label}\r\n切回终端或按 Enter 恢复，恢复后再输入。\r\n`,
    );
    input.resume();
  });
}

export async function supervise(args, dir) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw Error("pi-sleep run 需要交互式终端");
  const cli = findPi(),
    cwd = process.cwd();
  // Linux Node 24 can report its main thread as MainThread in ps(1).
  if (process.platform === "linux") process.title = "pi-sleep";
  const original = ["-e", extension, ...args];
  const index = args.indexOf("--agent-dir");
  if (index >= 0 && args[index + 1]) dir = path.resolve(args[index + 1]);
  const status = publisher(dir);
  // The foreground console delivers Ctrl+C to both processes. Pi handles it while active.
  const ignore = () => {};
  process.on("SIGINT", ignore);
  try {
    let next = original;
    for (;;) {
      const { code, plan } = await launch(cli, next);
      if (!plan) return code;
      resumeArgs(plan, original, cwd);
      const label = String(plan.label || "Pi")
        .replace(/[\p{Cc}\p{Cf}]/gu, "")
        .slice(0, 65);
      status.write({ name: label, last: Date.now(), sleeping: true, hosted: true });
      const awake = await waitForWake(label);
      status.remove();
      if (!awake) return 0;
      next = resumeArgs(plan, original, cwd);
    }
  } finally {
    status.remove();
    process.off("SIGINT", ignore);
  }
}

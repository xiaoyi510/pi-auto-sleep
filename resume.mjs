import fs from "node:fs";
import { sessionStamp } from "./session.js";

// Also covers waiters already sleeping when label support was installed.
if (process.env.REX_BLOCK) {
  try {
    const { syncLabel } = await import("./rex-label.mjs");
    syncLabel("wake", process.pid);
  } catch {
    /* Optional integration must never prevent session recovery. */
  }
}

// A fresh Node checks the saved file before handing control back to Pi. Never create
// a new session if a file was removed, moved, or edited while the terminal slept.
const [stamp, id, cli, ...args] = process.argv.slice(2);
try {
  if (sessionStamp(args.at(-1), id, process.cwd()) !== stamp) throw Error();
  fs.accessSync(cli, fs.constants.R_OK);
  process.execve(process.execPath, [process.execPath, cli, ...args], process.env);
} catch {
  console.error("会话文件或 Pi 入口已变化，已停止自动恢复。请检查文件并用 pi -r 选择会话。");
  process.exitCode = 1;
}

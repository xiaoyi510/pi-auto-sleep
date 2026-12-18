// Optional Rex integration. Only default, single-pane window labels are ours to borrow.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

export function updateLabel(io, block, pid, action) {
  const saved = io.get();
  const restoring = action === "wake" || action === "startup";
  if (restoring && (saved?.block !== block || !saved?.label?.startsWith("💤 Pi 已进入休眠 · ")))
    return false;
  if (action === "wake" && saved.pid !== pid) return false;
  const view = io.inspect();
  const win = view.windows.find((w) =>
    w.layers.some((l) => l.blocks.some((b) => b.block_id === block)),
  );
  if (!win) return false;
  const foreground = io.foreground(view.session_id);
  if (foreground?.pid !== pid) return false;
  // A manually restarted Pi has a different PID. It can reclaim this pane only
  // as the current foreground Pi, with the original window and label receipt.
  if (action === "startup" && foreground.argv0 !== "pi") return false;
  const original = `Window ${win.window_id.slice(-8)}`;
  let value;
  if (action === "sleep") {
    if (win.label !== original || win.layers.flatMap((l) => l.blocks).length !== 1) return false;
    const { title, owner } = io.title(view.session_id);
    if (
      owner?.pid !== pid ||
      owner.name !== "bash" ||
      !title?.startsWith("💤 Pi 已进入休眠 · ") ||
      title.length > 128 ||
      /[\p{Cc}\p{Cf}]/u.test(title)
    )
      return false;
    value = title.trim();
    io.set({ pid, block, window: win.window_id, label: value });
  } else if (restoring) {
    if (win.window_id !== saved.window || win.label !== saved.label) {
      io.set(undefined);
      return false;
    }
    value = ""; // Empty resets Rex's automatic label, including future app and directory changes.
  } else return false;
  io.rename(view.session_id, win.window_id, value);
  const confirmed =
    io.inspect().windows.find((w) => w.window_id === win.window_id)?.label === (value || original);
  if (restoring && confirmed) io.set(undefined);
  return confirmed;
}

export function syncLabel(action, pid, block = process.env.REX_BLOCK) {
  if (!/^block:[0-9a-f-]{36}$/.test(block || "") || !Number.isSafeInteger(pid) || pid <= 1)
    return false;
  const cli = path.join(
    os.homedir(),
    "Library/Application Support/com.superlogical.rex/RexServer/Versions/Current/Rex Server.app/Contents/MacOS/rex",
  );
  const dir = path.join(os.homedir(), ".local/state/pi-auto-sleep");
  const file = path.join(dir, `${block.slice(6)}.json`);
  if ((action !== "sleep" && !fs.existsSync(file)) || !fs.existsSync(cli)) return false;
  const call = (...args) =>
    JSON.parse(
      execFileSync(cli, ["--autostart=false", ...args], {
        encoding: "utf8",
        timeout: 850,
        stdio: ["ignore", "pipe", "ignore"],
      }),
    );
  return updateLabel(
    {
      inspect: () => call("session", "inspect", block, "--json"),
      foreground: (sid) => call("block", "call", "-s", sid, "-b", block, "process").foreground,
      title: (sid) => call("block", "call", "-s", sid, "-b", block, "title"),
      rename: (session_id, window_id, label) =>
        call(
          "api",
          "call",
          "-s",
          session_id,
          "session.set_window_label",
          JSON.stringify({ session_id, window_id, label }),
        ),
      get: () => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : undefined),
      set: (value) => {
        if (!value) return fs.rmSync(file, { force: true });
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
        const tmp = file + "." + process.pid;
        fs.writeFileSync(tmp, JSON.stringify(value), { mode: 0o600, flag: "wx" });
        fs.renameSync(tmp, file);
      },
    },
    block,
    pid,
    action,
  );
}

if (
  process.argv[1]?.endsWith("/rex-label.mjs") &&
  fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    if (!syncLabel(process.argv[2], Number(process.argv[3]))) process.exitCode = 1;
  } catch {
    process.exitCode = 1;
  }
}

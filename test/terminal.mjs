// Real TTY on Unix and ConPTY on Windows. Offline, isolated history, no model prompt.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { stripVTControlCharacters } from "node:util";
import { createRequire } from "node:module";
import { findPi } from "../launcher.js";
import { listSessions } from "../registry.js";
const { spawn } = createRequire(import.meta.url)("@lydell/node-pty");
const root = fileURLToPath(new URL("../", import.meta.url));
const cli = findPi();
const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "pi-sleep-")));
const agent = path.join(home, ".pi", "agent");
const session = path.join(home, "history & 中文.jsonl");
const rows = fs
  .readFileSync(path.join(root, "test", "session.jsonl"), "utf8")
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line));
rows[0].cwd = home;
fs.writeFileSync(session, rows.map((x) => JSON.stringify(x)).join("\n") + "\n");
const env = {
  HOME: home,
  USERPROFILE: home,
  PI_CODING_AGENT_DIR: agent,
  PI_OFFLINE: "1",
  PI_AUTO_SLEEP_CLI: cli,
  TERM: "xterm-256color",
  LANG: "en_US.UTF-8",
};
for (const key of [
  "PATH",
  "SystemRoot",
  "ComSpec",
  "PATHEXT",
  "TMP",
  "TEMP",
  "TMPDIR",
  "SHELL",
  "WINDIR",
  "ProgramFiles",
  "ProgramFiles(x86)",
  "ProgramW6432",
  "PSModulePath",
  "USERNAME",
]) {
  if (process.env[key]) env[key] = process.env[key];
}
if (process.platform === "win32") {
  env.LOCALAPPDATA = path.join(home, "Local");
  env.APPDATA = path.join(home, "Roaming");
}
const terminal = spawn(
  process.execPath,
  [
    path.join(root, "list.mjs"),
    "run",
    "--offline",
    "--no-mcp",
    "--no-approve",
    "--no-context-files",
    "--session",
    session,
  ],
  { cwd: home, env, cols: 150, rows: 48, name: "xterm-256color" },
);
let output = "",
  exit;
terminal.onData((data) => {
  output = (output + data).slice(-100000);
});
terminal.onExit((result) => {
  exit = result;
});
const text = () => stripVTControlCharacters(output).replace(/\s/g, "");
async function waitFor(predicate, description) {
  console.log(`Checking ${description}`);
  const end = Date.now() + 30000;
  while (Date.now() < end) {
    if (predicate()) return;
    if (exit) break;
    await delay(100);
  }
  throw Error(`Failed at ${description} (exit ${JSON.stringify(exit)}): ${text().slice(-1100)}`);
}
function send(input) {
  output = "";
  terminal.write(input);
}
const reported = () => listSessions(agent).filter((row) => row.updated);
async function ready() {
  await waitFor(() => text().includes("SLEEP_RESPONSE_OK"), "load saved response");
  await waitFor(() => reported().some((r) => r.pid !== terminal.pid), "active snapshot");
  const [row] = reported();
  assert.ok(row && row.pid !== terminal.pid && row.state !== "已休眠");
  return row.pid;
}
try {
  const original = await ready();
  for (const wake of ["\r", "\x1b[I"]) {
    send("/sleep\r");
    await waitFor(() => text().includes("恢复后再输入"), "enter sleep");
    const [host] = reported();
    assert.equal(host?.pid, terminal.pid);
    assert.equal(host.state, "已休眠");
    send("\x1b[200~example\r\x1b[201~");
    await delay(350);
    assert.equal(reported()[0]?.state, "已休眠");
    send(wake);
    const next = await ready();
    assert.notEqual(next, original);
    assert.equal(JSON.parse(fs.readFileSync(session, "utf8").split("\n")[0]).id, rows[0].id);
  }
  send("/quit\r");
  await waitFor(() => exit, "regular shutdown");
  assert.equal(exit.exitCode, 0);
  assert.equal(reported().length, 0);
  assert.equal(fs.readFileSync(session, "utf8").includes("💤"), false);
  console.log("PASS supervisor, same history, Enter, focus, paste, status and clean quit");
} catch (error) {
  // Log before cleanup so a stalled ConPTY teardown cannot hide the failing step.
  console.error(error);
  throw error;
} finally {
  if (!exit) {
    terminal.kill();
    await delay(500);
  } else if (process.platform === "win32") {
    // @lydell/node-pty beta.19 closes the output pipe on normal exit but only
    // disposes its ConPTY worker on kill. Release the test harness resources
    // directly after onExit, without sending a signal to an exited PID.
    terminal._agent._conoutSocketWorker.dispose();
    terminal._agent._inSocket.destroy();
  }
  fs.rmSync(home, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 });
}

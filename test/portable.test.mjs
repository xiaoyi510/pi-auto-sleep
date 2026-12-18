import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { wakeParser, hostConnected, resumeArgs } from "../handoff.js";
import {
  windowsBlocker,
  windowsProcesses,
  checkWindowsChildren,
  listWindowsProcesses,
} from "../windows.js";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { sessionStamp } from "../session.js";

test("supervisor accepts focus and enter, ignores split paste and control replies", () => {
  const read = wakeParser();
  for (const input of [
    "\x1b[O",
    "\x1b[1;2R",
    "x",
    "\x1b[20",
    "0~paste\r\n\x1b[I",
    "\x1b[20",
    "1~",
    "\x1b[",
  ]) {
    assert.equal(read(input), false);
  }
  assert.equal(read("I"), true);
  assert.equal(wakeParser()("\r"), true);
  assert.equal(wakeParser()("\n"), true);
  assert.equal(wakeParser()("\x03"), "cancel");
});
test("the managed path requires a live channel to the launching parent", () => {
  const proc = { ppid: 77, connected: true, env: { PI_AUTO_SLEEP_HOST: "77" }, send() {} };
  assert.ok(hostConnected(proc));
  assert.ok(!hostConnected({ ...proc, ppid: 78 }));
  assert.ok(!hostConnected({ ...proc, connected: false }));
  assert.ok(!hostConnected({ ...proc, send: undefined }));
});
test("resume only the exact saved session, no prompts or extra flags from the child", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pi resume "));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "历史 & $(test).jsonl");
  fs.writeFileSync(file, JSON.stringify({ type: "session", id: "abc", cwd: dir }) + "\n");
  const plan = {
    id: "abc",
    file,
    stamp: sessionStamp(file, "abc", dir),
    label: "name",
    flags: ["--api-key", "oops"],
  };
  assert.deepEqual(resumeArgs(plan, ["--offline", "--session", "old"], dir), [
    "--offline",
    "--session",
    file,
  ]);
  assert.throws(() => resumeArgs(plan, ["prompt"], dir));
  assert.throws(() => resumeArgs({ ...plan, id: "another" }, [], dir));
  assert.throws(() => resumeArgs(plan, [], os.tmpdir()));
  fs.appendFileSync(file, "{}\n");
  assert.throws(() => resumeArgs(plan, [], dir));
  fs.unlinkSync(file);
  assert.throws(() => resumeArgs(plan, [], dir));
  assert.equal(fs.existsSync(file), false);
});
test(
  "Windows CIM distinguishes a real child and the probe itself",
  { skip: process.platform !== "win32" },
  async () => {
    assert.ok(listWindowsProcesses().some((p) => p.pid === process.pid));
    assert.equal(checkWindowsChildren(), null);
    const child = spawn(process.execPath, ["-e", "setTimeout(()=>{},30000)"], { stdio: "ignore" });
    try {
      await once(child, "spawn");
      assert.equal(checkWindowsChildren(), `有子进程 · PID ${child.pid}`);
    } finally {
      const closed = once(child, "close");
      child.kill();
      await closed;
    }
    assert.equal(checkWindowsChildren(), null);
  },
);

test("Windows process checks fail closed and exclude only the checking process", () => {
  assert.equal(windowsBlocker({ self: 22, children: [22] }, 22), null);
  assert.match(windowsBlocker({ self: 22, children: [22, 71] }, 22), /71/);
  for (const x of [null, {}, { self: 66, children: [] }, { self: 22, children: [null] }])
    assert.ok(windowsBlocker(x, 22));
  assert.deepEqual(windowsProcesses([{ pid: 3, started: "123456", name: "node" }]), [
    { pid: 3, started: "123456", program: "node", tty: "Windows" },
  ]);
  assert.throws(() => windowsProcesses([{ pid: "a", started: 123 }]));
});

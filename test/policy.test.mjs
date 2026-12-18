import test from "node:test";
import assert from "node:assert/strict";
import { blocker, minutesFor, resumeFlags, validSettings, inputState } from "../policy.js";

const ready = { idle: true, draft: "", focus: false, editor: true, saved: true };
test("requires a clean, idle, saved session", () => {
  assert.equal(blocker(ready), null);
  for (const unsafe of [
    { idle: false },
    { pending: true },
    { draft: " " },
    { prompt: true },
    { editor: false },
    { busy: true },
    { saved: false },
    { held: true },
    { children: true },
    { overlay: true },
    { suspended: true },
  ]) {
    assert.ok(blocker({ ...ready, ...unsafe }, true), JSON.stringify(unsafe));
  }
});
test("foreground and unknown focus always veto background policy, manual wake is explicit", () => {
  for (const focus of [true, undefined]) {
    assert.ok(blocker({ ...ready, focus }));
    assert.equal(blocker({ ...ready, focus }, true), null);
    assert.equal(blocker({ ...ready, focus, background: false }), null);
  }
  assert.ok(blocker({ ...ready, disabled: true }));
});
test("time and pressure policy never lengthen a user timeout", () => {
  assert.equal(minutesFor({ minutes: 30 }, 4), 30);
  assert.equal(minutesFor({ minutes: 30, pressure: true }, 2), 10);
  assert.equal(minutesFor({ minutes: 30, pressure: true }, 4), 3);
  assert.equal(minutesFor({ minutes: 2, pressure: true }, 4), 2);
  assert.equal(validSettings({ minutes: 0 }), false);
  assert.equal(validSettings({ background: "no" }), false);
  assert.equal(
    validSettings({ minutes: 30, pressure: false, background: true, enabled: true }),
    true,
  );
});
test("focus and actual edits are distinct from terminal replies", () => {
  assert.equal(inputState("\x1b[O"), "out");
  assert.equal(inputState("\x1b[I"), "in");
  assert.equal(inputState("a"), "input");
  assert.equal(inputState("\x1b[13;2R"), "reply");
});
test("preserve restrictions and resource flags, never run prompts twice", () => {
  const flags = [
    "--no-approve",
    "--no-mcp",
    "--tools",
    "read,grep",
    "--offline",
    "--agent-dir",
    "/a b",
  ];
  assert.deepEqual(resumeFlags(["-c", ...flags, "--session", "old"]), flags);
  assert.deepEqual(resumeFlags(["--session-id", "original", "-r"]), []);
  for (const args of [
    ["--no-session"],
    ["--mode", "rpc"],
    ["--api-key", "secret"],
    ["--unknown"],
    ["do work"],
    ["--tools"],
    ["--fork", "x"],
  ])
    assert.equal(resumeFlags(args), null);
});

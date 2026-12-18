import test from "node:test";
import assert from "node:assert/strict";
import { initialActivity, inactivePane, knownHelper, describe, nextCheck } from "../activity.js";

test("a passive status refresh cannot postpone the first due check", () => {
  const at = 125000;
  const passive = nextCheck(at, false);
  assert.equal(passive.nextPublish, 145000);
  assert.ok(passive.retryAt <= 126000);
  const failed = nextCheck(130000, true);
  assert.equal(failed.retryAt, 145000);
});

const now = Date.parse("2026-12-18T10:00:00Z");
const messages = [
  { type: "message", timestamp: "2026-12-18T08:45:00Z" },
  { type: "session_info", timestamp: "2026-12-18T09:59:59Z" },
];
test("reload ignores metadata, respects more recent input and never carries an old timer into a wake", () => {
  assert.equal(initialActivity("reload", messages, now), now - 75 * 60000);
  assert.equal(initialActivity("reload", messages, now, now - 30000), now - 30000);
  for (const reason of ["startup", "resume", "new", "fork"])
    assert.equal(initialActivity(reason, messages, now), now);
  for (const timestamp of ["bad", "2031-12-18T09:00:00Z"])
    assert.equal(initialActivity("reload", [{ type: "message", timestamp }], now), now);
  assert.equal(initialActivity("reload", [], now), now);
});
test("only a positively identified inactive window or pane is background", () => {
  const view = {
    active_window_id: "a",
    windows: [
      {
        window_id: "a",
        focused_block_id: "active",
        layers: [{ blocks: [{ block_id: "active" }, { block_id: "other" }] }],
      },
      { window_id: "b", layers: [{ blocks: [{ block_id: "third" }] }] },
    ],
  };
  assert.equal(inactivePane(view, "active"), false);
  assert.equal(inactivePane(view, "other"), true);
  assert.equal(inactivePane(view, "third"), true);
  assert.equal(inactivePane(view, "missing"), false);
  assert.equal(inactivePane({}, "active"), false);
});
test("only the exact dormant adapter binary in agent mode is eligible", () => {
  const exe = "/home/a/npm/node_modules/recheck-macos-arm64/recheck";
  assert.equal(knownHelper(exe, exe + " agent", "S+"), true);
  for (const [cmd, state] of [
    [exe + " agent", "R"],
    [exe + " agent --more", "S"],
    ["/usr/bin/recheck agent", "S"],
    [exe + " other", "I"],
    [exe + " agent", "T"],
  ])
    assert.equal(knownHelper(exe, cmd, state), false);
});
test("read-only report distinguishes scheduled sleep, waiting for focus and actual blocks", () => {
  const row = { last: now - 600000, minutes: 30 };
  assert.match(describe(row, now), /20 分钟/);
  assert.equal(describe({ ...row, reason: "等待终端失焦" }, now), "等待终端失焦");
  assert.equal(describe({ ...row, sleeping: true }, now), "已休眠");
  assert.match(describe({ ...row, minutes: 5 }, now), /检查/);
});

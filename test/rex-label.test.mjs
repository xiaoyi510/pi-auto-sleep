import test from "node:test";
import assert from "node:assert/strict";
import { updateLabel } from "../rex-label.mjs";
const block = "block:00000000-0000-4000-8000-000000000001";
const name = "💤 Pi 已进入休眠 · 内存排查";
const base = "Window 00000002";
function fixture(label = base) {
  const win = {
    label,
    window_id: "window:00000000-0000-4000-8000-000000000002",
    layers: [{ blocks: [{ block_id: block }] }],
  };
  const view = { session_id: "s", windows: [win] };
  let memo;
  return {
    win,
    view,
    get: () => memo,
    set: (v) => (memo = v),
    inspect: () => view,
    foreground: () => ({ pid: 42, argv0: "/bin/bash" }),
    title: () => ({ title: name, owner: { pid: 42, name: "bash" } }),
    rename: (s, w, text) => {
      assert.equal(w, win.window_id);
      win.label = text || base;
    },
  };
}
test("temporary Rex label restores automatic window naming", () => {
  const t = fixture();
  assert.ok(updateLabel(t, block, 42, "sleep"));
  assert.equal(t.win.label, name);
  assert.ok(updateLabel(t, block, 42, "wake"));
  assert.equal(t.win.label, base);
  assert.equal(t.get(), undefined);
});
test("a manually restarted Pi clears only this pane's stale sleep label", () => {
  const t = fixture();
  assert.ok(updateLabel(t, block, 42, "sleep"));
  t.foreground = () => ({ pid: 73, argv0: "pi" });
  assert.ok(!updateLabel(t, block, 73, "wake"));
  assert.ok(!updateLabel(t, block, 72, "startup"));
  assert.equal(t.win.label, name);
  assert.ok(updateLabel(t, block, 73, "startup"));
  assert.equal(t.win.label, base);
  assert.equal(t.get(), undefined);
});
test("startup respects missing ownership, another foreground app and user edits", () => {
  const t = fixture(name);
  t.foreground = () => ({ pid: 73, argv0: "pi" });
  assert.ok(!updateLabel(t, block, 73, "startup"));
  assert.equal(t.win.label, name);
  const s = fixture();
  assert.ok(updateLabel(s, block, 42, "sleep"));
  assert.ok(!updateLabel(s, block, 42, "startup"));
  assert.equal(s.win.label, name);
  s.win.label = "已重新命名";
  s.foreground = () => ({ pid: 73, argv0: "pi" });
  assert.ok(!updateLabel(s, block, 73, "startup"));
  assert.equal(s.win.label, "已重新命名");
  assert.equal(s.get(), undefined);
});
test("never replace custom names, split panes, stale foreground or a manual change while asleep", () => {
  const t = fixture("我的标签");
  assert.ok(!updateLabel(t, block, 42, "sleep"));
  assert.equal(t.win.label, "我的标签");
  const s = fixture();
  s.win.layers[0].blocks.push({ block_id: "another" });
  assert.ok(!updateLabel(s, block, 42, "sleep"));
  const old = fixture();
  assert.ok(!updateLabel(old, block, 43, "sleep"));
  const edited = fixture();
  updateLabel(edited, block, 42, "sleep");
  edited.win.label = "用户修改";
  updateLabel(edited, block, 42, "wake");
  assert.equal(edited.win.label, "用户修改");
});

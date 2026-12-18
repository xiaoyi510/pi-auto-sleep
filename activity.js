// Keep a real interaction separate from metadata appended by reloads and extensions.
export function initialActivity(reason, entries, now, prior = 0) {
  if (reason !== "reload") return now;
  const entry = entries.findLast((e) => e.type === "message");
  const saved = Date.parse(entry?.timestamp);
  return Number.isFinite(saved) && saved > 0 && saved <= now && prior <= now
    ? Math.max(saved, prior)
    : now;
}

export function inactivePane(view, block) {
  if (
    !view?.active_window_id ||
    !block ||
    !view.windows?.some((w) => w.window_id === view.active_window_id)
  )
    return false;
  const matches = view.windows.filter((w) =>
    w.layers?.some((l) => l.blocks?.some((b) => b.block_id === block)),
  );
  if (matches.length !== 1 || !matches[0].window_id) return false;
  const win = matches[0];
  return (
    win.window_id !== view.active_window_id ||
    Boolean(win.focused_block_id && win.focused_block_id !== block)
  );
}

export function knownHelper(executable, command, status) {
  return Boolean(executable && command === `${executable} agent` && /^[SI]/.test(status));
}

// A routine report just before the idle deadline must not impose the cooldown
// reserved for attempts that were actually due and blocked.
export function nextCheck(time, due) {
  return { nextPublish: time + 20000, retryAt: due ? time + 15000 : 0 };
}

export function describe(row, now = Date.now()) {
  if (row.sleeping) return "已休眠";
  if (row.reason) return row.reason;
  const remaining = Math.ceil(
    (Math.max(row.notBefore || 0, row.last + row.minutes * 60000) - now) / 60000,
  );
  if (remaining <= 0) return "已到时间，等待安全检查";
  return `约 ${remaining} 分钟后休眠`;
}

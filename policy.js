export const defaults = { enabled: true, minutes: 30, background: true, pressure: false };

export function validSettings(s) {
  return (
    s &&
    typeof s === "object" &&
    !Array.isArray(s) &&
    Object.entries(s).every(([k, v]) =>
      k === "minutes"
        ? Number.isInteger(v) && v >= 1 && v <= 1440
        : ["enabled", "background", "pressure"].includes(k) && typeof v === "boolean",
    )
  );
}

export function minutesFor(s, pressure) {
  if (!s.pressure) return s.minutes;
  return Math.min(s.minutes, pressure === 4 ? 3 : pressure === 2 ? 10 : Infinity);
}

export function inputState(data) {
  if (data === "\x1b[I") return "in";
  if (data === "\x1b[O") return "out";
  if (/^\x1b(?:\[\d+;\d+R|\]\d+;.*(?:\x07|\x1b\\))$/.test(data)) return "reply";
  return "input";
}

export function blocker(s, manual = false) {
  if (!s.idle || s.busy || s.pending) return "任务或消息尚未完成";
  if (s.prompt || s.overlay || !s.editor) return "正在等待确认或编辑器未就绪";
  if (s.draft !== "") return "有未发送草稿";
  if (s.held) return "后台任务状态未解除";
  if (s.suspended || s.children) return "终端未就绪或有子进程";
  if (!s.saved) return "会话未保存或无法安全恢复";
  if (!manual && s.disabled) return "当前会话已常驻";
  if (!manual && s.background !== false && s.focus !== false) return "等待终端失焦信号";
  return null;
}

// Only replay options whose startup behaviour is known. No prompts, API keys or actions.
const simple = new Set([
  "--offline",
  "--no-mcp",
  "--no-context-files",
  "-nc",
  "--no-approve",
  "-na",
  "--no-tools",
  "-nt",
  "--no-builtin-tools",
  "-nbt",
  "--no-skills",
  "-ns",
  "--no-themes",
  "--no-prompt-templates",
  "-np",
  "--no-extensions",
  "-ne",
  "--verbose",
]);
const valued = new Set([
  "--tools",
  "-t",
  "--agent-dir",
  "--session-dir",
  "--models",
  "--extension",
  "-e",
  "--skill",
  "--prompt-template",
  "--theme",
]);
export function resumeFlags(argv) {
  const flags = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (["--continue", "-c", "--resume", "-r"].includes(arg)) continue;
    if (simple.has(arg)) flags.push(arg);
    else if (["--session", "--session-id", "-n", "--name"].includes(arg) || valued.has(arg)) {
      const value = argv[++i];
      if (!value || value.startsWith("-")) return null;
      if (valued.has(arg)) flags.push(arg, value);
    } else return null;
  }
  return flags;
}

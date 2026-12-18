import { resumeFlags } from "./policy.js";
import { sessionStamp } from "./session.js";

export const protocol = "pi-auto-sleep/v1";
export function hostConnected(proc = process) {
  return (
    proc.env.PI_AUTO_SLEEP_HOST === String(proc.ppid) &&
    proc.connected === true &&
    typeof proc.send === "function"
  );
}

export function resumeArgs(plan, original, cwd) {
  const flags = resumeFlags(original);
  if (!flags || !plan || sessionStamp(plan.file, plan.id, cwd) !== plan.stamp)
    throw Error("会话文件或启动参数已变化，已停止自动恢复。");
  return [...flags, "--session", plan.file];
}

// Consume bracketed paste without forwarding any terminal input to a new Pi process.
export function wakeParser() {
  let paste = false,
    sequence = "";
  return (chunk) => {
    for (const c of String(chunk)) {
      if (c === "\x1b") {
        sequence = c;
        continue;
      }
      if (!paste) {
        if (c === "\r" || c === "\n") return true;
        if (c === "\x03") return "cancel";
      }
      if (!sequence) continue;
      sequence += c;
      if (sequence === "\x1b[I" && !paste) return true;
      if (sequence === "\x1b[200~") paste = true;
      if (sequence === "\x1b[201~") paste = false;
      if (!/^\x1b\[(?:2(?:0[01]?)?)?$/.test(sequence)) sequence = "";
    }
    return false;
  };
}

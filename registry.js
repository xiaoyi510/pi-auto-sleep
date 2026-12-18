import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { describe } from "./activity.js";
import { listWindowsProcesses } from "./windows.js";

const ps = fs.existsSync("/bin/ps") ? "/bin/ps" : "/usr/bin/ps";
const clean = (value) =>
  String(value ?? "")
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .slice(0, 80);
function birth(pid) {
  if (process.platform === "win32") {
    const proc = listWindowsProcesses().find((row) => row.pid === pid);
    if (!proc) throw Error("无法核对进程");
    return proc.started;
  }
  return execFileSync(ps, ["-p", String(pid), "-o", "lstart="], {
    env: { LC_ALL: "C" },
    encoding: "utf8",
    timeout: 1200,
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
}
const folder = (dir) => path.join(dir, "auto-sleep", "live");

// A snapshot is advisory only. Sleep eligibility is always re-evaluated in Pi.
export function publisher(dir) {
  const base = folder(dir);
  const file = path.join(base, `${process.pid}.json`);
  let started;
  return {
    write(data) {
      try {
        started ??= birth(process.pid);
        fs.mkdirSync(base, { recursive: true, mode: 0o700 });
        const tmp = file + "." + randomUUID();
        fs.writeFileSync(
          tmp,
          JSON.stringify({
            ...data,
            name: clean(data.name),
            pid: process.pid,
            started,
            updated: Date.now(),
          }),
          { mode: 0o600, flag: "wx" },
        );
        fs.renameSync(tmp, file);
      } catch {
        /* An unwritable agent directory must not interfere with the terminal. */
      }
    },
    remove() {
      try {
        fs.rmSync(file, { force: true });
      } catch {
        /* stale records are ignored */
      }
    },
  };
}

function processesForTerminal() {
  if (process.platform === "win32") return listWindowsProcesses();
  const rows = [];
  const processes = execFileSync(ps, ["-axo", "pid=,tty=,lstart=,comm="], {
    env: { LC_ALL: "C" },
    encoding: "utf8",
    maxBuffer: 4194304,
    timeout: 1800,
  });
  for (const line of processes.split("\n")) {
    const parsed = line.match(/^\s*(\d+)\s+(\S+)\s+(.+?\d{2}:\d{2}:\d{2}\s+\d{4})\s+(.+?)\s*$/);
    if (!parsed) continue;
    const [, id, tty, started, command] = parsed;
    const pid = Number(id),
      program = path.basename(command);
    if (!["pi", "node", "bash", "pi-sleep"].includes(program) || tty.startsWith("?")) continue;
    rows.push({ pid, tty, started, program });
  }
  return rows;
}

export function listSessions(dir) {
  const now = Date.now(),
    rows = [];
  // Match process start time as well as PID so a stale record cannot label a reused PID.
  for (const { pid, tty, started, program } of processesForTerminal()) {
    let row;
    try {
      const stored = JSON.parse(fs.readFileSync(path.join(folder(dir), pid + ".json"), "utf8"));
      if (
        stored.pid === pid &&
        stored.started === started &&
        (stored.sleeping
          ? stored.hosted
            ? ["node", "pi-sleep"].includes(program)
            : program === "bash"
          : program !== "bash" && now - stored.updated < 90000)
      )
        row = stored;
    } catch {
      /* Uninstrumented session, stale process or a concurrent exit. */
    }
    if (row)
      rows.push({
        pid,
        tty,
        name: clean(row.name),
        idleMinutes: Math.max(0, Math.floor((now - row.last) / 60000)),
        state: clean(describe(row, now)),
        updated: row.updated,
      });
    else if (program === "pi")
      rows.push({
        pid,
        tty,
        name: "—",
        idleMinutes: null,
        state: "未上报（旧版、未加载或其他配置目录）",
      });
  }
  return rows.sort((a, b) => a.pid - b.pid);
}

export function report(rows) {
  return [
    "PID\t终端\t闲置\t状态\t会话",
    ...rows.map((r) =>
      [r.pid, r.tty, r.idleMinutes === null ? "—" : r.idleMinutes + " 分", r.state, r.name].join(
        "\t",
      ),
    ),
  ].join("\n");
}

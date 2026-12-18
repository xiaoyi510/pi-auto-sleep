// Optional fallback for already-backgrounded panes. No discovery, focus changes,
// shell execution or server startup. Ordinary terminals use focus reports alone.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { inactivePane } from "./activity.js";

export function verifiedBackground() {
  const block = process.env.REX_BLOCK;
  if (!/^block:[0-9a-f-]{36}$/.test(block || "") || process.platform !== "darwin") return false;
  const cli = path.join(
    os.homedir(),
    "Library/Application Support/com.superlogical.rex/RexServer/Versions/Current/Rex Server.app/Contents/MacOS/rex",
  );
  if (!fs.existsSync(cli)) return false;
  try {
    const query = (...args) =>
      JSON.parse(
        execFileSync(cli, ["--autostart=false", ...args], {
          encoding: "utf8",
          timeout: 850,
          stdio: ["ignore", "pipe", "ignore"],
        }),
      );
    const fg = query("block", "call", "-b", block, "process").foreground;
    return (
      fg?.pid === process.pid &&
      fg.argv0 === "pi" &&
      inactivePane(query("session", "inspect", "--json"), block)
    );
  } catch {
    return false;
  }
}

#!/usr/bin/env node
import os from "node:os";
import path from "node:path";
import { listSessions, report } from "./registry.js";
const dir = process.env.PI_CODING_AGENT_DIR || path.join(os.homedir(), ".pi", "agent");
const [command, ...args] = process.argv.slice(2);
try {
  if (command === "run") {
    const { supervise } = await import("./launcher.js");
    process.exitCode = await supervise(args, dir);
  } else if ((!command || command === "--json") && !args.length) {
    const rows = listSessions(dir);
    console.log(command === "--json" ? JSON.stringify(rows) : report(rows));
  } else {
    console.log("pi-sleep [--json]\npi-sleep run [Pi options]");
    if (command !== "--help" && command !== "-h") process.exitCode = 2;
  }
} catch (error) {
  console.error("pi-sleep:", error.message);
  process.exitCode = 1;
}

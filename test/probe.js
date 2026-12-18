// Loaded only in the isolated smoke-test HOME.
import { spawn } from "node:child_process";
export default function fixture(pi) {
  let child;
  pi.registerCommand("probe", {
    description: "Test lifecycle guards",
    handler(arg, ctx) {
      if (arg === "start") child = spawn("/bin/sleep", ["40"], { stdio: "ignore" });
      if (arg === "checker")
        spawn(
          process.env.PI_CODING_AGENT_DIR + "/npm/node_modules/recheck-macos-arm64/recheck",
          ["agent"],
          { stdio: ["pipe", "pipe", "ignore"] },
        );
      if (arg === "stop") child?.kill();
      if (arg === "hold") pi.events.emit("auto-sleep:hold", "test");
      if (arg === "release") pi.events.emit("auto-sleep:release", "test");
      ctx.ui.notify("probe-" + arg);
    },
  });
  pi.on("session_shutdown", () => child?.kill());
}

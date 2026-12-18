import { getAgentDir } from "@earendil-works/pi-coding-agent";
import { blocker, inputState, minutesFor } from "./policy.js";
import { describe, initialActivity, nextCheck } from "./activity.js";
import { verifiedBackground } from "./focus.js";
import { publisher, listSessions, report } from "./registry.js";
import { preferences, prepare, park, pressure } from "./runtime.js";
import { processBlocker } from "./process-guard.js";
import { syncLabel } from "./rex-label.mjs";
import { hostConnected } from "./handoff.js";

const focusOn = "\x1b[?1004h";
const focusOff = "\x1b[?1004l";
const usage = "/sleep [status | list | on | off | 1-1440 | settings | reset | release]";
const reloading = Symbol.for("pi-auto-sleep.reload");

export default function autoSleep(pi) {
  let current;
  pi.on("session_start", (event, ctx) => {
    if (
      ctx.mode !== "tui" ||
      !process.stdin.isTTY ||
      !process.stdout.isTTY ||
      process.env.PI_AUTO_SLEEP_DISABLED === "1"
    )
      return;
    const id = ctx.sessionManager.getSessionId();
    const prefs = preferences(getAgentDir(), id);
    const saved = globalThis[reloading];
    delete globalThis[reloading];
    const prior = event.reason === "reload" && saved?.id === id ? saved : undefined;
    const now = Date.now();
    const state = {
      ctx,
      prefs,
      id,
      registry: publisher(getAgentDir()),
      last: initialActivity(
        event.reason,
        event.reason === "reload" ? ctx.sessionManager.getBranch() : [],
        now,
        prior?.last,
      ),
      notBefore: now + 60000,
      holds: prior?.holds || new Set(),
      tools: new Set(),
      focus: undefined,
    };
    current = state;
    // Observe focus before fullscreen Pi consumes the sequence. Do not retain input.
    function observe(chunk) {
      const text = String(chunk);
      const kind = inputState(text);
      if (kind !== "out" && kind !== "in") return;
      if (kind === "out") {
        state.focus = false;
        return;
      }
      state.focus = true;
      state.beforeCommand = undefined;
      state.last = Date.now();
    }
    function enableFocus() {
      if (current === state) process.stdout.write(focusOn);
    }
    ctx.ui.setWidget(
      "auto-sleep-probe",
      (tui) => {
        state.tui = tui;
        return { render: () => [], invalidate() {} };
      },
      { placement: "belowEditor" },
    );
    process.stdin.prependListener("data", observe);
    process.on("SIGCONT", enableFocus);
    const unsubscribe = ctx.ui.onTerminalInput((data) => {
      // Pi filters the terminal negotiation replies here. Raw stdin also receives
      // these during a reload, even when the user has not pressed a key.
      const kind = inputState(data);
      if (kind === "in" || kind === "out") {
        observe(data);
        return { consume: true };
      }
      if (kind === "reply") return;
      if (state.focus === false) state.focus = undefined;
      if (data.startsWith("/") && ctx.ui.getEditorText() === "") state.beforeCommand = state.last;
      else if (!data.includes("\r") && !data.includes("\n") && ctx.ui.getEditorText() === "")
        state.beforeCommand = undefined;
      state.last = Date.now();
    });
    enableFocus();
    function tick() {
      if (current !== state || state.request) return;
      const time = Date.now();
      let due = false;
      try {
        const s = prefs.load();
        if (s.pressure && !(time < state.nextPressure)) {
          state.pressure = pressure();
          state.nextPressure = time + 30000;
        }
        const minutes = minutesFor(s, state.pressure);
        due = time >= Math.max(state.notBefore, state.last + minutes * 60000);
        if (!due && time < state.nextPublish) return;
        if (due && time < state.retryAt) return;
        const why = check(state, false, due);
        if (!state.request) publish(state, minutes, why);
      } catch (e) {
        publish(state, null, safeReason(e));
      }
      Object.assign(state, nextCheck(time, due));
    }
    const first = setTimeout(() => {
      if (current !== state || state.request) return;
      try {
        syncLabel("startup", process.pid);
      } catch {
        // Missing or unavailable Rex must not interfere with ordinary Pi sessions.
      }
      tick();
    }, 600);
    first.unref();
    const timer = setInterval(tick, 5000);
    timer.unref();
    state.cleanup = () => {
      clearTimeout(first);
      clearInterval(timer);
      process.stdin.off("data", observe);
      process.off("SIGCONT", enableFocus);
      unsubscribe();
      process.stdout.write(focusOff);
    };
  });

  function safeReason(e) {
    return /^[\u4e00-\u9fff]/.test(e?.message) && !e.code ? e.message : "状态检查失败，保留会话";
  }
  function publish(state, minutes, reason, sleeping = false) {
    const row = {
      name: state.ctx.sessionManager.getSessionName() || state.id,
      last: state.last,
      minutes,
      reason,
      sleeping,
      notBefore: state.notBefore,
    };
    state.registry.write(row);
    return row;
  }
  function check(state, manual, perform) {
    const { ctx, tui } = state;
    const config = state.prefs.load();
    const editor = tui?.getFocusedComponent?.();
    const reason = blocker(
      {
        idle: ctx.isIdle(),
        busy: state.running || state.tools.size,
        pending: ctx.hasPendingMessages(),
        prompt: state.prompt,
        overlay: !tui || tui.hasOverlay(),
        editor: typeof editor?.getExpandedText === "function" && !editor.isShowingAutocomplete?.(),
        draft: ctx.ui.getEditorText(),
        held: state.holds.size,
        suspended: !process.stdin.isRaw || process.stdin.isPaused(),
        saved: !!ctx.sessionManager.getSessionFile(),
        disabled: !config.enabled,
        focus: false, // Evaluate focus only after checking other blockers.
        background: config.background,
      },
      manual,
    );
    if (reason) return reason;
    const args = prepare(ctx);
    if (!manual && config.background && state.focus !== false) {
      if (state.focus === true) return "等待终端失焦";
      if (!verifiedBackground()) return "未确认后台，等待失焦";
    }
    // Avoid invoking CIM for passive ticks and foreground windows. Always
    // inspect children before requesting a shutdown, including manual sleep.
    if (process.platform !== "win32" || manual || perform) {
      const processReason = processBlocker(getAgentDir());
      if (processReason) return processReason;
    }
    if (perform && !state.request) {
      state.request = args;
      ctx.shutdown();
    }
    return null;
  }

  pi.on("session_shutdown", (event) => {
    const state = current;
    if (!state) return;
    current = undefined;
    state.cleanup();
    if (event.reason === "reload")
      globalThis[reloading] = {
        id: state.id,
        last: state.beforeCommand ?? state.last,
        holds: state.holds,
      };
    if (event.reason === "quit" && state.request) {
      if (!Array.isArray(state.request)) {
        state.registry.remove();
        // The waiting parent owns the terminal and will relaunch only on clean exit.
        if (!hostConnected()) return;
        return new Promise((resolve) => {
          process.send(state.request, (error) => {
            if (error) process.stderr.write("无法通知启动器，请使用上方命令恢复会话。\n");
            resolve();
          });
        });
      }
      publish(state, null, null, true);
      process.once("exit", (code) => {
        if (code === 0) park(state.request);
        state.registry.remove();
      });
    } else state.registry.remove();
  });
  for (const [event, key, value] of [
    ["agent_start", "running", true],
    ["agent_settled", "running", false],
    ["ui_prompt_start", "prompt", true],
    ["ui_prompt_end", "prompt", false],
  ]) {
    pi.on(event, () => {
      if (current) {
        current[key] = value;
        current.beforeCommand = undefined;
        current.last = Date.now();
      }
    });
  }
  pi.on("tool_execution_start", (e) => {
    if (!current) return;
    current.tools.add(e.toolCallId);
    // These tools may outlive their API call, even without a direct child PID.
    if (["interactive_shell", "subagent", "bg_wait", "intercom"].includes(e.toolName))
      current.holds.add("external");
  });
  pi.on("tool_execution_end", (e) => {
    current?.tools.delete(e.toolCallId);
  });
  pi.events.on("auto-sleep:hold", (id) => {
    if (typeof id === "string") current?.holds.add("extension:" + id);
  });
  pi.events.on("auto-sleep:release", (id) => {
    if (current && typeof id === "string") {
      current.holds.delete("extension:" + id);
      current.last = Date.now();
    }
  });

  pi.registerCommand("sleep", {
    description: "安全休眠并在终端恢复 · " + usage,
    async handler(args, ctx) {
      const state = current;
      if (!state || ctx.mode !== "tui" || state.request) return;
      const notify = (text) => ctx.ui.notify(text, "info");
      const cmd = args.trim();
      const query = cmd === "status" || cmd === "list";
      state.last = query ? (state.beforeCommand ?? state.last) : Date.now();
      state.beforeCommand = undefined;
      state.nextPublish = 0;
      state.retryAt = 0;
      try {
        if (!cmd) {
          // Footer extensions may briefly spawn git or system probes on each keystroke.
          // Recheck the entire state; never queue a shutdown after new activity.
          const last = state.last;
          let reason = check(state, true, true);
          if (reason?.startsWith("有子进程")) {
            await new Promise((resolve) => setTimeout(resolve, 450));
            if (state !== current || last !== state.last || state.request) return;
            reason = check(state, true, true);
          }
          if (reason) notify("暂不休眠 · " + reason);
        } else if (query) {
          const s = state.prefs.load();
          const minutes = minutesFor(s, s.pressure ? pressure() : 1);
          let why;
          try {
            why = check(state, false, false);
            if (why?.startsWith("有子进程")) {
              await new Promise((resolve) => setTimeout(resolve, 450));
              if (state !== current || state.request) return;
              why = check(state, false, false);
            }
          } catch (e) {
            why = safeReason(e);
          }
          const row = publish(state, minutes, why);
          if (cmd === "list") notify(report(listSessions(getAgentDir())));
          else
            notify(
              `休眠状态 · 闲置 ${s.minutes} 分钟 · ${s.enabled ? "开启" : "常驻"} · ${s.background ? "仅后台" : "不限焦点"} · 压力联动${s.pressure ? "开" : "关"} · 已闲置 ${Math.floor((Date.now() - state.last) / 60000)} 分钟 · ${describe(row)}`,
            );
        } else if (cmd === "settings") {
          const choice = await ctx.ui.select("全局休眠设置（会话设置优先）", [
            "开启自动休眠",
            "关闭自动休眠",
            "修改分钟数",
            "仅失焦后休眠",
            "允许前台闲置休眠",
            ...(process.platform === "darwin"
              ? ["开启 macOS 内存压力联动", "关闭内存压力联动"]
              : []),
          ]);
          if (!choice || current !== state) return;
          const updates = {
            开启自动休眠: { enabled: true },
            关闭自动休眠: { enabled: false },
            仅失焦后休眠: { background: true },
            允许前台闲置休眠: { background: false },
            "开启 macOS 内存压力联动": { pressure: true },
            关闭内存压力联动: { pressure: false },
          };
          let patch = updates[choice];
          if (choice === "修改分钟数") {
            const value = await ctx.ui.input("全局闲置时间（1–1440 分钟）");
            if (!value || current !== state) return;
            patch = { minutes: Number(value) };
          }
          state.prefs.update(patch, true);
          notify("已更新全局休眠设置");
        } else if (cmd === "reset") {
          state.prefs.reset();
          notify("当前会话已恢复全局设置");
        } else if (cmd === "release") {
          if (
            await ctx.ui.confirm("解除后台任务保护", "确认本会话的后台命令、监控和子任务都已结束？")
          ) {
            state.holds.delete("external");
            notify(state.holds.size ? "其他扩展仍在阻止休眠" : "后台任务保护已解除");
          }
        } else if (cmd === "off" || cmd === "on" || /^\d{1,4}$/.test(cmd)) {
          state.prefs.update(
            /^\d/.test(cmd) ? { enabled: true, minutes: Number(cmd) } : { enabled: cmd === "on" },
          );
          notify(
            cmd === "off" ? "当前会话已常驻" : `自动休眠 · 闲置 ${state.prefs.load().minutes} 分钟`,
          );
        } else notify(usage);
      } catch (error) {
        ctx.ui.notify("暂不休眠 · " + error.message, "warning");
      }
    },
  });
}

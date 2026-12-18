/* Shoebox Phase 0 test dashboard. Plain JavaScript, no framework: this app is thrown away after Phase 0. */
"use strict";

const core = window.capacitorExports;
const SendIntent = core.registerPlugin("SendIntent");
const Phase0 = core.registerPlugin("Phase0");
const R = window.RedditParse;
const $app = document.getElementById("app");
const BUCKETS = {
  5: "exempt",
  10: "active",
  20: "working set",
  30: "frequent",
  40: "rare",
  45: "restricted",
  50: "never",
};
let state = null;
const analyses = {};

// ---------- Share screen ("Shoebox web") ----------

async function boot() {
  try {
    const shared = await SendIntent.checkSendIntentReceived();
    if (shared && (shared.url || shared.title)) {
      let text = shared.url || "";
      try {
        text = decodeURIComponent(text);
      } catch (e) {
        /* keep as sent */
      }
      await Phase0.saveShare({ text, subject: shared.title || "" });
      return; // the native side closes this screen
    }
  } catch (e) {
    // Not opened from the share sheet: show the dashboard.
  }
  await refresh();
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refresh();
  });
  setInterval(() => {
    if (state && state.saves.some((s) => ["queued", "running"].includes(s.capture.state)))
      refresh();
  }, 4000);
}

// ---------- Helpers ----------

const esc = (s) =>
  String(s == null ? "" : s).replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );
const fmtTime = (ms) =>
  ms
    ? new Date(ms).toLocaleString("en-GB", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "–";
const fmtDur = (ms) => {
  if (ms == null || isNaN(ms)) return "–";
  if (ms < 1000) return Math.round(ms) + " ms";
  if (ms < 60000) return (ms / 1000).toFixed(1) + " s";
  if (ms < 3600000) return Math.round(ms / 60000) + " min";
  if (ms < 86400000) return (ms / 3600000).toFixed(1) + " h";
  return (ms / 86400000).toFixed(1) + " days";
};
const median = (xs) => {
  const a = xs.filter((x) => x != null).sort((x, y) => x - y);
  return a.length ? a[Math.floor((a.length - 1) / 2)] : null;
};

/** How long from tapping the app in the share sheet to the share screen closing. */
function shareTiming(save) {
  const t = save.timing || {};
  const out = { cold: t.cold, screenOpen: t.finishUptime - t.activityCreateUptime };
  if (t.cold && t.startRequestedUptime) out.coldTotal = t.finishUptime - t.startRequestedUptime;
  // Android 15+ records each launch with its own timestamp in nanoseconds. Its clock is checked
  // against both of the phone's clocks (time since boot, with and without deep sleep).
  let best = null;
  for (const info of state.startInfo || []) {
    const launch = Number((info.timestamps || {})["0"]);
    if (!launch) continue;
    for (const end of [t.finishElapsedNanos, t.finishUptime * 1e6]) {
      const diff = (end - launch) / 1e6;
      if (diff > 0 && diff < 60000 && (best == null || diff < best)) best = diff;
    }
  }
  if (best != null) out.androidLaunch = best;
  out.best =
    out.androidLaunch != null
      ? out.androidLaunch
      : out.coldTotal != null
        ? out.coldTotal
        : out.screenOpen;
  return out;
}

async function analyse(save) {
  const cap = save.capture || {};
  const sum = cap.summary || {};
  const key = "a4:" + save.id + ":" + cap.finishedAt;
  if (analyses[key]) return analyses[key];
  const cached = localStorage.getItem(key);
  if (cached) return (analyses[key] = JSON.parse(cached));
  if (cap.state !== "done" || sum.kind !== "reddit" || !sum.expandRoute) return null;
  const route = sum.expandRoute;
  const { files } = await Phase0.listFiles({ saveId: save.id });
  const names = files
    .map((f) => f.name)
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const read = async (n) => (await Phase0.readFile({ saveId: save.id, name: n })).text;
  const pick = (prefix) => names.filter((n) => n.startsWith(route + "-" + prefix));
  // The hidden-browser copy (route "new") already holds everything the page loaded.
  const mainName =
    names.includes("new-webview.html") && route === "new"
      ? "new-webview.html"
      : names.find((n) => n.startsWith(route + "-0."));
  const input = {
    main: await read(mainName),
    more: await Promise.all(pick("more-").map(read)),
    cont: await Promise.all(pick("cont-").map(read)),
  };
  const parseHTML = (html) => new DOMParser().parseFromString(html, "text/html");
  let result;
  try {
    const parsed =
      route === "json"
        ? R.parseJsonRoute(input)
        : route === "old"
          ? R.parseOldRoute(input, parseHTML)
          : R.parseNewRoute(input, parseHTML);
    result = R.summarize(parsed);
    result.red1 = R.red1Check(result);
  } catch (e) {
    result = { error: "Could not read the saved page: " + e.message };
  }
  localStorage.setItem(key, JSON.stringify(result));
  return (analyses[key] = result);
}

// ---------- Rendering ----------

async function refresh() {
  state = await Phase0.getState();
  for (const s of state.saves) s.analysis = await analyse(s);
  render();
}

function render() {
  const d = state.device;
  const p = state.phone;
  $app.innerHTML = `
    <h1>Shoebox test (Phase 0)</h1>
    <div class="muted">${esc(d.manufacturer)} ${esc(d.model)} · Android ${esc(d.release)} (API ${d.sdk}) · test app ${esc(d.appVersion)}</div>

    <h2>1. Phone settings</h2>
    <table>
      ${setting("Notifications", d.notificationsAllowed, "requestNotifications")}
      ${setting("Alarms and reminders (exact times)", p.exactAlarmsAllowed, "exactAlarm")}
      ${setting("Battery: unrestricted", p.batteryUnrestricted, "battery")}
      <tr><td>App standby group</td><td>${esc(BUCKETS[p.standbyBucket] || p.standbyBucket)}</td><td></td></tr>
    </table>

    <h2>2. Saves</h2>
    <div class="row"><input id="manual" placeholder="Or paste a link to test here"><button id="manualSave">Save</button></div>
    ${speedSummary()}
    ${redditSummary()}
    ${state.saves.slice().reverse().map(saveCard).join("") || '<p class="muted">Nothing saved yet. Share a Reddit post to "Shoebox fast" or "Shoebox web".</p>'}

    <h2>3. Background work</h2>
    ${backgroundSummary()}

    <h2>4. Reminders</h2>
    <div>
      <button data-rem="2">In 2 minutes</button><button data-rem="60">In 1 hour</button>
      <button data-rem="tomorrow">Tomorrow 09:00</button><button data-rem="3days">In 3 days, 09:00</button>
    </div>
    ${remindersTable()}

    <h2>5. Send the results</h2>
    <button class="primary" id="copy">Copy report</button><button id="share">Share report</button>
    <p class="muted">Paste the report into the Claude thread. It has the links you shared and the measurements, never your notes.</p>
  `;
  bind();
}

function setting(label, ok, which) {
  return `<tr><td>${label}</td><td class="${ok ? "ok" : "bad"}">${ok ? "Allowed" : "Not allowed"}</td>
    <td>${ok ? "" : `<button data-fix="${which}">Fix</button>`}</td></tr>`;
}

function speedSummary() {
  const rows = ["fast", "web"]
    .map((route) => {
      const saves = state.saves.filter(
        (s) => s.route === route && s.timing && s.timing.finishUptime,
      );
      if (!saves.length) return "";
      const t = saves.map(shareTiming);
      const cold = t.filter((x) => x.cold).map((x) => x.best);
      const warm = t.filter((x) => !x.cold).map((x) => x.best);
      const label = route === "fast" ? "Shoebox fast (native)" : "Shoebox web (Capacitor)";
      const verdict = (v) =>
        v == null ? "–" : `<span class="${v < 1000 ? "ok" : "bad"}">${fmtDur(v)}</span>`;
      return `<tr><td>${label}</td><td>${verdict(median(cold))} (${cold.length})</td><td>${verdict(median(warm))} (${warm.length})</td></tr>`;
    })
    .join("");
  if (!rows) return "";
  return `<div class="card"><b>Share speed (SAVE-1, goal under 1 s)</b>
    <table><tr><th>Share target</th><th>First open (cold), median (count)</th><th>Already running, median (count)</th></tr>${rows}</table></div>`;
}

function redditSummary() {
  const done = state.saves.filter((s) => s.analysis && !s.analysis.error);
  if (!done.length) return "";
  const red1 = done.filter((s) => s.analysis.red1 && s.analysis.red1.pass).length;
  const links = done.reduce((n, s) => n + s.analysis.linksMentioned.length, 0);
  return `<div class="card"><b>Reddit capture</b><br>
    RED-1: ${red1} of ${done.length} posts have title, subreddit, body and images.<br>
    RED-2: biggest thread ${Math.max(...done.map((s) => s.analysis.commentsCaptured))} comments captured.<br>
    RED-3: ${links} links found in posts and comments.</div>`;
}

function saveCard(s) {
  const cap = s.capture || {};
  const sum = cap.summary || {};
  const t = shareTiming(s);
  const a = s.analysis;
  const routes = sum.routes
    ? Object.entries(sum.routes)
        .map(
          ([k, r]) =>
            `${k}: <span class="${r.ok ? "ok" : "bad"}">${r.ok ? "worked" : r.status || "failed"}</span>`,
        )
        .join(" · ")
    : "";
  let body = "";
  if (a && !a.error) {
    const p = a.post || {};
    body = `<div><b>${esc(p.title)}</b></div>
      <div class="muted">r/${esc(p.subreddit)} · ${esc(p.type)} post · u/${esc(p.author)} · ${p.images || 0} images on Reddit, ${(sum.images || {}).downloaded || 0} downloaded</div>
      <div>Comments: <b>${a.commentsCaptured}</b> captured of ${a.commentsOnReddit} on Reddit · ${a.maxDepth} levels deep ·
        ${a.orphans ? `<span class="bad">${a.orphans} with a missing parent</span>` : '<span class="ok">nesting complete</span>'} ·
        ${sum.extraRequests || 0} "load more" requests</div>
      <div>RED-1: <span class="${a.red1.pass ? "ok" : "bad"}">${esc(a.red1.why)}</span></div>
      <details><summary>Links mentioned (${a.linksMentioned.length})</summary>
        ${a.linksMentioned.map((l) => `<div class="url">${esc(l.url)} <span class="muted">${l.from === "post" ? "in post" : "in comment"}</span></div>`).join("")}</details>`;
  } else if (a && a.error) {
    body = `<div class="bad">${esc(a.error)}</div>`;
  } else if (sum.kind === "web_page") {
    body = `<div>Not a Reddit link. Page download: <span class="${sum.ok ? "ok" : "bad"}">${sum.ok ? "worked" : "failed"}</span></div>`;
  }
  return `<div class="card">
    <div class="url">${esc(s.url || s.sharedText)}</div>
    <div class="muted">${fmtTime(s.savedAt)} · via ${esc(s.route)} · share screen closed after <b>${fmtDur(t.best)}</b>${t.cold ? " (cold start)" : ""}
      · background job: ${esc(cap.state)}${cap.startedAfterSaveMs != null ? ", started after " + fmtDur(cap.startedAfterSaveMs) : ""}${cap.attempt > 1 ? ", attempt " + cap.attempt : ""}</div>
    ${routes ? `<div class="muted">Ways to read Reddit: ${routes}</div>` : ""}
    ${body}
    <button data-recap="${esc(s.id)}">Capture again</button>${sum.kind === "reddit" ? `<button data-export="${esc(s.id)}">Send raw files</button>` : ""}
  </div>`;
}

function backgroundSummary() {
  const hb = state.heartbeat || [];
  const now = state.device.now;
  const day = hb.filter((h) => h.at > now - 86400000);
  let gap = 0;
  for (let i = 1; i < hb.length; i++) gap = Math.max(gap, hb[i].at - hb[i - 1].at);
  const opened = (state.events || []).filter((e) => e.kind === "app_opened").map((e) => e.at);
  const idleSaves = state.saves.filter((s) => {
    const before = opened.filter((t) => t < s.savedAt);
    return before.length && s.savedAt - Math.max(...before) > 3 * 86400000;
  });
  return `<table>
    <tr><td>Background check-ins in the last 24 hours (Android allows up to 96)</td><td><b>${day.length}</b></td></tr>
    <tr><td>Longest gap between check-ins</td><td>${fmtDur(gap)}</td></tr>
    <tr><td>Last check-in</td><td>${fmtTime(hb.length ? hb[hb.length - 1].at : null)}</td></tr>
    <tr><td>Saves made after 3+ days without opening this app</td><td>${
      idleSaves.length
        ? idleSaves
            .map(
              (s) =>
                `${fmtTime(s.savedAt)}: <span class="${s.capture.state === "done" ? "ok" : "bad"}">${esc(s.capture.state)}</span>`,
            )
            .join("<br>")
        : "none yet"
    }</td></tr>
  </table>`;
}

function remindersTable() {
  const rs = (state.reminders || []).slice().reverse();
  if (!rs.length) return '<p class="muted">No test reminders yet.</p>';
  return `<table><tr><th>Due</th><th>Arrived</th><th>Late by</th><th>Kind</th><th>Snoozed</th></tr>${rs
    .map(
      (r) => `<tr>
    <td>${fmtTime(r.dueAt)}</td><td>${r.firedAt ? fmtTime(r.firedAt) : esc(r.state)}</td>
    <td>${r.lateBySeconds != null ? `<span class="${r.lateBySeconds <= 60 ? "ok" : "bad"}">${fmtDur(r.lateBySeconds * 1000)}</span>` : "–"}</td>
    <td>${esc(r.mode)}</td><td>${r.snoozes || 0}</td></tr>`,
    )
    .join("")}</table>`;
}

// ---------- Actions ----------

function bind() {
  $app.querySelectorAll("[data-fix]").forEach(
    (b) =>
      (b.onclick = async () => {
        if (b.dataset.fix === "requestNotifications") await Phase0.requestNotifications();
        else await Phase0.openSettings({ which: b.dataset.fix });
      }),
  );
  $app.querySelectorAll("[data-recap]").forEach(
    (b) =>
      (b.onclick = async () => {
        await Phase0.recapture({ saveId: b.dataset.recap });
        refresh();
      }),
  );
  $app
    .querySelectorAll("[data-export]")
    .forEach((b) => (b.onclick = () => Phase0.exportCapture({ saveId: b.dataset.export })));
  $app.querySelectorAll("[data-rem]").forEach(
    (b) =>
      (b.onclick = async () => {
        const v = b.dataset.rem;
        const at = new Date();
        let label;
        if (v === "tomorrow" || v === "3days") {
          at.setDate(at.getDate() + (v === "tomorrow" ? 1 : 3));
          at.setHours(9, 0, 0, 0);
          label = v === "tomorrow" ? "Tomorrow 09:00 test" : "3-day test";
        } else {
          at.setMinutes(at.getMinutes() + Number(v));
          label = "In " + v + " min test";
        }
        await Phase0.scheduleReminder({ at: at.getTime(), label });
        refresh();
      }),
  );
  document.getElementById("manualSave").onclick = async () => {
    const v = document.getElementById("manual").value.trim();
    if (!v) return;
    await Phase0.saveShare({ text: v, subject: "" });
    refresh();
  };
  document.getElementById("copy").onclick = async (e) => {
    await Phase0.copyText({ text: report() });
    e.target.textContent = "Copied";
  };
  document.getElementById("share").onclick = () => Phase0.shareText({ text: report() });
}

/** Plain-text report for Claude. Measurements and links only. */
function report() {
  const d = state.device;
  const L = [
    `Shoebox Phase 0 report, ${new Date().toISOString()}`,
    `${d.manufacturer} ${d.model}, Android ${d.release} (API ${d.sdk}), test app ${d.appVersion}`,
    `Settings: ${JSON.stringify(state.phone)}, notifications ${d.notificationsAllowed}`,
    "",
    "SAVES",
  ];
  for (const s of state.saves) {
    const t = shareTiming(s);
    const cap = s.capture || {};
    const sum = cap.summary || {};
    L.push(
      `- ${s.url || "(no link)"} | ${s.route} | ${t.cold ? "cold" : "warm"} | closed after ${Math.round(t.best)} ms ` +
        `(screen ${Math.round(t.screenOpen)} ms, cold total ${t.coldTotal != null ? Math.round(t.coldTotal) : "-"}, android ${t.androidLaunch != null ? Math.round(t.androidLaunch) : "-"})`,
    );
    L.push(
      `  job: ${cap.state}, attempt ${cap.attempt || 0}, started after ${fmtDur(cap.startedAfterSaveMs)}, foreground ${cap.foregroundNotification}${cap.foregroundError ? " (" + cap.foregroundError + ")" : ""}`,
    );
    if (sum.routes)
      L.push(
        "  routes: " +
          Object.entries(sum.routes)
            .map(
              ([k, r]) =>
                `${k}=${r.ok ? "ok" : r.status || r.error} (${r.commentsOnFirstPage || 0} comments${r.pageSays ? ', page says "' + r.pageSays + '"' : ""})`,
            )
            .join(", ") +
          `; expanded with ${sum.expandRoute} in ${sum.extraRequests} requests; images ${JSON.stringify(sum.images)}`,
      );
    if (sum.webview)
      L.push(
        `  hidden browser: ${sum.webview.comments} comments in ${Math.round((sum.webview.ms || 0) / 1000)} s, stopped: ${sum.webview.stoppedBecause}, loaders left ${sum.webview.pendingLoaders}, last round ${JSON.stringify(sum.webview.lastRound || {})}${sum.webview.error ? ", error " + sum.webview.error : ""}; rounds ` +
          (sum.webview.rounds || []).map((r) => r.comments).join(","),
      );
    if (sum.error) L.push("  error: " + sum.error);
    (sum.errors || []).forEach((e) =>
      L.push(`  error in ${e.step}: ${(e.stack || e.error).split("\n").slice(0, 4).join(" | ")}`),
    );
    const a = s.analysis;
    if (a && !a.error) {
      L.push(
        `  post: "${a.post.title}" r/${a.post.subreddit} ${a.post.type}, body ${a.post.body ? "yes" : "no"}, ${a.post.images} images; RED-1 ${a.red1.why}`,
      );
      L.push(
        `  comments: ${a.commentsCaptured} of ${a.commentsOnReddit} (${a.commentsWithoutText} without text), ${a.maxDepth} levels, ${a.orphans} orphans; links mentioned ${a.linksMentioned.length}`,
      );
    } else if (a && a.error) L.push("  " + a.error);
    const reqs = cap.requests || [];
    L.push(
      `  requests: ${reqs.length}, ` +
        reqs
          .slice(0, 6)
          .map(
            (r) =>
              `${r.step}=${r.status || "x"}${r.bytes ? "/" + Math.round(r.bytes / 1024) + "kB" : ""}`,
          )
          .join(" "),
    );
    reqs
      .filter((r) => r.status !== 200)
      .slice(0, 5)
      .forEach((r) =>
        L.push(
          `  failed request: ${r.step} ${r.status || ""} ${r.error || ""} ${(r.stack || "").split("\n").slice(0, 3).join(" | ")} ${r.url}`,
        ),
      );
  }
  L.push("", "BACKGROUND CHECK-INS (time, standby group, battery unrestricted, idle)");
  const hb = state.heartbeat || [];
  L.push(
    `  ${hb.length} total. Last 30: ` +
      hb
        .slice(-30)
        .map(
          (h) =>
            `${new Date(h.at).toISOString().slice(5, 16)} ${h.phone ? BUCKETS[h.phone.standbyBucket] : ""}`,
        )
        .join("; "),
  );
  L.push("", "REMINDERS");
  (state.reminders || []).forEach((r) =>
    L.push(
      `- ${r.label}: due ${new Date(r.dueAt).toISOString()}, ${r.state}, late by ${r.lateBySeconds != null ? r.lateBySeconds + " s" : "-"}, ${r.mode}, idle ${r.deviceWasIdle}, snoozes ${r.snoozes}`,
    ),
  );
  L.push("", "APP STARTS (Android records)", JSON.stringify((state.startInfo || []).slice(0, 10)));
  return L.join("\n");
}

boot();

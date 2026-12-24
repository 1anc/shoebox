// Is an older installed app offered the newer build? (spec 1c "App updates", Issue #149)
//
// Installs the test app on the running emulator and plays GitHub itself: a small server on
// this machine answers where the app looks for its newest build. Nothing here can reach the
// real releases: the app under test is the "updateCheck" build (build.gradle), which only
// knows this server's address.
//
//   node update-offered.mjs <the updateCheck APK> <folder for pictures>
import { execFile } from "node:child_process";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

const [apk, pictures] = process.argv.slice(2);
if (!apk || !pictures) throw new Error("Usage: update-offered.mjs <apk> <folder for pictures>");
mkdirSync(pictures, { recursive: true });

const PACKAGE = "app.shoebox.preview";
const PORT = 8099; // Also in build.gradle (updateCheck).
const LATEST = "/downloads/android-preview-latest/latest.txt";
const LATEST_FILE = "/files/latest.txt"; // GitHub sends the app on to another address.
const API = "/api/android-preview-latest";
const TITLE = 'text="Update available"';

// ---- The phone ----

const run = promisify(execFile);
const adbPath = path.join(process.env.ANDROID_HOME ?? "", "platform-tools", "adb");
async function adb(args, options = {}) {
  const { stdout } = await run(adbPath, args, {
    timeout: 120_000,
    maxBuffer: 64 * 1024 * 1024,
    ...options,
  });
  return stdout;
}
const shell = (command) => adb(["shell", command]);

const openApp = () => shell(`am start -W -n ${PACKAGE}/app.shoebox.MainActivity`);
async function leaveApp() {
  await shell("input keyevent KEYCODE_HOME");
  await sleep(2000);
}

/** What is on the phone's screen, as Android's own list of texts and buttons. */
async function screen() {
  for (let attempt = 0; attempt < 10; attempt++) {
    // The dump fails while something on screen is still moving.
    const xml = await shell(
      "rm -f /sdcard/screen.xml; uiautomator dump /sdcard/screen.xml > /dev/null 2>&1; cat /sdcard/screen.xml 2> /dev/null || true",
    );
    if (xml.includes("</hierarchy>")) return xml;
    await sleep(1000);
  }
  throw new Error("Couldn't read the phone's screen");
}

async function picture(name) {
  const png = await adb(["exec-out", "screencap", "-p"], { encoding: "buffer" });
  writeFileSync(path.join(pictures, `${name}.png`), png);
}

/** Moves the phone's clock on, so the test doesn't sit out the app's real waiting times. */
async function minutesLater(minutes) {
  const target = Number(await shell("date +%s")) + minutes * 60;
  await shell(`date @${target}`);
  const now = Number(await shell("date +%s"));
  if (Math.abs(now - target) > 20) throw new Error("The phone's clock didn't move");
}

// ---- The stand-in for GitHub ----

const refused = { status: 403, body: '{"message":"API rate limit exceeded"}' };
const missing = { status: 404, body: "Not Found" };
const noAnswer = "no answer";
let github = { latest: missing, api: missing };
let asked = [];

const server = createServer((req, res) => {
  asked.push(req.url);
  const answers = { [LATEST]: github.latest, [LATEST_FILE]: github.latest, [API]: github.api };
  const answer = answers[req.url] ?? missing;
  if (answer === noAnswer) {
    req.socket.destroy();
    return;
  }
  if (req.url === LATEST && answer.status === 200) {
    res.writeHead(302, { Location: `http://10.0.2.2:${PORT}${LATEST_FILE}`, Connection: "close" });
    res.end();
    return;
  }
  res.writeHead(answer.status, { "Content-Type": "text/plain", Connection: "close" });
  res.end(answer.body);
});
await new Promise((resolve, reject) => {
  server.once("error", reject).listen(PORT, "127.0.0.1", resolve);
});

const askedForUpdate = () => asked.some((url) => url === LATEST || url === API);

const notes = (build) => `Built from main, build ${build}, talking to a stand-in.`;
const apkName = (build) => `shoebox-test-${build}.apk`;
/** latest.txt, in the shape android.yml writes it. */
const latestFile = (build, name = apkName(build)) => ({
  status: 200,
  body: `${notes(build)}\n${name}\n`,
});
const apiRelease = (build) => ({
  status: 200,
  body: JSON.stringify({
    body: notes(build),
    assets: [
      {
        name: apkName(build),
        browser_download_url: `http://10.0.2.2:${PORT}/${apkName(build)}`,
      },
    ],
  }),
});

// ---- What must be true ----

async function waitFor(what, seconds, check) {
  const end = Date.now() + seconds * 1000;
  while (!(await check())) {
    if (Date.now() > end) throw new Error(what);
    await sleep(500);
  }
}

async function isOffered(build) {
  await waitFor(`The app never showed "Update available" for build ${build}`, 45, async () => {
    const xml = await screen();
    return xml.includes(TITLE) && xml.includes(`0.2.${build} `);
  });
}

/** The app has looked, and is on screen without an offer. */
async function looksButOffersNothing() {
  await waitFor("The app never looked for an update", 45, askedForUpdate);
  await sleep(5000);
  const xml = await screen();
  if (!xml.includes(`package="${PACKAGE}"`)) throw new Error("The app isn't on screen");
  if (xml.includes(TITLE)) throw new Error("The app offered an update it shouldn't have");
}

/** The first check hears nothing; a few minutes later the app looks again and offers the build. */
async function retriesSoon(failure) {
  github = { latest: failure, api: failure };
  await openApp();
  await looksButOffersNothing();
  await leaveApp();

  github = { latest: latestFile(newer), api: refused };
  asked = [];
  await minutesLater(3);
  await openApp();
  await sleep(5000);
  if (askedForUpdate()) throw new Error("The app looked again after only 3 minutes");
  await leaveApp();

  await minutesLater(3);
  await openApp();
  await isOffered(newer);
}

await adb(["install", "-r", apk]);
const versionCode = Number(
  /versionCode=(\d+)/.exec(await shell(`dumpsys package ${PACKAGE}`))?.[1] ?? NaN,
);
const installed = versionCode - 1000; // build.gradle: versionCode = 1000 + build
if (!(installed >= 0)) throw new Error("Couldn't read the installed app's build number");
const newer = installed + 1;

const cases = {
  "offers the newer build, even when GitHub's API refuses (Issue #140)": async () => {
    github = { latest: latestFile(newer), api: refused };
    await openApp();
    await isOffered(newer);
  },
  "refused at first: looks again after 5 minutes and offers it": () => retriesSoon(refused),
  "no answer at first: looks again after 5 minutes and offers it": () => retriesSoon(noAnswer),
  "asks GitHub's API when latest.txt is missing": async () => {
    github = { latest: missing, api: apiRelease(newer) };
    await openApp();
    await isOffered(newer);
  },
  "ignores a latest.txt that names something odd": async () => {
    github = { latest: latestFile(newer, `../${apkName(newer)}`), api: refused };
    await openApp();
    await looksButOffersNothing();
  },
  "already the newest: no offer, then offers the next build an hour later": async () => {
    github = { latest: latestFile(installed), api: refused };
    await openApp();
    await looksButOffersNothing();
    await leaveApp();

    // The owner's case in Issue #140: the app was in use before the newer build came out.
    github = { latest: latestFile(newer), api: refused };
    await minutesLater(61);
    await openApp();
    await isOffered(newer);
  },
  // Today only the app's main screen looks for updates, not the share sheet (Issue #143).
  "used only for sharing: offers it the first time the app is opened": async () => {
    github = { latest: latestFile(newer), api: refused };
    for (let share = 0; share < 2; share++) {
      await shell(
        `am start -W -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT https://example.com/${share} -n ${PACKAGE}/app.shoebox.ShareActivity`,
      );
      await sleep(4000);
      if (!(await screen()).includes(`package="${PACKAGE}"`)) {
        throw new Error("The save sheet didn't open");
      }
      await shell("input keyevent KEYCODE_BACK");
      await leaveApp();
    }
    await openApp();
    await isOffered(newer);
  },
};

// Root, to set the clock. Android mustn't set it back, or cover the app with its own messages.
await adb(["root"]);
await waitFor("The phone didn't allow setting its clock", 60, async () => {
  // The connection drops for a moment while this takes effect.
  const id = await shell("id -u").catch(() => "");
  return id.trim() === "0";
});
await shell("settings put global auto_time 0");
await shell("settings put global hide_error_dialogs 1");
await waitFor("The phone can't reach the stand-in for GitHub", 90, async () => {
  await shell(
    `printf 'GET /ready HTTP/1.0\\r\\n\\r\\n' | timeout 5 nc 10.0.2.2 ${PORT} > /dev/null 2>&1 || true`,
  );
  return asked.includes("/ready");
});

console.log(`Installed: build ${installed}. Newest on the stand-in for GitHub: build ${newer}.`);
const results = [];
let number = 0;
for (const [name, check] of Object.entries(cases)) {
  number++;
  // Each case starts from a freshly installed app: no earlier check, no "Later".
  await shell(`pm clear ${PACKAGE}`);
  await shell(`pm grant ${PACKAGE} android.permission.POST_NOTIFICATIONS`);
  await adb(["logcat", "-c"]);
  asked = [];
  let problem = "";
  try {
    await check();
    const crash = await adb(["logcat", "-d", "-b", "crash"]);
    if (crash.includes(PACKAGE)) throw new Error(`The app crashed:\n${crash}`);
  } catch (e) {
    problem = e.message;
  }
  results.push({ name, problem });
  console.log(`${problem ? "FAILED" : "ok"}  ${name}`);
  if (problem) {
    console.log(`::error::${name}: ${problem.split("\n")[0]}`);
    console.log(problem);
    console.log(`Asked for: ${asked.join(", ") || "nothing"}`);
    console.log(await adb(["logcat", "-d", "-s", "ShoeboxUpdates", "AndroidRuntime"]));
  }
  await picture(`${number}-${problem ? "failed" : "ok"}`).catch(() => {});
}
server.close();

if (process.env.GITHUB_STEP_SUMMARY) {
  const lines = results.map((r) => `- ${r.problem ? "❌" : "✅"} ${r.name}`);
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `### Is an older app offered the newer build?\n\n${lines.join("\n")}\n`,
  );
}
process.exit(results.some((r) => r.problem) ? 1 : 0);

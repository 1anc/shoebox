// A made-up library for the public search golden set (spec SRCH-2). It has
// the shape of a real one (about 8,600 bookmarks; mostly Reddit, then Hacker
// News, a little YouTube; nested categories; tags; favourites) but every
// bookmark is invented. The owner's real searches and library are never in
// this repository; they run privately (README.md).
//
// `targets` are hand-written: the bookmarks the searches in searches.json
// expect, plus close competitors. The rest is generated from word lists with
// a fixed seed, so every run builds the same library.

const REDDIT = "https://www.reddit.com/r";
const HN = "https://news.ycombinator.com/item?id=";

/** id, title, excerpt, url, folder, tags, created, favorite */
export const targets = [
  [
    "t01",
    "How to keep a sourdough starter alive while on holiday",
    "",
    `${REDDIT}/Sourdough/comments/a01/_/`,
    "Cooking / Bread",
    "",
    "2025-03-02",
    true,
  ],
  [
    "t02",
    "My sourdough starter smells like nail polish, is it dead?",
    "",
    `${REDDIT}/Sourdough/comments/a02/_/`,
    "Cooking / Bread",
    "",
    "2025-04-11",
    false,
  ],
  [
    "t03",
    "Cleaning grout with baking soda and an old toothbrush - before and after",
    "Before and after photos of a bathroom floor.",
    "https://cleanhouse.example/grout-baking-soda",
    "Home / Cleaning",
    "",
    "2024-06-19",
    true,
  ],
  [
    "t04",
    "Baking soda on bathroom grout actually worked",
    "",
    `${REDDIT}/CleaningTips/comments/a04/_/`,
    "Home / Cleaning",
    "",
    "2024-09-02",
    false,
  ],
  [
    "t05",
    "Why I switched to hot wax for my bike chain",
    "",
    "https://cyclingnotes.example/hot-wax-chain",
    "Bikes",
    "",
    "2023-11-05",
    false,
  ],
  [
    "t06",
    "Kündigungsfrist explained for renters in Germany",
    "",
    "https://expatguide.example/kuendigungsfrist",
    "Money / Renting",
    "",
    "2024-01-20",
    false,
  ],
  [
    "t07",
    "paperless-ngx/paperless-ngx: A community-supported document management system",
    "",
    "https://github.com/paperless-ngx/paperless-ngx",
    "Apps",
    "opensource",
    "2024-02-14",
    true,
  ],
  [
    "t08",
    "Paperless-ngx 2.0 released | Hacker News",
    "",
    `${HN}900008`,
    "Apps",
    "",
    "2024-02-20",
    false,
  ],
  [
    "t09",
    "Show HN: A simpler paperless office for families | Hacker News",
    "",
    `${HN}900009`,
    "Apps",
    "",
    "2024-05-02",
    false,
  ],
  [
    "t10",
    "Best hiking boots for wide feet?",
    "",
    `${REDDIT}/hiking/comments/a10/_/`,
    "Shopping / Shoes",
    "",
    "2025-01-08",
    true,
  ],
  [
    "t11",
    "Riding tram 28 in Lisbon without the queue",
    "",
    `${REDDIT}/lisbon/comments/a11/_/`,
    "Travel / Portugal",
    "",
    "2024-08-30",
    false,
  ],
  [
    "t12",
    "immich-app/immich: High performance self-hosted photo and video management",
    "",
    "https://github.com/immich-app/immich",
    "Apps / Self-hosted",
    "",
    "2024-03-03",
    true,
  ],
  [
    "t13",
    "Immich: self-hosted photos, one year later | Hacker News",
    "",
    `${HN}900013`,
    "Apps / Self-hosted",
    "",
    "2025-03-03",
    false,
  ],
  [
    "t14",
    "The joy of Feierabend: why Germans stop work on time | Hacker News",
    "",
    `${HN}900014`,
    "Work",
    "",
    "2024-10-10",
    false,
  ],
  [
    "t15",
    "Ask HN: Obsidian or Logseq? | Hacker News",
    "",
    `${HN}900015`,
    "Apps / Notes",
    "",
    "2024-07-07",
    false,
  ],
  [
    "t16",
    "Obsidian sync is finally worth it",
    "",
    `${REDDIT}/ObsidianMD/comments/a16/_/`,
    "Apps / Notes",
    "",
    "2024-07-09",
    false,
  ],
  [
    "t17",
    "30 Day Squat Challenge: my results",
    "",
    `${REDDIT}/bodyweightfitness/comments/a17/_/`,
    "Fitness",
    "",
    "2023-12-01",
    false,
  ],
  [
    "t18",
    "Kanji Study: Learn Japanese Kanji Smarter",
    "",
    "https://kanjistudy.example/",
    "Languages / Japanese",
    "",
    "2025-02-02",
    true,
  ],
  [
    "t19",
    "A beginner's guide to learning Japanese kanji | Medium",
    "",
    "https://medium.example/kanji-guide",
    "Languages / Japanese",
    "",
    "2025-02-01",
    false,
  ],
  [
    "t20",
    "Learning Japanese kanji with flashcards - a better way",
    "",
    "https://flashcards.example/japanese-kanji",
    "Languages / Japanese",
    "",
    "2025-02-03",
    false,
  ],
  [
    "t21",
    "Espresso grinders under 200 euros, compared",
    "",
    "https://coffeegeek.example/grinders-under-200",
    "Shopping / Kitchen",
    "",
    "2024-04-04",
    false,
  ],
  [
    "t22",
    "TIL rclone crypt can encrypt your cloud backups without changing anything else",
    "",
    `${REDDIT}/selfhosted/comments/a22/_/`,
    "Apps / Self-hosted",
    "",
    "2024-11-11",
    false,
  ],
  [
    "t23",
    "Excalidraw | Hand-drawn look and feel whiteboard",
    "",
    "https://excalidraw.com/",
    "Apps",
    "",
    "2023-09-09",
    true,
  ],
  [
    "t24",
    "How to use Excalidraw for system design interviews",
    "",
    "https://www.youtube.com/watch?v=t24",
    "Code",
    "",
    "2024-09-09",
    false,
  ],
  [
    "t25",
    "Show HN: Excalidraw plus collaboration | Hacker News",
    "",
    `${HN}900025`,
    "Apps",
    "",
    "2023-10-01",
    false,
  ],
  [
    "t26",
    "Excalidraw libraries for UX wireframes",
    "",
    "https://libraries.excalidraw.com/",
    "Apps",
    "",
    "2023-10-05",
    false,
  ],
  [
    "t27",
    "Pottery class for complete beginners - Studio Lehm",
    "",
    "https://studiolehm.example/beginners",
    "Hobbies",
    "",
    "2025-05-05",
    false,
  ],
  [
    "t28",
    "Did a pottery class last week, here are my wonky bowls",
    "",
    `${REDDIT}/Pottery/comments/a28/_/`,
    "Hobbies",
    "",
    "2025-05-12",
    false,
  ],
  [
    "t29",
    "Why Does Norway Have So Many Tunnels? | Hacker News",
    "",
    `${HN}900029`,
    "Interesting reads",
    "",
    "2024-06-06",
    false,
  ],
  [
    "t30",
    "Norway is extremely underrated for a road trip",
    "",
    `${REDDIT}/travel/comments/a30/_/`,
    "Travel",
    "",
    "2024-06-01",
    false,
  ],
  [
    "t31",
    "The fjords of Norway from above",
    "",
    `${REDDIT}/EarthPorn/comments/a31/_/`,
    "Travel",
    "",
    "2024-06-03",
    false,
  ],
  [
    "t32",
    "Best cheap board games for two?",
    "",
    `${REDDIT}/boardgames/comments/a32/_/`,
    "Gaming",
    "",
    "2024-12-12",
    true,
  ],
  [
    "t33",
    "Cheap board games that punch above their price",
    "",
    `${REDDIT}/boardgames/comments/a33/_/`,
    "Gaming",
    "",
    "2024-12-14",
    false,
  ],
  [
    "t34",
    "3D printer bed leveling made simple",
    "",
    "https://printguide.example/bed-leveling",
    "3D printing",
    "",
    "2024-02-28",
    false,
  ],
  [
    "t35",
    "Kölsch brewery tour: which ones are worth it?",
    "",
    `${REDDIT}/cologne/comments/a35/_/`,
    "Travel / Germany",
    "",
    "2024-09-21",
    false,
  ],
  [
    "t36",
    "Zeitumstellung 2027: alle Termine im Überblick",
    "",
    "https://kalender.example/zeitumstellung",
    "Languages / German",
    "",
    "2025-01-15",
    false,
  ],
  [
    "t37",
    "Anytype | The open source alternative to Notion",
    "",
    "https://anytype.io/",
    "Apps / Notes",
    "opensource",
    "2024-03-30",
    false,
  ],
  [
    "t38",
    "Crème brûlée in 20 minutes",
    "",
    `${REDDIT}/Cooking/comments/a38/_/`,
    "Cooking",
    "",
    "2024-10-31",
    false,
  ],
  [
    "t39",
    "My first espresso machine, a Gaggia Classic",
    "",
    `${REDDIT}/espresso/comments/a39/_/`,
    "Shopping / Kitchen",
    "",
    "2024-04-10",
    false,
  ],
  [
    "t40",
    "How to sew a button so it never falls off",
    "",
    "https://www.youtube.com/watch?v=t40",
    "Home",
    "",
    "2023-08-08",
    false,
  ],
  [
    "t41",
    "Got our dishwasher talking to HA!",
    "",
    `${REDDIT}/homeassistant/comments/a41/_/`,
    "Smart Home",
    "",
    "2025-06-06",
    false,
  ],
  [
    "t42",
    "Backup routine 2.0",
    "",
    `${REDDIT}/KeePass/comments/a42/_/`,
    "Apps / Privacy",
    "",
    "2024-01-01",
    false,
  ],
  [
    "t43",
    "Welcome to Worn Wear",
    "",
    "https://wornwear.example/patagonia-repair-guide",
    "Shopping / Clothing",
    "",
    "2023-07-07",
    false,
  ],
];

const CATEGORIES = {
  Cooking: [
    "recipe",
    "pasta",
    "curry",
    "bread",
    "soup",
    "knife",
    "pan",
    "oven",
    "spice",
    "dumplings",
    "salad",
    "noodles",
  ],
  "Cooking / Bread": ["loaf", "flour", "dough", "crust", "baguette", "rye"],
  Travel: [
    "flight",
    "hostel",
    "itinerary",
    "train",
    "beach",
    "hike",
    "museum",
    "airport",
    "visa",
    "backpack",
  ],
  "Travel / Portugal": ["porto", "algarve", "surf", "pastel", "azulejo"],
  Gaming: [
    "console",
    "controller",
    "roguelike",
    "strategy",
    "coop",
    "indie",
    "handheld",
    "emulator",
    "speedrun",
  ],
  Home: ["shelf", "drill", "paint", "lamp", "curtain", "sofa", "rug", "storage", "closet"],
  "Home / Cleaning": ["vinegar", "mould", "stain", "laundry", "mop", "vacuum", "descaler"],
  Apps: [
    "launcher",
    "keyboard",
    "browser",
    "widget",
    "calendar",
    "reader",
    "podcast",
    "tracker",
    "sync",
  ],
  "Apps / Notes": ["markdown", "outliner", "notebook", "wiki", "journal"],
  "Apps / Self-hosted": ["docker", "server", "homelab", "nas", "proxy", "dashboard"],
  "Apps / Privacy": ["vpn", "password", "tracker", "encryption", "email alias"],
  Code: [
    "python",
    "rust",
    "typescript",
    "database",
    "compiler",
    "regex",
    "api",
    "testing",
    "refactor",
  ],
  Fitness: ["pushups", "running", "stretching", "kettlebell", "mobility", "deadlift", "plank"],
  Money: ["budget", "savings", "index fund", "tax", "pension", "credit card", "insurance"],
  "Money / Renting": ["deposit", "landlord", "lease", "utilities", "flatshare"],
  Music: ["synth", "guitar", "playlist", "vinyl", "headphones", "chord", "album"],
  Reading: ["novel", "audiobook", "library", "kindle", "poetry", "memoir"],
  Science: ["telescope", "black hole", "fossil", "vaccine", "battery", "quantum", "volcano"],
  Hobbies: ["woodworking", "knitting", "watercolor", "lego", "calligraphy", "origami"],
  Shopping: ["deal", "warranty", "backpack", "wallet", "umbrella", "watch"],
  "Shopping / Kitchen": ["kettle", "blender", "cast iron", "scale", "toaster"],
  "Shopping / Shoes": ["sneakers", "insoles", "running shoes", "sandals"],
  "Shopping / Clothing": ["jacket", "merino", "jeans", "rain coat", "socks"],
  Work: ["meeting", "resume", "interview", "remote", "manager", "salary", "burnout"],
  "Languages / Japanese": ["hiragana", "grammar", "anki", "listening"],
  "Languages / German": ["articles", "cases", "verbs", "pronunciation"],
  "Smart Home": ["sensor", "zigbee", "thermostat", "automation", "smart plug"],
  Bikes: ["tyre", "gravel", "commute", "brakes", "saddle", "cargo bike"],
  "3D printing": ["filament", "nozzle", "slicer", "resin", "enclosure"],
  "Interesting reads": ["history", "cities", "maps", "language", "economics", "islands"],
};

const SUBREDDITS = [
  "AskReddit",
  "LifeProTips",
  "YouShouldKnow",
  "explainlikeimfive",
  "BuyItForLife",
  "todayilearned",
  "coolguides",
  "NoStupidQuestions",
  "productivity",
  "InternetIsBeautiful",
];
const TEMPLATES = [
  "Best {a} for {b}?",
  "How do you deal with {a}?",
  "Show HN: A tiny {a} for {b} | Hacker News",
  "TIL {a} can help with {b}",
  "{A} guide for beginners",
  "My {a} after {n} years",
  "Ask HN: {A} or {b}? | Hacker News",
  "What {a} do you recommend?",
  "LPT: check your {a} before {b}",
  "The surprising history of the {a}",
  "{A} vs {b}: which one did you pick?",
  "Finally fixed my {a} problem",
  "Is a {a} worth it in {y}?",
  "{A}: {n} things I wish I knew",
];

/** A small seeded random number generator (mulberry32), so the library never changes. */
function random(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The generated bookmarks, as rows like `targets`. */
export function generated(count = 8600, seed = 20261218) {
  const r = random(seed);
  const pick = (list) => list[Math.floor(r() * list.length)];
  const folders = Object.keys(CATEGORIES);
  const rows = [];
  for (let i = 0; i < count; i++) {
    const folder = r() < 0.03 ? "Unsorted" : pick(folders);
    const words = CATEGORIES[folder] ?? CATEGORIES.Apps;
    const a = pick(words);
    const b = pick(CATEGORIES[pick(folders)]);
    const title = pick(TEMPLATES)
      .replace("{A}", a[0].toUpperCase() + a.slice(1))
      .replace("{a}", a)
      .replace("{b}", b)
      .replace("{n}", String(2 + Math.floor(r() * 9)))
      .replace("{y}", String(2023 + Math.floor(r() * 4)));
    const kind = r();
    let url;
    let excerpt = "";
    if (title.includes("Hacker News") || kind < 0.14) {
      url = `${HN}${1000000 + i}`;
    } else if (kind < 0.16) {
      url = `https://www.youtube.com/watch?v=g${i}`;
    } else if (kind < 0.8) {
      const sub = pick(SUBREDDITS);
      url = `${REDDIT}/${sub}/comments/g${i.toString(36)}/_/`;
      excerpt = `Posted in r/${sub} by u/someone${i % 97} • ${Math.floor(r() * 5000)} points and ${Math.floor(r() * 400)} comments`;
    } else {
      url = `https://${a.replace(/\s+/g, "")}-site.example/post/${i}`;
      excerpt = `A page about ${a} and ${b}.`;
    }
    const day = new Date(Date.UTC(2022, 8, 1) + Math.floor(r() * 1500) * 86400000);
    rows.push([
      `g${i}`,
      title,
      excerpt,
      url,
      folder,
      r() < 0.04 ? pick(["opensource", "later", "howto"]) : "",
      day.toISOString().slice(0, 10),
      r() < 0.12,
    ]);
  }
  return rows;
}

const quote = (v) => {
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

/** The whole library as CSV, in the columns load.sql reads. */
export function libraryCsv() {
  const header = "id,title,excerpt,url,folder,tags,created,favorite";
  const lines = [...targets, ...generated()].map((row) => row.map(quote).join(","));
  return [header, ...lines].join("\n") + "\n";
}

// Makes src/shoebox/icon-catalog.ts: the Lucide icons the category icon
// picker offers (spec 4.2), each with a group to browse by and words to
// search by. Lucide's tags come from the lucide-static package of the same
// version as lucide-react; it is only read here, not installed:
//
//   npm pack lucide-static@<lucide-react version>   (in an empty folder)
//   tar xzf lucide-static-*.tgz
//   node packages/ui/scripts/icon-catalog.mjs <that folder>/package/tags.json
//
// Lucide is ISC licensed (https://lucide.dev/license).
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const tags = JSON.parse(readFileSync(process.argv[2], "utf8"));
const lucide = createRequire(join(here, "../package.json"))("lucide-react");

/** Everyday icons, shown first. */
const POPULAR = [
  "folder",
  "star",
  "heart",
  "bookmark",
  "lightbulb",
  "flag",
  "tag",
  "inbox",
  "house",
  "briefcase",
  "book-open",
  "graduation-cap",
  "music",
  "camera",
  "film",
  "gamepad-2",
  "plane",
  "map-pin",
  "globe",
  "shopping-cart",
  "gift",
  "coffee",
  "utensils",
  "dumbbell",
  "heart-pulse",
  "code",
  "cpu",
  "wrench",
  "palette",
  "newspaper",
  "calendar",
  "clock",
  "smile",
  "sun",
  "moon",
  "zap",
  "flame",
  "sparkles",
];

/** Variants (crossed out, with a plus, arrows…) and layout or text icons aren't category icons. */
const SKIP = [
  /-(off|x|plus|minus|check|check-big|slash|dashed|question-mark|alert|dot|ellipsis|search|cog|lock|lock-open|unlock|pen|sync|up|down|left|right|in|out|\d+|diagonal|vertical|horizontal|start|end|center)$/,
  /^(arrow|chevron|align|a-|text|type|heading|list|between|panel|layout|grid|table|columns|rows|move|corner|undo|redo|wrap|indent|pilcrow|bold|italic|underline|strikethrough|subscript|superscript|baseline|letter|case-|whole-word|regex|spell|remove-format|ligature|cursor|mouse-pointer|toggle|ratio|scan|frame|crop|fold|unfold|scaling|maximize|minimize|expand|shrink|fullscreen|separator|space|tally|sigma|equal|diff|divide|percent|radical|parentheses|brackets|braces|square|circle|rectangle|dice-|file-|folder-|message-|mail-|phone-|user-|users-|calendar-|clipboard|bookmark-|monitor-|smartphone-|battery|signal|wifi-|bell-|volume|loader|refresh|rotate|repeat|flip|skip|step|fast-forward|rewind|log-|link|unlink|import|export|upload|download|git|gallery|image-|book-|cloud-|sun-|moon-|map-pin-|pin-|shield-|key-|lock|eye-|hand-|badge-|tag-|ticket-|timer-|alarm-clock-|package-|box-|trash|archive-|save|copy|tablet-|laptop-|server-|database-|cpu-|hard-drive-|bluetooth|plug-|power|zap-|vibrate|cast|airplay|screen-share|qr-code|scan|barcode|binary|hash|asterisk|at-sign|ampersand|dollar|euro|pound|indian|japanese|russian|swiss|turkish|philippine|saudi|bitcoin|currency|chart|axis|sliders|settings|ellipsis|grip|more|menu|check|x|plus|minus|ban|octagon|triangle|pentagon|hexagon|diamond-|spline|squircle|dot|option|command|delete|eraser|pointer|mouse|focus|locate|crosshair|radius|scaling|vector|bezier|pen-|pencil-|replace|search|filter|funnel|sort|split|merge|group|ungroup|combine|send-|reply|forward|cooking-pot-)/,
];

const GROUPS = [
  [
    "Food & drink",
    [
      "food",
      "drink",
      "fruit",
      "vegetable",
      "kitchen",
      "cooking",
      "cook",
      "meal",
      "beverage",
      "coffee",
      "restaurant",
      "bakery",
      "dessert",
      "bread",
      "baking",
      "cuisine",
      "alcohol",
      "eat",
      "dinner",
    ],
  ],
  [
    "Travel & places",
    [
      "travel",
      "vacation",
      "holiday",
      "transport",
      "transportation",
      "vehicle",
      "car",
      "plane",
      "flight",
      "airport",
      "train",
      "map",
      "location",
      "building",
      "city",
      "hotel",
      "landmark",
      "boat",
      "ship",
      "journey",
      "trip",
      "road",
    ],
  ],
  [
    "Nature & animals",
    [
      "animal",
      "pet",
      "nature",
      "plant",
      "tree",
      "flower",
      "weather",
      "insect",
      "bird",
      "outdoor",
      "garden",
      "forest",
      "mountain",
      "sea",
      "ocean",
      "climate",
      "season",
      "leaf",
      "wildlife",
    ],
  ],
  [
    "Home & life",
    [
      "home",
      "house",
      "furniture",
      "household",
      "bed",
      "bath",
      "baby",
      "clothing",
      "clothes",
      "fashion",
      "family",
      "living",
      "room",
      "appliance",
      "laundry",
      "cleaning",
    ],
  ],
  [
    "Tech",
    [
      "computer",
      "device",
      "technology",
      "code",
      "coding",
      "software",
      "hardware",
      "network",
      "internet",
      "electronics",
      "server",
      "developer",
      "programming",
      "web",
      "app",
      "robot",
      "ai",
      "data",
    ],
  ],
  [
    "Work & money",
    [
      "money",
      "finance",
      "business",
      "office",
      "work",
      "shopping",
      "payment",
      "bank",
      "education",
      "school",
      "learning",
      "shop",
      "store",
      "commerce",
      "sale",
      "career",
      "law",
      "legal",
    ],
  ],
  [
    "Health & science",
    [
      "medical",
      "health",
      "medicine",
      "science",
      "chemistry",
      "biology",
      "physics",
      "space",
      "astronomy",
      "laboratory",
      "hospital",
      "doctor",
      "research",
    ],
  ],
  [
    "Sports & games",
    [
      "sport",
      "sports",
      "game",
      "gaming",
      "fitness",
      "exercise",
      "ball",
      "gym",
      "competition",
      "athletics",
      "toy",
    ],
  ],
  [
    "Media & art",
    [
      "music",
      "audio",
      "video",
      "film",
      "movie",
      "photo",
      "photography",
      "camera",
      "art",
      "design",
      "paint",
      "painting",
      "book",
      "reading",
      "literature",
      "writing",
      "podcast",
      "television",
      "tv",
      "cinema",
      "entertainment",
      "media",
      "drawing",
      "instrument",
    ],
  ],
  [
    "People & social",
    [
      "person",
      "people",
      "social",
      "communication",
      "message",
      "chat",
      "love",
      "emotion",
      "face",
      "celebration",
      "party",
      "friend",
    ],
  ],
  ["Tools & things", ["tool", "tools", "repair", "construction", "build", "diy", "equipment"]],
];

/** Words people search by that Lucide's tags miss. */
const EXTRA_WORDS = {
  croissant: "bread",
  sandwich: "bread lunch",
  wheat: "bread grain",
  plane: "travel flight holiday",
  house: "home",
  "map-pin": "travel place",
  luggage: "travel holiday",
  dumbbell: "fitness workout",
  "graduation-cap": "study learning",
  newspaper: "news article",
};

const pascal = (name) => name.replace(/(^|-)([a-z0-9])/g, (_, __, c) => c.toUpperCase());
const words = (name) =>
  [
    ...new Set([
      ...name.split("-"),
      ...(EXTRA_WORDS[name]?.split(" ") ?? []),
      ...(tags[name] ?? []),
    ]),
  ]
    .slice(0, 14)
    .join(" ");

const entries = [];
for (const name of POPULAR) entries.push([name, 0]);
for (const name of Object.keys(tags)) {
  if (POPULAR.includes(name) || SKIP.some((r) => r.test(name))) continue;
  const all = new Set([
    ...name.split("-"),
    ...tags[name].flatMap((t) => t.toLowerCase().split(/\s+/)),
  ]);
  const g = GROUPS.findIndex(([, keys]) => keys.some((k) => all.has(k)));
  if (g >= 0) entries.push([name, g + 1]);
}
const kept = entries.filter(([name]) => lucide[pascal(name)]);
const missing = entries.filter(([name]) => !lucide[pascal(name)]).map(([n]) => n);
if (missing.length) console.warn(`Not in lucide-react, left out: ${missing.join(", ")}`);

const out = `// Generated by packages/ui/scripts/icon-catalog.mjs from Lucide's icon tags
// (ISC licence). Don't edit by hand: change the script and run it again.
import {
${kept.map(([n]) => `  ${pascal(n)},`).join("\n")}
  type LucideIcon,
} from "lucide-react";

/** The groups the icon picker browses by, in order. */
export const ICON_GROUPS = ${JSON.stringify(["Popular", ...GROUPS.map(([g]) => g)])} as const;

export type CatalogIcon = {
  /** Lucide's name, as stored on a category ("croissant"). */
  name: string;
  icon: LucideIcon;
  /** Index into ICON_GROUPS. */
  group: number;
  /** Words to search by: the name's parts and Lucide's tags. */
  words: string;
};

export const ICONS: CatalogIcon[] = [
${kept.map(([n, g]) => `  { name: ${JSON.stringify(n)}, icon: ${pascal(n)}, group: ${g}, words: ${JSON.stringify(words(n))} },`).join("\n")}
];
`;
writeFileSync(join(here, "../src/shoebox/icon-catalog.ts"), out);
// Prettier formats it afterwards (pnpm format).
console.log(`${kept.length} icons`);

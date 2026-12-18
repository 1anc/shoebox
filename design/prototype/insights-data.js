/* =====================================================================
   MADE-UP DATA FOR THE INSIGHTS SCREEN (prototype only).
   About 9,000 pretend bookmarks saved since January 2018, built from a
   fixed random seed so every visit shows the same numbers. Each record
   is tiny: month, category, type, source, device, weekday, hour, and
   (only since the app started, January 2026) whether it was opened.
   The real app computes the same things from the bookmarks table.
   ===================================================================== */
window.INSIGHTS = (() => {
  const D = window.DATA;
  /* Seeded random numbers: same data on every load */
  let seed = 20181;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const wpick = (pairs) => { const t = pairs.reduce((s, p) => s + p[1], 0); let r = rnd() * t; for (const p of pairs) { r -= p[1]; if (r <= 0) return p[0]; } return pairs[pairs.length - 1][0]; };

  const START_YEAR = 2018, MONTHS = 108;             /* Jan 2018 to Dec 2026 */
  const APP_START = 96;                              /* Jan 2026: opens and Rediscover answers exist from here */
  const y = (m) => START_YEAR + Math.floor(m / 12), mo = (m) => m % 12;
  const between = (m, a, b) => m >= a && m <= b;
  const at = (yy, mm) => (yy - START_YEAR) * 12 + mm; /* month index, mm 0-11 */

  /* How much each top category was saved, month by month (the made-up story) */
  const curve = {
    cooking: (m) => 9 * (between(m, at(2020, 2), at(2021, 1)) ? 2.6 : 1),
    homelab: (m) => (m < at(2022, 6) ? 1 : 1 + (m - at(2022, 6)) * 0.27),
    paris: (m) => 6 * ([5, 6, 7].includes(mo(m)) ? 1.5 : 1),
    running: (m) => (m < 12 ? 0.6 : 2.5 * ([1, 2, 3].includes(mo(m)) ? 3.2 : 1)),
    travel: (m) => 6 * (between(m, at(2020, 3), at(2021, 5)) ? 0.2 : 1) * (between(m, at(2023, 11), at(2024, 8)) ? 2.8 : 1),
    buy: (m) => 5 * (mo(m) === 10 ? 2.4 : mo(m) === 11 ? 1.6 : 1),
    reading: (m) => 6 + m * 0.03,
    design: (m) => (m < at(2024, 3) ? 1.6 : 1.6 + (m - at(2024, 3)) * 0.33),
    money: (m) => 2 * (between(m, at(2021, 0), at(2021, 11)) ? 5 : between(m, at(2022, 0), at(2022, 8)) ? 2.2 : 1),
    garden: (m) => (m < 24 ? 0.4 : 1.2 * ([2, 3, 4].includes(mo(m)) ? 4.5 : 1)),
    health: (m) => 3 * (between(m, at(2023, 6), at(2023, 12)) ? 3 : 1),
    photography: (m) => Math.max(0.8, 8 - m * 0.13),
    learning: (m) => Math.max(0.8, 7 - m * 0.14) * (between(m, at(2025, 8), at(2025, 11)) ? 3 : 1),
    work: () => 4,
    music: () => 2,
    home: (m) => 2 * (between(m, at(2022, 2), at(2022, 7)) ? 5 : 1),
    fun: () => 3,
    inbox: () => 2.2,
  };
  /* Bursts inside a category: these sub-categories get extra weight in those months */
  const boost = {
    bread: (m) => (between(m, at(2020, 2), at(2021, 1)) ? 9 : 1),
    "bread--sourdough-starters": (m) => (between(m, at(2020, 2), at(2021, 1)) ? 6 : 1),
    japan: (m) => (between(m, at(2023, 11), at(2024, 8)) ? 8 : 1),
    "japan--rail-passes": (m) => (between(m, at(2023, 11), at(2024, 8)) ? 6 : 1),
    "money--investing--etfs": (m) => (between(m, at(2021, 0), at(2022, 8)) ? 6 : 1),
    "health--back-pain": (m) => (between(m, at(2023, 6), at(2023, 12)) ? 12 : 1),
    "homelab--self-hosting--home-assistant": (m) => (m > at(2024, 0) ? 3 : 1),
    "running--races--paris-marathon": (m) => ([6, 7, 8].includes(mo(m)) ? 6 : 1),
    "home--furniture": (m) => (between(m, at(2022, 2), at(2022, 7)) ? 8 : 1),
    "learning--german--grammar": (m) => (between(m, at(2025, 8), at(2025, 11)) ? 6 : 1),
  };

  /* Category tree helpers on the shared sample categories */
  const cats = D.categories;
  const byId = Object.fromEntries(cats.map((c) => [c.id, c]));
  const kidsOf = (id) => cats.filter((c) => c.parent === id);
  const subtree = (id) => [id, ...kidsOf(id).flatMap((k) => subtree(k.id))];
  const topOf = (id) => { let c = byId[id]; while (c.parent) c = byId[c.parent]; return c.id; };

  /* Where things come from, per top category */
  const SUBS = {
    cooking: ["r/Sourdough", "r/Breadit", "r/Cooking", "r/fermentation", "r/Coffee", "r/espresso"], homelab: ["r/homelab", "r/selfhosted", "r/homeassistant", "r/HomeNetworking"],
    paris: ["r/paris", "r/germany"], running: ["r/running", "r/AdvancedRunning", "r/RunningShoeGeeks"], travel: ["r/JapanTravel", "r/travel", "r/italy", "r/awardtravel"],
    buy: ["r/BuyItForLife", "r/headphones", "r/malefashionadvice"], reading: ["r/TrueReddit", "r/books"], design: ["r/web_design", "r/UI_Design", "r/typography"],
    money: ["r/eupersonalfinance", "r/Finanzen", "r/ETFs"], garden: ["r/houseplants", "r/gardening", "r/BalconyGardening"], health: ["r/backpain", "r/sleep", "r/nutrition"],
    photography: ["r/AnalogCommunity", "r/photography", "r/postprocessing"], learning: ["r/German", "r/languagelearning"], work: ["r/ProductManagement", "r/ExperiencedDevs"],
    music: ["r/WeAreTheMusicMakers", "r/audiophile"], home: ["r/HomeImprovement", "r/InteriorDesign", "r/CleaningTips"], fun: ["r/boardgames", "r/movies", "r/patientgamers"], inbox: ["r/AskReddit", "r/todayilearned"],
  };
  const SITES = {
    cooking: ["seriouseats.com", "theperfectloaf.com", "youtube.com", "kingarthurbaking.com"], homelab: ["github.com", "youtube.com", "servethehome.com", "jeffgeerling.com"],
    paris: ["tip-paris.de", "google.com/maps", "instagram.com", "paris.de"], running: ["runnersworld.com", "strava.com", "youtube.com"], travel: ["japan-guide.com", "jrpass.com", "youtube.com", "seat61.com"],
    buy: ["amazon.de", "rtings.com", "kleinanzeigen.de"], reading: ["newyorker.com", "theatlantic.com", "aeon.co", "substack.com", "longreads.com"], design: ["nngroup.com", "smashingmagazine.com", "fonts.google.com", "figma.com", "mobbin.com"],
    money: ["finanztip.de", "justetf.com", "youtube.com"], garden: ["youtube.com", "gardenersworld.com"], health: ["youtube.com", "nhs.uk", "examine.com"], photography: ["youtube.com", "35mmc.com", "petapixel.com"],
    learning: ["dw.com", "youtube.com", "coursera.org"], work: ["lennysnewsletter.com", "medium.com", "hbr.org"], music: ["youtube.com", "bandcamp.com", "spotify.com"], home: ["ikea.com", "youtube.com", "apartmenttherapy.com"],
    fun: ["youtube.com", "letterboxd.com", "boardgamegeek.com"], inbox: ["youtube.com", "instagram.com", "tiktok.com", "medium.com"],
  };
  const REDDIT_SHARE = { homelab: 0.6, cooking: 0.45, paris: 0.5, running: 0.42, travel: 0.45, buy: 0.4, reading: 0.08, design: 0.15, money: 0.38, garden: 0.42, health: 0.3, photography: 0.32, learning: 0.22, work: 0.1, music: 0.3, home: 0.35, fun: 0.4, inbox: 0.3 };
  const OPEN_RATE = { homelab: 0.62, cooking: 0.44, paris: 0.5, running: 0.4, travel: 0.55, buy: 0.33, reading: 0.11, design: 0.31, money: 0.3, garden: 0.36, health: 0.28, photography: 0.2, learning: 0.15, work: 0.25, music: 0.35, home: 0.4, fun: 0.38, inbox: 0.18 };
  const KEEP_RATE = { homelab: 0.8, cooking: 0.72, paris: 0.66, running: 0.55, travel: 0.7, buy: 0.35, reading: 0.48, design: 0.75, money: 0.42, garden: 0.6, health: 0.5, photography: 0.3, learning: 0.4, work: 0.38, music: 0.5, home: 0.45, fun: 0.55, inbox: 0.25 };
  const AUTHORS = ["rye_and_shine", "quiet_rack", "seine_side", "ratio_rick", "jr_pass_jo", "wool_wise", "proofinglab", "hydration_nerd", "vlan_vera", "etf_ernst", "bonsai_bea", "film_frank"];
  const MINS = { article: 7, reddit: 9, video: 14, pdf: 22, image: 1, note: 1 };

  /* Each top category's share of saves in each hour of the week */
  const hourW = (top, dow, h) => {
    const weekend = dow >= 5;
    let w = h < 7 ? 0.15 : h < 9 ? 1.1 : h < 12 ? 0.6 : h < 14 ? 1.3 : h < 18 ? 0.6 : h < 21 ? 1.2 : h < 24 ? 2.1 : 0.3;
    if (weekend) w = h < 9 ? 0.2 : h < 13 ? 1.6 : h < 18 ? 1 : h < 24 ? 1.5 : 0.3;
    if (top === "work") w = !weekend && h >= 9 && h < 18 ? 3 : w * 0.2;
    if (top === "paris" || top === "fun") w *= weekend ? 2 : dow === 4 ? 1.5 : 0.8;
    if (top === "homelab" && (h >= 22 || h < 1)) w *= 2.2;
    if (top === "cooking" && dow === 6 && h >= 9 && h < 12) w *= 2.5;
    return w;
  };
  const hourPairs = {};
  const whenFor = (top) => {
    if (!hourPairs[top]) { hourPairs[top] = []; for (let d = 0; d < 7; d++) for (let h = 0; h < 24; h++) hourPairs[top].push([[d, h], hourW(top, d, h)]); }
    return wpick(hourPairs[top]);
  };

  /* Build the records */
  const recs = [];
  const tops = Object.keys(curve);
  const SCALE = 1.1;
  for (let m = 0; m < MONTHS; m++) {
    for (const top of tops) {
      const n = Math.round(curve[top](m) * SCALE * (0.6 + rnd() * 0.8));
      const nodes = top === "inbox" ? ["inbox"] : subtree(top);
      const weights = nodes.map((id) => [id, ((byId[id].n ?? 3) + 1) * (id === top ? 0.6 : 1) * (boost[id] ? boost[id](m) : 1)]);
      for (let i = 0; i < n; i++) {
        const cat = wpick(weights);
        const reddit = rnd() < Math.min(0.85, REDDIT_SHARE[top] + (y(m) - START_YEAR) * 0.025);
        const type = reddit ? "reddit" : wpick([["article", 70], ["video", 14], ["pdf", 5], ["image", 5], ["note", 6]]);
        const [dow, hour] = whenFor(top);
        const phone = rnd() < 0.5 + (y(m) - START_YEAR) * 0.035;
        const opened = m >= APP_START ? rnd() < OPEN_RATE[top] * (type === "video" ? 0.7 : 1) : null;
        const rd = m < APP_START && rnd() < 0.045 ? (rnd() < KEEP_RATE[top] ? "keep" : "archive") : null;
        recs.push({
          m, cat, top, type, dow, hour,
          src: type === "reddit" ? pick(SUBS[top]) : type === "note" ? "Note" : pick(SITES[top]),
          dev: phone ? "phone" : "vivaldi", opened, rd,
          author: type === "reddit" && rnd() < 0.18 ? pick(AUTHORS) : null,
          dead: m < at(2024, 0) && type !== "note" && rnd() < (at(2024, 0) - m) / 2400,
          twice: rnd() < 0.022,
          mins: Math.round(MINS[type] * (0.5 + rnd())),
          id: "x" + recs.length,
        });
      }
    }
  }

  /* Titles for the sample rows shown after drilling down */
  const TITLES = {
    cooking: ["My levain finally doubled in 6 hours", "The only focaccia recipe you need", "Why your crumb is gummy", "Kimchi, week 3: is this normal?", "Dialing in a light roast at 1:2.3", "Cast iron care, the short version", "Rye starter vs wheat starter", "Weeknight dal in 25 minutes", "A beginner's guide to kombucha SCOBYs", "Best budget hand grinder in 2025"],
    homelab: ["My silent 3-node mini PC cluster", "VLANs for IoT, explained simply", "Home Assistant: presence detection that works", "Idle power of N100 boxes compared", "Self-hosting photos: Immich after a year", "Backups I actually test", "Proxmox vs bare metal for a tiny lab", "Zigbee or Thread in 2026?", "Tailscale for the whole family", "Rack under the desk, finally done"],
    paris: ["Quiet cafés in Belleville to work from", "Best Vietnamese on rue de Belleville", "Saturday markets worth the trip", "Bürgeramt appointments: the trick", "Day trips by regional train", "Open-air cinemas this summer", "Lakes you can reach by RER", "Montmartre bakeries ranked", "Where to get whole rye flour", "Pizza in Wedding, honestly good"],
    running: ["A 16-week marathon plan that isn't brutal", "Easy runs: slower than you think", "Calf mobility in 10 minutes", "Shoe rotation for 50 km weeks", "Paris Marathon course tips", "Half marathon pacing by feel", "Strides, explained", "Cold weather running layers", "Recovering from shin splints", "Long run fuelling without stomach trouble"],
    travel: ["Two weeks in Japan by train", "Is the JR Pass still worth it?", "Kyoto without the crowds", "Puglia road trip, 7 days", "Rome on foot: a three-day plan", "Night trains from Paris", "Points that actually pay off", "Packing light for two weeks", "Tokyo neighbourhoods for first-timers", "Lisbon tram 28 alternatives"],
    buy: ["Merino base layers that last", "Headphones under €200 compared", "Buy-it-for-life kitchen knives", "The best rain jacket, tested", "Desk chair after 2 years", "Gifts for people who have everything", "Wool socks worth the price", "A backpack for one-bag travel", "Repairable electric kettles", "Black Friday: what's actually cheaper"],
    reading: ["The quiet decline of the third place", "An essay on attention", "How maps changed how we think", "The long read on Paris's housing", "Books I reread every year", "What we lose when we skim", "A history of the bookmark", "On keeping a notebook", "The case for boredom", "Why cities need benches"],
    design: ["Calm interfaces: practical rules", "Dense UI done right", "Typography for small screens", "Empty states that help", "Navigation patterns on Android", "Form design: one column wins", "Icon sets compared", "Colour systems that scale", "Design tokens in practice", "Serif headings in apps"],
    money: ["ETF portfolio for beginners in Germany", "The Vorabpauschale, explained", "Pension options for freelancers", "Budgeting with one rule", "World ETF vs. All-World", "Tax return: what to deduct", "Emergency fund: how big?", "Rebalancing once a year", "Fees that quietly cost you", "Riester or not?"],
    garden: ["Balcony tomatoes in pots", "Herbs that survive a north balcony", "Repotting a monstera", "Fungus gnats: what finally worked", "Seed starting calendar", "Self-watering planters, tested", "Basil that doesn't die", "Overwintering chillies", "Pothos propagation", "Balcony layout for spring"],
    health: ["Fixing lower back pain from sitting", "Sleep: the 10-3-2-1 rule", "Protein without trying hard", "Desk stretches that help", "Morning light and sleep", "Magnesium: what the studies say", "Standing desk, a year later", "Walking after meals", "Breathing for sleep", "Back pain: when to see someone"],
    photography: ["Shooting Portra 400 in winter", "Lightroom presets I actually use", "Street photography in Paris", "Scanning film at home", "Choosing a first film camera", "Editing skies without overdoing it", "35mm vs 28mm", "Black and white conversion", "Night photography basics", "Printing your photos"],
    learning: ["German cases, finally clear", "Podcasts for B1 German", "Der, die, das: patterns that help", "Spaced repetition that sticks", "Free university courses worth it", "German word order cheat sheet", "Learning by reading the news", "Easy German episodes I liked", "Modal verbs explained", "A study plan for 30 minutes a day"],
    work: ["Roadmaps without dates", "User interviews: the 5 questions", "Writing a one-page spec", "Meetings that end early", "Saying no to stakeholders", "Prioritising with RICE", "Async updates that people read", "How to run a retro", "Product sense, explained", "Writing clearly at work"],
    music: ["Playlists for deep work", "Synth basics in 20 minutes", "Speakers for a small room", "Albums of the year lists", "Home recording on a budget", "Vinyl care", "Ambient music for focus", "Headphone amps: needed?", "Learning piano as an adult", "Bandcamp Fridays picks"],
    home: ["Small flat storage ideas", "Fixing a dripping tap", "Furniture for a tiny living room", "Cleaning routine that works", "Painting walls like a pro", "Lighting that feels warm", "Removing limescale for good", "Moving checklist", "IKEA hacks for shelves", "Bathroom grout refresh"],
    fun: ["Board games for two", "Films to watch this winter", "Patient gamers: best of 2023", "Escape rooms in Paris", "Cosy games for weekends", "Series worth finishing", "Puzzle games that click", "Movie nights: a list", "Card games for travel", "Documentaries I recommend"],
    inbox: ["instagram.com/p/C9x…", "tiktok.com/@ferment.lab/video…", "Untitled page", "youtube.com/watch?v=…", "Thread I meant to read", "Screenshot from a chat", "A link from a friend", "medium.com article", "Interesting tool", "Read later"],
  };
  const titleFor = (r) => { const list = TITLES[r.top] || TITLES.inbox; return list[(+r.id.slice(1) * 7) % list.length]; };

  /* AI-made pieces (eras, clusters, connections, reports). Made up. */
  const eras = [
    { name: "Language learner", from: at(2018, 0), to: at(2019, 9), top: "learning", why: "German grammar and podcasts, then fading as photography took over." },
    { name: "Film photography", from: at(2018, 6), to: at(2020, 1), top: "photography", why: "Film stocks, scanning and street photography." },
    { name: "Sourdough lockdown", from: at(2020, 2), to: at(2021, 1), top: "cooking", why: "Bread saves were 9 times higher than usual." },
    { name: "Money year", from: at(2021, 0), to: at(2022, 8), top: "money", why: "ETFs, pension and German taxes." },
    { name: "New flat", from: at(2022, 2), to: at(2022, 7), top: "home", why: "Furniture, repairs and storage for six months." },
    { name: "Japan trip", from: at(2023, 11), to: at(2024, 8), top: "travel", why: "Rail passes, Tokyo and Kyoto, then the trip itself." },
    { name: "Home lab", from: at(2024, 0), to: MONTHS - 1, top: "homelab", why: "Self-hosting and Home Assistant, still growing." },
  ];
  const clusters = [
    { name: "Espresso grinders", cat: "coffee", n: 38, since: at(2021, 4), why: "Hand and electric grinders under €300. None opened since saving." },
    { name: "Film scanning", cat: "photography--film", n: 52, since: at(2018, 9), why: "Home scanning setups and film stocks. Last saved 2021." },
    { name: "German grammar drills", cat: "learning--german--grammar", n: 61, since: at(2018, 1), why: "Worksheets and explainers for cases and word order." },
    { name: "ETF fees and taxes", cat: "money--investing--etfs", n: 44, since: at(2021, 0), why: "Saved during the 2021 money push, never revisited." },
    { name: "Balcony tomatoes", cat: "garden--balcony--tomatoes", n: 23, since: at(2020, 3), why: "Saved every spring, opened in none." },
  ];
  const connections = [
    { name: "Fermentation", n: 27, cats: ["cooking--fermenting", "health--nutrition", "reading"], why: "Gut health articles and fermenting recipes say the same things." },
    { name: "Desk setup", n: 19, cats: ["buy--tech", "health--back-pain", "home--furniture"], why: "Chairs, standing desks and back pain, spread over three places." },
    { name: "Night trains", n: 14, cats: ["travel", "paris--day-trips", "reading--long-reads"], why: "Routes, reviews and essays about travelling by night." },
  ];
  const mentioned = [
    { title: "The Perfect Loaf: beginner sourdough", site: "theperfectloaf.com", n: 14, cat: "bread" },
    { title: "Proxmox VE documentation", site: "pve.proxmox.com", n: 11, cat: "homelab--servers" },
    { title: "Seat 61: Europe by train", site: "seat61.com", n: 9, cat: "travel" },
    { title: "justETF screener", site: "justetf.com", n: 8, cat: "money--investing--etfs" },
    { title: "Hydration calculator", site: "breadwerx.com", n: 7, cat: "bread" },
    { title: "Home Assistant community add-ons", site: "github.com", n: 7, cat: "homelab--self-hosting--home-assistant" },
  ];
  const themes = [["things to try", 112], ["recipes", 84], ["gift ideas", 41], ["for the trip", 37], ["read on Sunday", 29], ["ask a friend", 18]];

  return { recs, START_YEAR, MONTHS, APP_START, y, mo, at, byId, kidsOf, subtree, topOf, titleFor, eras, clusters, connections, mentioned, themes, AUTHORS };
})();

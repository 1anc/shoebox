{
const D = window.DATA;
const U = window.UI;
const { esc, icon } = U;
const $ = (s, r = document) => r.querySelector(s);

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */
const S = {
  bms: D.bookmarks.map((b) => ({ ...b, cats: [...b.cats], tags: b.tags.map((t) => ({ ...t })), noteHtml: b.noteHtml || (b.note ? b.note.split("\n\n").map((p) => `<p>${UI.esc(p)}</p>`).join("") : ""), saves: b.saves ? b.saves.map((x) => ({ ...x })) : [{ at: b.saved, dev: b.type === "note" ? "Phone, New note" : b.id.length % 2 ? "Phone, share sheet" : "Vivaldi extension" }] })),
  cats: D.categories.map((c) => ({ ...c })),
  /* The sidebar and the Categories page each remember which categories are expanded */
  catOpen: { side: new Set(JSON.parse(localStorage.getItem("proto-cat-open-side") || '["cooking"]')), page: new Set(JSON.parse(localStorage.getItem("proto-cat-open-page") || '["cooking"]')) },
  pinned: new Set(JSON.parse(localStorage.getItem("proto-pinned") || '["bread","paris","homelab"]')),
  sideFind: null, catQ: "", catSort: "az", showEmpty: false,
  q: "",
  searchFocus: false,
  f: { cats: [], types: [], date: null, fav: false, notes: false, archived: false, rem: null, sites: [], needs: false, tags: [], unread: false, hl: false },
  tagQ: "",
  sort: "newest",
  select: false,
  selected: new Set(),
  active: "levain",
  /* Desktop only: whether the bookmark panel on the right is open. Remembered between visits. */
  paneOpen: (() => { try { return localStorage.getItem("proto-pane-open") !== "0"; } catch (e) { return true; } })(),
  hit: null,
  rd: 0,
  rdList: [
    { id: "japan", pool: "On this day, 2 years ago", ic: "calendar-clock" },
    { id: "espresso", pool: "Forgotten: not opened in 11 months", ic: "history" },
    { id: "homelab", pool: "Random pick", ic: "shuffle" },
    { id: "calm", pool: "Forgotten: not opened in a year", ic: "history" },
    { id: "merino", pool: "Saved 3 times: you keep coming back to this", ic: "repeat" },
  ],
  review: D.review.map((r) => ({ ...r, sugs: r.sugs.map((s) => ({ ...s, st: null })) })),
  iconReview: D.iconReview.map((r) => ({ ...r, st: null })),
  reviewTab: "cats",
  detailTab: "page",
  savedTab: "comments",
  readerSize: "m",
  collapsed: new Set(),
  imp: { src: "raindrop", step: 0 },
  ai: "gemini",
  rdCount: 5,
  signedIn: true,
};
const isDesk = () => matchMedia("(min-width: 1024px)").matches;
const cat = (id) => S.cats.find((c) => c.id === id);
const bm = (id) => S.bms.find((b) => b.id === id);
const kids = (id) => S.cats.filter((c) => c.parent === id);
const descIds = (id) => kids(id).flatMap((k) => [k.id, ...descIds(k.id)]);
const catCount = (id) => {
  if (id === "inbox") return S.bms.filter((b) => !b.cats.length && !b.archived && !b.deleted).length;
  const ids = [id, ...descIds(id)];
  const fake = ids.reduce((n, i) => n + (cat(i)?.n || 0), 0); /* sample counts for the bulk categories */
  return fake + S.bms.filter((b) => !b.deleted && !b.archived && b.cats.some((c) => ids.includes(c))).length;
};
const catUsed = (id) => [...id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 997, 7); /* sample "last used" order */
/* Managing one category: shared menu (right-click and the ⋯ button), rename, move, delete */
const catDepth = (c) => (c.parent ? 1 + catDepth(cat(c.parent)) : 0);
const catHeight = (id) => Math.max(0, ...kids(id).map((k) => 1 + catHeight(k.id)));
const catMenu = (c, withOpen) => { const on = S.pinned.has(c.id); return `${withOpen ? `<button role="menuitem" data-act="filter-cat" data-id="${c.id}">${icon("folder-open")}Open</button>` : ""}<button role="menuitem" data-act="cat-pin" data-id="${c.id}">${icon(on ? "pin-off" : "pin")}${on ? "Unpin" : "Pin to top"}</button><button role="menuitem" data-act="icons" data-id="${c.id}">${icon("smile-plus")}Change icon</button><button role="menuitem" data-act="cat-rename" data-id="${c.id}">${icon("pencil")}Rename</button><button role="menuitem" data-act="cat-move" data-id="${c.id}">${icon("folder-input")}Move to…</button><hr class="menu-sep"><button role="menuitem" class="is-danger" data-act="cat-delete" data-id="${c.id}">${icon("trash-2")}Move to Trash</button>`; };
let catMv = null; /* { id, q } while the Move sheet is open */
const catMoveList = () => {
  const c = cat(catMv.id), sub = [c.id, ...descIds(c.id)], h = catHeight(c.id), q = catMv.q.trim().toLowerCase();
  const ok = S.cats.filter((t) => !t.builtIn && !sub.includes(t.id) && catDepth(t) + 1 + h <= 2 && (!q || catPath(t).toLowerCase().includes(q))).sort((a, b) => catPath(a).localeCompare(catPath(b)));
  const row = (id, label, ic, here) => `<button class="option-row" data-act="cat-move-to" data-val="${id}" ${here ? 'aria-current="true" disabled' : ""}>${ic}<span class="spacer">${label}</span>${here ? `<span class="count">Here now</span>` : ""}</button>`;
  return `${q ? "" : row("", "Top level", icon("layers"), !c.parent)}${ok.map((t) => row(t.id, t.parent ? `<span class="cr-path">${esc(catPath(cat(t.parent)))} › </span>${esc(t.name)}` : esc(t.name), U.catGlyph(t), c.parent === t.id)).join("")}${ok.length || !q ? "" : `<p class="cat-none">No category matches “${esc(catMv.q)}”.</p>`}`;
};
const saveCatPrefs = () => { try { localStorage.setItem("proto-cat-open-side", JSON.stringify([...S.catOpen.side])); localStorage.setItem("proto-cat-open-page", JSON.stringify([...S.catOpen.page])); localStorage.setItem("proto-pinned", JSON.stringify([...S.pinned])); } catch (e) {} };
const sortCats = (list, by = S.catSort) => [...list].sort(by === "used" ? (a, b) => catCount(b.id) - catCount(a.id) : by === "recent" ? (a, b) => catUsed(b.id) - catUsed(a.id) : (a, b) => (a.builtIn ? -1 : b.builtIn ? 1 : a.name.localeCompare(b.name)));
/* One category tree used by the sidebar and the Categories page */
const catTree = (kind, opts = {}) => {
  const vis = (c) => opts.showEmpty || c.builtIn || catCount(c.id) > 0;
  const openSet = S.catOpen[kind === "page" ? "page" : "side"], by = kind === "page" ? S.catSort : "az"; /* the sort control only changes the Categories page */
  const walk = (parent, lvl) => sortCats(S.cats.filter((c) => (c.parent || null) === parent && vis(c)), by).map((c) => {
    const hasKids = kids(c.id).some(vis), open = openSet.has(c.id);
    return catRow(kind, c, lvl, hasKids, open) + (hasKids && open ? walk(c.id, lvl + 1) : "");
  }).join("");
  return walk(null, 0);
};
const catFind = (kind, q) => {
  q = q.trim().toLowerCase(); if (!q) return "";
  const hits = S.cats.filter((c) => catPath(c).toLowerCase().includes(q)).sort((a, b) => (b.name.toLowerCase().startsWith(q) ? 1 : 0) - (a.name.toLowerCase().startsWith(q) ? 1 : 0)).slice(0, 40);
  return hits.length ? hits.map((c) => catRow(kind, c, 0, false, false, true)).join("") : `<p class="cat-none">No category matches “${esc(q)}”.</p>`;
};
const catRow = (kind, c, lvl, hasKids, open, showPath) => {
  const pinned = S.pinned.has(c.id), active = S.f.cats.length === 1 && S.f.cats[0] === c.id && route() === "library";
  const label = showPath && c.parent ? `<span class="cr-path">${esc(catPath(cat(c.parent)))} › </span>${esc(c.name)}` : esc(c.name);
  return `<div class="cr cr-${kind}${active ? " is-active" : ""}" style="--lvl:${lvl}" data-cat="${c.id}">
    ${hasKids ? `<button class="cr-chev${open ? " is-open" : ""}" data-act="cat-toggle" data-id="${c.id}" aria-expanded="${open}" aria-label="${open ? "Collapse" : "Expand"} ${esc(c.name)}">${icon("chevron-right")}</button>` : `<span class="cr-chev"></span>`}
    <button class="cr-main" data-act="filter-cat" data-id="${c.id}" title="${esc(catPath(c))}"><span class="cr-ic">${U.catGlyph(c)}</span><span class="cr-name">${label}</span>${kind === "side" ? `<span class="cr-count">${catCount(c.id)}</span>` : ""}</button>
    ${c.builtIn || kind === "side" || !pinned ? "" : `<button class="cr-pin is-on" data-act="cat-pin" data-id="${c.id}" aria-pressed="true" aria-label="Unpin ${esc(c.name)}" title="Pinned. Click to unpin">${icon("pin")}</button>`}
    ${kind === "side" ? "" : `<span class="cr-count">${catCount(c.id)}</span>`}
  </div>`;
};
const ago = (t) => {
  if (!t) return "never";
  const m = Math.round((D.now - t) / 6e4);
  if (m < 60) return "just now";
  const d = Math.round(m / 1440);
  if (d < 1) return "today";
  if (d === 1) return "yesterday";
  if (d < 30) return `${d} days ago`;
  if (d < 365) return `${Math.round(d / 30)} months ago`;
  return `${Math.round(d / 365)} years ago`;
};
const typeIcon = U.typeIcon;
const typeName = { reddit: "Reddit", article: "Articles", video: "Videos", image: "Images", pdf: "PDFs", note: "Notes" };

/* ------------------------------------------------------------------ */
/* Search, filter, sort                                                */
/* ------------------------------------------------------------------ */
const walk = (tree, out = []) => { tree.forEach((c) => { out.push(c); walk(c.kids || [], out); }); return out; };
const near = (a, b) => { // one-letter typo tolerance
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, e = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++e > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return e + (a.length - i) + (b.length - j) <= 1;
};
const hasWord = (text, w) => {
  const t = text.toLowerCase();
  if (t.includes(w)) return w;
  if (w.length < 4) return null;
  const found = t.match(/[\p{L}\p{N}-]+/gu)?.find((x) => near(x, w) || (x.length > w.length && near(x.slice(0, w.length), w) && x.startsWith(w.slice(0, 2))));
  return found || null;
};
const matchBm = (b, words) => {
  if (!words.length) return { score: 1 };
  let score = 0, snip = null, hit = null, terms = [];
  const fields = [
    { text: b.title, w: 50 },
    { text: [...b.cats.map((c) => cat(c)?.name), ...b.tags.map((t) => t.n), b.sub || "", b.site].join(" "), w: 30 },
    { text: b.note || "", w: 20, label: "In your note" },
  ];
  const cms = b.commentTree ? walk(b.commentTree) : [];
  for (const w of words) {
    let got = false;
    for (const f of fields) { const m = hasWord(f.text, w); if (m) { score += f.w; terms.push(m); got = true; if (f.label && !snip) snip = { label: f.label, text: f.text.split("\n")[0] }; break; } }
    if (got) continue;
    const c = cms.find((c) => hasWord(c.body, w));
    if (c) { score += 10; const m = hasWord(c.body, w); terms.push(m); if (!snip) { snip = { label: `In a comment by u/${c.who}`, text: c.body }; hit = c.id; } continue; }
    const l = (b.links || []).find((l) => hasWord(l.title + " " + l.url, w));
    if (l) { score += 10; terms.push(hasWord(l.title + " " + l.url, w)); if (!snip) snip = { label: "In links mentioned", text: `${l.title} (${l.url})` }; continue; }
    return null;
  }
  return { score: score + (b.opened ? 2 : 0), snip, hit, terms };
};
const dateOk = (b, d) => {
  if (!d) return true;
  const span = { today: 1, week: 7, month: 31, year: 365 }[d];
  return D.now - b.saved <= span * D.day;
};
const passes = (b, f, skip) => {
  if (b.deleted) return false;
  if (skip !== "archived" && (f.archived ? !b.archived : b.archived)) return false;
  if (skip !== "cats" && f.cats.length) {
    const ok = f.cats.some((id) => (id === "inbox" ? !b.cats.length : [id, ...kids(id).map((k) => k.id)].some((x) => b.cats.includes(x))));
    if (!ok) return false;
  }
  if (skip !== "types" && f.types.length && !f.types.includes(b.type)) return false;
  if (skip !== "sites" && f.sites.length && !f.sites.includes(b.sub || b.site)) return false;
  if (skip !== "date" && !dateOk(b, f.date)) return false;
  if (f.year && new Date(b.saved).getFullYear() !== f.year) return false;
  if (skip !== "fav" && f.fav && !b.fav) return false;
  if (skip !== "notes" && f.notes && !b.note) return false;
  if (skip !== "rem" && f.rem && b.reminder?.state !== f.rem) return false;
  if (f.needs && !b.needsDetails) return false;
  if (f.tags.length && !f.tags.every((t) => b.tags.some((x) => x.n === t))) return false;
  if (f.unread && b.opened) return false;
  if (f.hl && !b.highlights) return false;
  return true;
};
const words = () => S.q.toLowerCase().split(/\s+/).filter(Boolean);
const results = (f = S.f, skip) => {
  const w = words();
  const out = [];
  for (const b of S.bms) {
    if (!passes(b, f, skip)) continue;
    const m = matchBm(b, w);
    if (m) out.push({ b, m });
  }
  const by = {
    newest: (a, c) => c.b.saved - a.b.saved,
    oldest: (a, c) => a.b.saved - c.b.saved,
    opened: (a, c) => (c.b.opened || 0) - (a.b.opened || 0),
    title: (a, c) => a.b.title.localeCompare(c.b.title),
    manual: () => 0,
    random: (a, c) => ((a.b.id.charCodeAt(1) * 7) % 11) - ((c.b.id.charCodeAt(1) * 7) % 11),
  };
  out.sort(w.length ? (a, c) => c.m.score - a.m.score : by[S.sort]);
  return out;
};
const countWith = (patch, skip) => results({ ...S.f, ...patch }, skip).length;
const mark = (text, terms) => {
  let h = esc(text);
  (terms || []).filter(Boolean).forEach((t) => { h = h.replace(new RegExp(`(${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi"), "<mark>$1</mark>"); });
  return h;
};
/* One category on its own is a "place": its name is the title (with a back arrow), and it is not repeated as a chip. Other filters still show as chips. */
const placeCat = () => (S.f.cats.length === 1 ? S.f.cats[0] : null);
const activeChips = (forRow) => {
  const f = S.f, out = [];
  const pc = forRow ? placeCat() : null;
  f.cats.filter((id) => id !== pc).forEach((id) => out.push({ label: cat(id).name, key: "cats", val: id, ic: cat(id).icon, emoji: cat(id).emoji }));
  f.types.forEach((t) => out.push({ label: typeName[t], key: "types", val: t, ic: typeIcon[t] }));
  f.sites.forEach((s) => out.push({ label: s, key: "sites", val: s, ic: "globe" }));
  if (f.date) out.push({ label: { today: "Today", week: "This week", month: "This month", year: "This year" }[f.date], key: "date", ic: "calendar" });
  if (f.fav) out.push({ label: "Favorites", key: "fav", ic: "star" });
  if (f.notes) out.push({ label: "Has notes", key: "notes", ic: "sticky-note" });
  if (f.archived) out.push({ label: "Archived", key: "archived", ic: "archive" });
  if (f.rem) out.push({ label: `Reminders: ${f.rem}`, key: "rem", ic: "bell" });
  if (f.needs) out.push({ label: "Needs details", key: "needs", ic: "circle-alert" });
  if (f.year) out.push({ label: String(f.year), key: "year", ic: "calendar" });
  f.tags.forEach((t) => out.push({ label: "#" + t, key: "tags", val: t, ic: "hash" }));
  if (f.unread) out.push({ label: "Unread", key: "unread", ic: "circle-dot" });
  if (f.hl) out.push({ label: "Has highlights", key: "hl", ic: "highlighter" });
  return out;
};
const clearKey = (key, val) => {
  if (Array.isArray(S.f[key])) S.f[key] = S.f[key].filter((x) => x !== val);
  else S.f[key] = key === "date" || key === "rem" || key === "year" ? null : false;
};

/* ------------------------------------------------------------------ */
/* Pieces                                                              */
/* ------------------------------------------------------------------ */
const bmRow = ({ b, m }) => {
  const cats = b.cats.map(cat).filter(Boolean);
  const sel = S.selected.has(b.id);
  const st = b.processing ? U.status({ kind: "info", label: "Getting details" }) : b.needsDetails ? U.status({ kind: "warn", label: "Needs details", ic: "circle-alert" }) : "";
  const rem = b.reminder && b.reminder.state !== "done" ? `<span class="status ${b.reminder.state === "overdue" ? "status-danger" : ""}">${icon(b.reminder.state === "overdue" ? "clock-alert" : "bell")}${esc(b.reminder.when)}</span>` : "";
  return `<button class="bm${S.active === b.id && isDesk() && S.paneOpen ? " is-active" : ""}" data-act="${S.select ? "toggle-sel" : "open"}" data-id="${b.id}" ${m?.hit ? `data-hit="${m.hit}"` : ""}>
    ${S.select ? `<span class="bm-check${sel ? " is-on" : ""}">${sel ? icon("check") : ""}</span>` : ""}
    ${U.thumb(b)}
    <span class="bm-body">
      <span class="bm-title">${mark(b.title, m?.terms)}</span>
      <span class="bm-meta"><span class="src">${U.favicon(b)}${esc(b.sub || b.site)}</span><span>${ago(b.saved)}</span>${b.comments ? `<span>${esc(b.captured)} comments</span>` : ""}${st}${rem}</span>
      ${!m?.snip && b.type === "note" && b.note ? `<span class="bm-snip">${esc(b.note.split("\n")[0])}</span>` : ""}
      ${m?.snip ? `<span class="bm-snip"><b>${esc(m.snip.label)}:</b> ${mark(m.snip.text, m.terms)}</span>` : ""}
      ${cats.length ? `<span class="bm-cats">${cats.map(U.catLabel).join("")}</span>` : `<span class="bm-cats"><span class="cat">${icon("inbox")}Inbox</span></span>`}
    </span>
    ${b.fav ? `<span class="bm-side ai-mark" aria-label="Favorite">${icon("star")}</span>` : ""}
  </button>`;
};

const remindMenu = (act) => `<div class="menu">${[
  ["Tonight", "20:00", "moon"], ["Tomorrow", "09:00", "sun"], ["This weekend", "Sat 10:00", "calendar"], ["Next week", "Mon 09:00", "calendar-clock"], ["Next month", "13 Jan", "calendar"], ["Pick a date and time", "", "calendar-clock"],
].map(([l, h, ic]) => `<button data-act="${act}" data-val="${l}${h ? " · " + h : ""}">${icon(ic)}${l}<span class="hint">${h}</span></button>`).join("")}</div>`;

/* ------------------------------------------------------------------ */
/* Screens                                                             */
/* ------------------------------------------------------------------ */
const libraryList = () => {
  if (drill) return drillList();
  const r = results();
  if (S.searchFocus && !S.q) {
    return `${U.sectionHead("Recent searches")}<div class="recent-q">${["levain rye", "quiet cafe belleville", "r/homelab power"].map((q) => `<button class="option-row" data-act="set-q" data-val="${q}">${icon("history")}${esc(q)}</button>`).join("")}</div>
      ${U.sectionHead("Saved searches")}<div class="recent-q">${[["Reddit, not opened yet", "message-square"], ["Paris places to try", "map-pin"]].map(([q, ic]) => `<button class="option-row" data-act="set-q" data-val="">${icon(ic)}${esc(q)}</button>`).join("")}</div>`;
  }
  if (!r.length) {
    const chips = activeChips();
    const narrow = chips[chips.length - 1];
    if (!S.q && chips.length === 1 && S.f.cats.length === 1 && S.f.cats[0] === "inbox") return U.empty({ ill: "inbox", title: "Inbox is clear", text: "Every bookmark has a category." });
    return U.empty({ ill: "search", ic: "search-x", title: S.q ? `Nothing matches “${S.q}”` : "Nothing here yet", text: narrow ? `With “${narrow.label}” removed there ${countWith(Object.fromEntries([[narrow.key, Array.isArray(S.f[narrow.key]) ? S.f[narrow.key].filter((x) => x !== narrow.val) : (narrow.key === "date" || narrow.key === "rem" ? null : false)]]))} results.` : "Try fewer words. Typos are fine.", action: narrow ? U.button({ label: `Remove “${narrow.label}”`, variant: "secondary", "data-act": "chip-x", "data-key": narrow.key, "data-val": narrow.val || "" }) : "" });
  }
  return `<div class="lib-count"><span>${r.length} bookmark${r.length === 1 ? "" : "s"}${S.q ? ", best match first" : ""}</span><span class="spacer"></span>${S.q ? "" : U.button({ label: { newest: "Newest", oldest: "Oldest", opened: "Last opened", title: "Title", manual: "Manual", random: "Random" }[S.sort], icon: "arrow-up-down", variant: "ghost", size: "sm", "data-act": "sort" })}</div>
    <div class="list">${r.map(bmRow).join("")}</div>`;
};

const filterRow = () => {
  const chips = activeChips(true);
  if (chips.length) {
    return `<div class="scroll-x filter-row">${U.chip({ label: "Filters", icon: "sliders-horizontal", "data-act": "filters", count: chips.length })}${chips.map((c) => U.chip({ label: c.label, icon: c.ic, emoji: c.emoji, kind: "filter", remove: true, "data-act": "chip-x", "data-key": c.key, "data-val": c.val || "", "aria-label": `Remove filter ${c.label}` })).join("")}${U.chip({ label: "Clear all", kind: undefined, "data-act": "clear-all" })}</div>`;
  }
  const quick = [
    { label: "Favorites", icon: "star", act: "q-fav", n: countWith({ fav: true }) },
    { label: "Reminders", icon: "bell", act: "q-rem", n: countWith({ rem: "upcoming" }) + countWith({ rem: "overdue" }) },
    { label: "Reddit", icon: "message-square", act: "q-reddit", n: countWith({ types: ["reddit"] }) },
    { label: "Inbox", icon: "inbox", act: "q-inbox", n: countWith({ cats: ["inbox"] }) },
    { label: "Has notes", icon: "sticky-note", act: "q-notes", n: countWith({ notes: true }) },
    { label: "Needs details", icon: "circle-alert", act: "q-needs", n: countWith({ needs: true }) },
  ];
  return `<div class="scroll-x filter-row">${U.chip({ label: "Filters", icon: "sliders-horizontal", "data-act": "filters" })}${quick.map((q) => U.chip({ label: q.label, icon: q.icon, "data-act": q.act })).join("")}</div>`;
};

const libraryScreen = () => {
  if (drill) return drillScreen();
  const one = placeCat() ? cat(placeCat()) : null, title = one ? one.name : "Library";
  return `<header class="lib-head">
      <div class="lib-title">${one ? U.iconButton({ icon: "arrow-left", label: route() === "place" ? "Back to Categories" : "Back to Library", "data-act": "place-back" }) : ""}<h1>${esc(title)}</h1>
        ${S.select || isDesk() ? U.iconButton({ icon: S.select ? "x" : "list-checks", label: S.select ? "Stop selecting" : "Select many", "data-act": "select" }) : ""}
        ${S.select ? "" : one && !one.builtIn ? U.iconButton({ icon: "ellipsis", label: `Manage ${one.name}`, "data-act": "cat-menu", "data-id": one.id }) : isDesk() ? "" : U.iconButton({ icon: "ellipsis", label: "More", "data-act": "lib-more" })}
      </div>
      ${U.searchField({ id: "q", value: S.q, placeholder: "Search, or try r/paris, #to-try, 2024", kbd: isDesk() ? "/" : "" })}
      ${filterRow()}
    </header>
    <div id="lib-list">${libraryList()}</div>
    ${S.select ? "" : `<button class="fab" data-act="new-item" aria-label="New: save a link or write a note">${icon("plus")}</button>`}
    ${S.select ? `<div class="selbar"><span class="count">${S.selected.size} selected</span>${U.iconButton({ icon: "folder-plus", label: "Add to category", "data-act": "sel-cat" })}${U.iconButton({ icon: "hash", label: "Add tag", "data-act": "sel-tag" })}${U.iconButton({ icon: "archive", label: "Archive", "data-act": "sel-archive" })}${U.iconButton({ icon: "trash-2", label: "Delete", "data-act": "sel-delete" })}</div>` : ""}`;
};

const commentHtml = (c, depth) => {
  const col = S.collapsed.has(c.id);
  const n = walk(c.kids || []).length;
  return `<div class="cm${c.removed ? " is-removed" : ""}${S.hit === c.id ? " is-hit" : ""}${col ? " is-collapsed" : ""}" id="cm-${c.id}" style="--depth:${depth}">
    ${depth ? `<button class="cm-rail" data-act="collapse" data-id="${c.id}" aria-label="Collapse this reply"></button>` : ""}
    <div class="cm-head"><span class="who">u/${esc(c.who)}</span>${c.op ? `<span class="op">OP</span>` : ""}<span>${icon("arrow-big-up")} ${c.score}</span><span>${c.t}</span>${c.removed ? `<span class="status status-warn">${icon("circle-alert")}Removed on Reddit</span>` : ""}
      <button class="cm-toggle" data-act="collapse" data-id="${c.id}" aria-expanded="${!col}">${col ? `${icon("chevron-right")}${n ? n + " hidden" : "Show"}` : icon("chevron-down")}</button></div>
    <div class="cm-body"><p>${esc(c.body)}</p></div>
    <div class="cm-children">${(c.kids || []).map((k) => commentHtml(k, depth + 1)).join("")}${c.more ? `<button class="cm-more" data-act="more" style="--depth:${depth + 1}">${icon("chevron-down")} ${c.more} more replies (saved)</button>` : ""}</div>
  </div>`;
};

const detailScreen = (b, inPane) => {
  if (!b) return "";
  const cats = b.cats.map(cat).filter(Boolean);
  const isR = b.type === "reddit", isNote = b.type === "note";
  const hasNote = !!(b.noteHtml || b.note);
  /* Three views: the live page (default), our saved copy, and the details. A text note has no page, so it only has details. */
  const isFile = !!b.file, fileTab = b.file?.kind === "image" ? "Picture" : "File";
  const tab = isNote ? "details" : isFile ? (S.detailTab === "details" ? "details" : "file") : S.detailTab;
  const savedOn = new Date(b.saved).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  const tabs = isNote ? "" : `<div class="tabs view-tabs" role="tablist">${(isFile ? [["file", fileTab], ["details", "Details"]] : [["page", "Page"], ["reader", "Reader"], ["saved", "Saved copy"], ["details", "Details"]]).map(([k, l]) => `<button role="tab" aria-selected="${tab === k}" data-act="dtab" data-val="${k}">${l}${k === "details" && hasNote ? `<span class="tab-dot" aria-label="has a note"></span>` : ""}</button>`).join("")}</div>`;
  const meta = `<div class="detail-meta">${(isR ? [`<span class="sub">${esc(b.sub)}</span>`, b.author ? `u/${esc(b.author)}` : "", b.score ? `${b.score} points` : ""] : [esc(b.site)]).filter(Boolean).concat(`Saved ${ago(b.saved)}`).map((x) => `<span>${x}</span>`).join('<span class="sep" aria-hidden="true">·</span>')}${isNote ? U.infoTip("Text note. Its first line is its title.") : ""}${b.cleaned ? U.infoTip(`Link cleaned: removed ${b.cleaned.join(", ")} before saving.`) : ""}</div>`;
  const head = `<div class="stack-sm">${meta}${isNote ? "" : `<h1 class="detail-title">${esc(b.title)}</h1>`}</div>`;

  /* Page: the live site inside the app. Android shows any site; the web app shows it when the site allows framing. */
  const page = () => b.noFrame
    ? U.empty({ ic: "frame", title: `${b.site} can't be shown here`, text: "", action: `<div class="cluster">${U.button({ label: "Saved copy", icon: "archive-restore", size: "sm", "data-act": "dtab", "data-val": "saved" })}${U.button({ label: "Open in new tab", icon: "external-link", size: "sm", variant: "primary", "data-act": "noop-toast", "data-msg": "Opens the live page in a new tab" })}</div>` }).replace('<div class="t-sm"></div>', `<div class="t-sm">Blocked by the site in the web app${U.infoTip("This site doesn't allow other apps to show it inside a frame. The Android app can always show it.")}</div>`)
    : `<div class="live-page" aria-label="Live page from ${esc(b.site)}">
        <div class="lp-bar">${icon("lock")}<span>${esc(isR ? "reddit.com/" + b.sub.toLowerCase() : b.site)}</span></div>
        <div class="lp-body">
          ${isR ? `<div class="lp-sub">${esc(b.sub)} · u/${esc(b.author || "")}</div>` : ""}
          <div class="lp-title">${esc(b.title)}</div>
          ${(b.bodyText || [b.desc || "The live page loads here, exactly as the site shows it today."]).map((p) => `<p>${esc(p)}</p>`).join("")}
          <div class="lp-fake"></div><div class="lp-fake short"></div><div class="lp-fake"></div>
        </div>
      </div>`;

  /* Saved copy: for Reddit, our own post + comment tree + links; for other pages, the snapshot. */
  const sTab = S.savedTab || "comments";
  const saved = () => {
    if (b.processing) return `<div class="capture">${U.status({ kind: "info", label: "" })}<span>${isR ? "Getting the post and comments" : "Taking the snapshot"} in the background. You can close the app.</span></div>`;
    if (b.needsDetails) return U.empty({ ic: "archive-x", title: "No saved copy yet", text: "", action: U.button({ label: "Retry now", icon: "rotate-ccw", size: "sm", variant: "primary", "data-act": "retry", "data-id": b.id }) });
    const top = `<div class="capture-line">${icon("archive")}<span>Saved copy from ${savedOn}</span>${U.infoTip("Kept even if the page changes or disappears.")}</div>`;
    if (!isR || tab === "saved") {
      const paras = b.bodyText || [b.desc || "The page as it looked when you saved it: text, pictures and layout."];
      /* Reader: the saved page as clean text, in the app's font. */
      if (tab === "reader") return `<div class="saved-bar"><span class="capture-line">${icon("archive")}<span>From the copy saved ${savedOn}</span></span><span class="spacer"></span>${U.iconButton({ icon: "a-large-small", label: "Text size", "data-act": "reader-size" })}</div><div class="reader reader-${S.readerSize}"><div class="detail-meta"><span>${esc(b.site)}</span><span class="sep" aria-hidden="true">·</span><span>${Math.max(1, Math.round(paras.join(" ").split(" ").length / 200))} min read</span></div><h1 class="reader-title">${esc(b.title)}</h1>${paras.map((p) => `<p>${esc(p)}</p>`).join("")}</div>`;
      /* Saved copy: the page exactly as it looked on the day it was saved. */
      return `<div class="live-page snap-page"><div class="lp-bar">${icon("archive")}<span>${esc(b.site)} · saved ${savedOn}</span>${U.infoTip("Kept even if the page changes or disappears.")}</div><div class="lp-body">${isR ? `<div class="lp-sub">${esc(b.sub)} · u/${esc(b.author || "")}</div>` : ""}<div class="lp-title">${esc(b.title)}</div><div class="lp-fake short"></div>${isR ? "" : U.thumb(b, true)}${paras.slice(0, 2).map((p) => `<p>${esc(p)}</p>`).join("")}<div class="lp-fake"></div><div class="lp-fake short"></div></div></div>`;
    }
    return `${head}<div class="post-body">${(b.bodyText || ["Post text is saved here, with any images stored in our own storage so a deleted post still shows them."]).map((p) => `<p>${esc(p)}</p>`).join("")}</div>
      <div class="tabs" role="tablist">${[["comments", `Comments ${b.captured}`], ["links", `Links mentioned ${b.links?.length || 0}`]].map(([k, l]) => `<button role="tab" aria-selected="${sTab === k}" data-act="stab" data-val="${k}">${l}</button>`).join("")}</div>
      ${sTab === "comments" ? `<div class="capture-line">${icon("check-check")}<span>${b.captured} of ${b.comments} comments saved</span>${U.infoTip("Includes hidden replies. The app checks the thread again 1 day and 7 days after saving to pick up new comments.")}</div>
        ${S.hit ? `<div class="cluster">${U.button({ label: "Jump to the match", icon: "search", size: "sm", variant: "secondary", "data-act": "jump" })}</div>` : ""}
        <div class="comments">${(b.commentTree || []).map((c) => commentHtml(c, 0)).join("") || U.empty({ ic: "message-circle", title: `${b.captured} comments saved`, text: "The sample tree is on the levain post." })}</div>`
      : `<div>${(b.links || []).map((l) => `<div class="link-row"><span class="fav">${icon("link")}</span><span class="lr-body"><span class="lr-title">${esc(l.title)}</span><span class="lr-meta">${esc(l.url)} · in a comment by u/${esc(l.by)}</span></span>${U.iconButton({ icon: "plus", label: "Save as its own bookmark", "data-act": "noop-toast", "data-msg": "Saved as its own bookmark" })}${U.iconButton({ icon: "camera", label: "Snapshot this link", "data-act": "noop-toast", "data-msg": "Snapshot queued" })}</div>`).join("") || U.empty({ ic: "link", title: "No links in this thread", text: "" })}</div>`}`;
  };

  /* Picture or File (spec 2.7): a photo shows large; a PDF shows its pages. No Page tab, because there is no web page. */
  const fileView = () => b.file.kind === "image"
    ? `<div class="file-view"><button class="file-pic" data-act="noop-toast" data-msg="Opens full screen. Pinch to zoom." aria-label="Open full screen"><img src="${esc(b.pic)}" alt=""></button><div class="file-meta"><span>${b.file.w} × ${b.file.h}</span><span class="sep" aria-hidden="true">·</span><span>${esc(b.file.size)}</span></div></div>`
    : `<div class="file-view"><div class="pdf-page" aria-label="Page 1 of ${b.file.pages}"><div class="lp-title">Residential lease agreement</div><div class="lp-fake"></div><div class="lp-fake short"></div><div class="lp-fake"></div><div class="lp-fake"></div><div class="lp-fake short"></div><div class="lp-fake"></div></div><div class="file-meta"><span>${b.file.pages} pages</span><span class="sep" aria-hidden="true">·</span><span>${esc(b.file.size)}</span><span class="spacer"></span>${U.button({ label: "Open", icon: "external-link", size: "sm", "data-act": "noop-toast", "data-msg": "Opens in the phone's PDF viewer" })}</div></div>`;

  /* Details: everything about the bookmark, for organizing. */
  const details = () => `${head}${b.desc ? `<p class="detail-desc">${esc(b.desc)}</p>` : ""}
      ${b.processing ? `<div class="capture">${U.status({ kind: "info", label: "" })}<span>${isR ? "Getting the post and comments" : "Getting the page details"} in the background. You can close the app.</span></div>` : ""}
      ${b.needsDetails ? `<div class="dup"><div class="row-x">${icon("circle-alert")}<b>We couldn't read this page yet</b></div><div class="t-sm t-muted">Tried 3 times (after 1 minute, 10 minutes and 1 hour). It tries again once a day for 7 days. ${b.site === "instagram.com" ? "Instagram" : "This site"} often blocks automatic reading. Open it once in Vivaldi and the extension fills in the details, or type a title yourself.</div><div class="cluster">${U.button({ label: "Edit title", icon: "pencil", size: "sm", "data-act": "noop-toast", "data-msg": "In the real app, the title becomes editable here." })}${U.button({ label: "Retry now", icon: "rotate-ccw", size: "sm", variant: "primary", "data-act": "retry", "data-id": b.id })}</div></div>` : ""}
      ${b.reminder && b.reminder.state !== "done" ? `<div class="capture">${icon(b.reminder.state === "overdue" ? "clock-alert" : "bell")}<span><b>${b.reminder.state === "overdue" ? "Overdue" : "Reminder"}:</b> ${esc(b.reminder.when)}</span><span class="spacer"></span>${U.button({ label: "Done", size: "sm", variant: "ghost", "data-act": "rem-done", "data-id": b.id })}</div>` : ""}
      <section class="stack-sm">
        <h2 class="t-label">Categories</h2>
        <div class="cluster">${cats.map((c) => U.chip({ label: c.name, icon: c.emoji ? undefined : c.icon, emoji: c.emoji, "data-act": "filter-cat", "data-id": c.id })).join("")}${U.chip({ label: cats.length ? "Add" : "Add a category (now in Inbox)", icon: "plus", "data-act": "add-cat", "data-id": b.id })}</div>
      </section>
      ${b.tags.length ? `<section class="stack-sm"><h2 class="t-label sec-label">Tags${U.infoTip("Tags with a sparkle were added by AI. Tap a tag to see everything with it. Tap × to remove it, and AI won't add it here again.")}</h2><div class="cluster">${b.tags.map((t, i) => `<span class="tag-pill${t.ai ? " is-ai" : ""}"><button class="tp-name" data-act="filter-tag" data-val="${esc(t.n)}" aria-label="Show everything tagged ${esc(t.n)}">${t.ai ? icon("sparkles") : "#"}${esc(t.n)}</button><button class="tp-x" data-act="rm-tag" data-id="${b.id}" data-i="${i}" aria-label="Remove tag ${esc(t.n)}">${icon("x")}</button></span>`).join("")}</div></section>` : ""}
      ${b.noteHtml || isNote || S.noteOpen === b.id ? `<section class="stack-sm note-box">
        <h2 class="t-label">Note</h2>
        ${U.noteEditor({ id: "note", html: b.noteHtml, dataId: b.id, placeholder: isNote ? "Start writing. The first line becomes the title. Try “- ”, “1. ” or “[ ] ”." : "What caught your eye?" })}
      </section>` : `<button class="note-add" data-act="note-open" data-id="${b.id}">${icon("plus")}Add a note</button>`}
      <section class="stack-sm"><h2 class="t-label">Save history</h2><div class="list">${b.saves.map((x, i) => `<div class="hist-row">${icon(/Vivaldi/.test(x.dev) ? "monitor" : "smartphone")}<span class="spacer">${fmtDT(x.at)}</span><span class="t-xs t-faint">${esc(x.dev)}${i === 0 ? " · first save" : ""}</span></div>`).join("")}</div></section>`;

  return `<header class="topbar">
      ${inPane ? U.iconButton({ icon: "x", label: "Close panel", "data-act": "pane-close" }) : U.iconButton({ icon: "arrow-left", label: "Back", "data-act": "back", class: "back-phone" })}
      <span class="spacer"></span>
      ${isNote ? "" : isFile ? U.iconButton({ icon: "download", label: "Download the file", "data-act": "noop-toast", "data-msg": `Downloads ${b.file.name}` }) : U.iconButton({ icon: "external-link", label: "Open original", "data-act": "noop-toast", "data-msg": "Opens the live page in your browser" })}
      ${U.iconButton({ icon: "star", label: b.fav ? "Remove from favorites" : "Add to favorites", on: b.fav, star: true, "data-act": "fav", "data-id": b.id })}
      ${U.iconButton({ icon: "more-vertical", label: "More actions", "data-act": "bm-menu", "data-id": b.id })}
    </header>
    ${tabs}
    ${tab === "page" ? page() : `<article class="detail">${tab === "file" ? `${head}${fileView()}` : tab === "saved" || tab === "reader" ? saved() : details()}</article>`}`;
};

const categoriesScreen = () => {
  return `<header class="topbar"><h1>Categories</h1>${U.iconButton({ icon: "folder-plus", label: "New category", "data-act": "new-cat" })}</header>
    <div class="pad stack-sm cat-tools">
      ${U.searchField({ id: "cat-q", value: S.catQ, placeholder: `Find among ${S.cats.length} categories` })}
      <div class="row-x">${U.segmented({ name: "catsort", value: S.catSort, options: [{ value: "az", label: "A–Z" }, { value: "used", label: "Most used" }, { value: "recent", label: "Recent" }] })}<label class="show-empty">${U.toggle({ id: "show-empty", checked: S.showEmpty, label: "Show empty categories" })}<span>Show empty</span></label></div>
    </div>
    ${S.pinned.size && !S.catQ ? `${U.sectionHead("Pinned")}<div class="list">${[...S.pinned].map(cat).filter(Boolean).map((c) => catRow("page", c, 0, false, false, true)).join("")}</div>${U.sectionHead("All categories")}` : ""}
    <div class="list" id="cat-list">${S.catQ ? catFind("page", S.catQ) : catTree("page", { showEmpty: S.showEmpty })}</div>
    ${S.catQ ? "" : U.sectionHead("More")}
    ${S.catQ ? "" : `<div class="list">${[["star", "Favorites", "q-fav", S.bms.filter((b) => b.fav).length], ["bell", "Reminders", "q-rem", S.bms.filter((b) => b.reminder).length], ["archive", "Archive", "q-arch", S.bms.filter((b) => b.archived).length]].map(([ic, l, a, n]) => `<button class="cat-row" data-act="${a}" data-msg="Items stay in Trash until you empty it"><span class="ci">${icon(ic)}</span><span class="cn">${l}</span><span class="cc">${n}</span></button>`).join("")}</div>`}`;
};

const rediscoverScreen = () => {
  const list = S.rdList;
  const head = `<header class="topbar"><h1>Rediscover</h1>${U.iconButton({ icon: "settings-2", label: "How many per day", "data-act": "go", "data-val": "settings" })}</header>`;
  const prog = `<div class="rd-progress">${list.map((_, i) => `<i class="${i < S.rd ? "is-done" : ""}"></i>`).join("")}</div>`;
  if (S.rd >= list.length) {
    return head + `<div class="rd">${prog}${U.empty({ ic: "party-popper", title: `That's today's ${S.rdCount}`, text: `Come back tomorrow for ${S.rdCount} more. Things you skip often show up less. You can change how many in Settings.`, action: U.button({ label: "Start over (prototype)", icon: "rotate-ccw", "data-act": "rd-reset" }) })}</div>`;
  }
  const it = list[S.rd], b = bm(it.id);
  const cats = b.cats.map(cat).filter(Boolean);
  return head + `<div class="rd">${prog}
    <div class="rd-card${S.rdEnter ? " is-enter" : ""}" id="rd-card" data-act="open" data-id="${b.id}"><span class="rd-stamp rd-stamp-keep" aria-hidden="true">${icon("check")}Keep</span><span class="rd-stamp rd-stamp-archive" aria-hidden="true">${icon("archive")}Archive</span>
      ${U.thumb(b, true)}
      <div class="rd-card-body">
        <span class="rd-pool">${icon(it.ic)}${esc(it.pool)}</span>
        <h2 class="t-h2">${esc(b.title)}</h2>
        <div class="bm-meta"><span class="src">${U.favicon(b)}${esc(b.sub || b.site)}</span><span>Saved ${ago(b.saved)}</span></div>
        <div class="cluster">${cats.map(U.catLabel).join("")}</div>
        ${b.note ? `<p class="rd-quote"><b>Note</b>${esc(b.note.split("\n")[0])}</p>` : ""}
      </div>
    </div>
    <div class="rd-actions">
      <button class="rd-act" data-act="rd" data-val="archive">${icon("archive")}Archive</button>
      <button class="rd-act" data-act="rd-snooze">${icon("alarm-clock")}Snooze</button>
      <button class="rd-act" data-act="rd-cat">${icon("folder-plus")}Category</button>
      <button class="rd-act is-primary" data-act="rd" data-val="keep">${icon("check")}Keep</button>
    </div>
    <div class="rd-hint">Swipe right to keep, left to archive. Tap the card to open it.</div>
  </div>`;
};

const reviewScreen = () => {
  const pend = S.review.reduce((n, r) => n + r.sugs.filter((s) => !s.st).length, 0);
  const ipend = S.iconReview.filter((r) => !r.st).length;
  const sugPill = (r, s, j) => {
    const c = s.cat ? cat(s.cat) : null;
    return `<span class="rv-sug${s.new ? " is-new" : ""}${s.st === "ok" ? " is-approved" : ""}${s.st === "skip" ? " is-skipped" : ""}"><span>${s.new ? icon("sparkles") + "+ new: " + esc(s.new) : U.catGlyph(c) + esc(c.name)}</span>${s.st ? "" : `<button class="ok" data-act="rv" data-i="${S.review.indexOf(r)}" data-j="${j}" data-val="ok" aria-label="Approve">${icon("check")}</button><button data-act="rv" data-i="${S.review.indexOf(r)}" data-j="${j}" data-val="skip" aria-label="Skip">${icon("x")}</button>`}</span>`;
  };
  const cats = S.review.map((r) => {
    const b = bm(r.bm);
    const done = r.sugs.every((s) => s.st);
    return `<div class="rv-item${done ? " is-done" : ""}">${U.thumb(b)}<div class="rv-main"><span class="rv-title">${esc(b.title)}</span><div class="rv-sugs">${r.sugs.map((s, j) => sugPill(r, s, j)).join("")}<span class="rv-why">${esc(r.why)}</span></div></div></div>`;
  }).join("");
  const icons = S.iconReview.map((r, i) => `<div class="rv-icon"><span class="ci${r.st === "ok" ? " is-approved" : ""}">${r.emoji ? esc(r.emoji) : icon(r.icon)}</span><span class="stack-tight spacer"><b>${esc(r.cat)}</b><span class="t-xs t-faint">${esc(r.why)}</span></span>${r.st ? `<span class="status status-ok">${icon("check")}${r.st === "ok" ? "Approved" : "Changed"}</span>` : `${U.button({ label: "Change", size: "sm", variant: "ghost", "data-act": "icons", "data-name": r.cat, "data-ri": i })}${U.button({ label: "Approve", size: "sm", variant: "secondary", "data-act": "rvi", "data-i": i })}`}</div>`).join("");
  return `<header class="topbar"><h1>Review</h1>${S.reviewTab === "cats" && pend ? U.button({ label: `Approve all ${pend}`, icon: "check-check", size: "sm", variant: "secondary", "data-act": "rv-all" }) : ""}</header>
    <div class="pad stack">${U.aiNote("AI suggestions wait here. Nothing changes until you approve, and AI never moves or removes a bookmark.")}
    ${U.segmented({ name: "rtab", value: S.reviewTab, options: [{ value: "cats", label: `Categories ${pend}` }, { value: "icons", label: `Icons ${ipend}` }] })}</div>
    ${S.reviewTab === "cats" ? (pend ? `<div>${cats}</div>` : `<div>${cats}</div>` + U.empty({ ill: "review", ic: "check-check", title: "All reviewed", text: "New suggestions show up here as bookmarks get processed." })) : `<div>${icons}</div>`}`;
};

/* Design system page: the central dials, live */
const KN = { hue: null, chroma: null, round: null, density: 0.8, theme: "system", font: null, display: null };
const KEY = "proto-knobs-v4";
const loadKnobs = () => { try { Object.assign(KN, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) {} delete KN.font; delete KN.display; /* old font switcher, removed */ };
/* The value a dial shows: its override, or what tokens.css says */
const knobVal = (k, prop) => KN[k] ?? +getComputedStyle(document.documentElement).getPropertyValue(prop).trim();
const applyKnobs = () => {
  const el = document.documentElement, r = el.style;
  el.removeAttribute("data-chart"); delete KN.chart; /* old comparison switch, removed */
  if (KN.hue == null) el.removeAttribute("data-accent"); else el.setAttribute("data-accent", "brand");
  [["hue", "--brand-hue"], ["chroma", "--brand-chroma"], ["round", "--roundness"], ["density", "--density"]].forEach(([k, prop]) => KN[k] == null ? r.removeProperty(prop) : r.setProperty(prop, KN[k]));
  if (KN.theme === "system") el.removeAttribute("data-theme"); else el.setAttribute("data-theme", KN.theme);
  try { localStorage.setItem(KEY, JSON.stringify(KN)); } catch (e) {}
};
const DS_TYPES = [["display", "128", "32 · semibold"], ["page", "Library", "20 · semibold · titles font"], ["heading", "Two weeks in Japan by train", "18 · semibold · titles font"], ["title", "My levain keeps dying after day 4", "15 phone, 14 desktop · medium"], ["body", "Body text, inputs and menus", "15 phone, 14 desktop"], ["control", "Buttons, chips, tabs", "14 · medium"], ["small", "Snippets, helper text, comments", "13"], ["section", "Section heading", "13 · semibold"], ["meta", "reddit.com · 2 days ago · 386 comments", "12"], ["label", "Tags and counts", "12 · medium"], ["reader", "Reader text, set for long reading.", "17 · Reader font"]];
const designScreen = () => {
  const hues = [[255, "Slate blue", 0.11], [262, "Indigo"], [225, "Blue"], [190, "Teal"], [150, "Green"], [45, "Tomato"], [350, "Raspberry"]];
  const sw = (n, note) => `<div class="swatch"><i style="background:var(${n})"></i><b>${n.replace("--", "")}</b><code>${note}</code></div>`;
  return `<header class="topbar">${U.iconButton({ icon: "arrow-left", label: "Back", "data-act": "go", "data-val": "library", class: "back-phone" })}<h1>Design system</h1>${U.button({ label: "Reset", size: "sm", variant: "ghost", "data-act": "ds-reset" })}</header>
  <div class="ds">
    <section class="ds-sec">
      <p class="t-muted t-sm">Every colour, size, corner and animation in this prototype comes from one file, <b>tokens.css</b>. The look is shadcn/ui's default theme. Move a dial and every screen changes. In the real app these dials are the same lines of code.</p>
      <div class="ds-knob"><label>Accent colour</label><div class="ds-hues"><button class="ds-hue" style="background:oklch(20.5% 0 0)" aria-label="Neutral (shadcn default)" aria-pressed="${KN.hue == null}" data-act="ds-hue" data-val=""></button>${hues.map(([h, n, c]) => `<button class="ds-hue" style="background:oklch(54% ${c ?? knobVal("chroma", "--brand-chroma")} ${h})" aria-label="${n}" title="${n}" aria-pressed="${KN.hue === h}" data-act="ds-hue" data-val="${h}"${c ? ` data-chroma="${c}"` : ""}></button>`).join("")}</div></div>
      <div class="ds-knob"><label for="k-round">Corner roundness <span class="t-faint">${knobVal("round", "--roundness")}</span></label><input id="k-round" type="range" min="0" max="1.6" step="0.1" value="${knobVal("round", "--roundness")}" data-knob="round"></div>
      <div class="ds-knob"><label for="k-density">Spacing (density) <span class="t-faint">${knobVal("density", "--density")}</span></label><input id="k-density" type="range" min="0.6" max="1.2" step="0.05" value="${knobVal("density", "--density")}" data-knob="density"></div>
      <div class="ds-knob"><label for="k-chroma">Accent strength <span class="t-faint">${knobVal("chroma", "--brand-chroma")}</span></label><input id="k-chroma" type="range" min="0.05" max="0.26" step="0.01" value="${knobVal("chroma", "--brand-chroma")}" data-knob="chroma"></div>
      <div class="ds-knob"><label>Light or dark</label>${U.segmented({ name: "theme", value: KN.theme, options: [{ value: "system", label: "Follow phone", icon: "monitor" }, { value: "light", label: "Light", icon: "sun" }, { value: "dark", label: "Dark", icon: "moon" }] })}</div>
    </section>
    <section class="ds-sec"><h2>How it stays central</h2><div class="ds-flow">
      <div>${icon("circle-check")}<span><b>One tokens file.</b> Colours, type, spacing, corners, shadows and motion, for light and dark. Nothing else may contain a raw colour or size.</span></div>
      <div>${icon("circle-check")}<span><b>One component set.</b> Button, chip, tag, row, sheet, toast and so on. Screens are built only from these, so a fix in one place fixes every screen.</span></div>
      <div>${icon("circle-check")}<span><b>Enforced by checks.</b> A lint rule fails any pull request that adds a raw colour or size outside the tokens file, plus a CLAUDE.md rule.</span></div>
      <div>${icon("circle-check")}<span><b>Shared by all three apps.</b> The web app, the Android app and the Vivaldi extension import the same two files.</span></div>
      <div>${icon("circle-check")}<span><b>A living page.</b> This page ships inside the real app too, so you can always see every piece in one place.</span></div>
    </div></section>
    <section class="ds-sec"><h2>Colour roles</h2><div class="ds-grid">${sw("--bg", "page")}${sw("--surface", "cards, sheets")}${sw("--surface-2", "quiet fills")}${sw("--ink", "main text")}${sw("--ink-2", "secondary text")}${sw("--ink-3", "hints, meta")}${sw("--line-strong", "borders")}${sw("--accent", "actions, selection")}${sw("--accent-soft", "selected fill")}${sw("--ai", "anything AI suggested")}${sw("--success", "done, saved")}${sw("--danger", "delete, overdue")}${sw("--source-reddit", "subreddit names")}</div></section>
    <section class="ds-sec"><h2>Type</h2>
      <div class="ds-fonts"><div class="ds-font" style="font-family:var(--font-sans)"><b>Hanken Grotesk · the whole UI</b><span>Ag 0123 · Dialing in light roasts</span></div><div class="ds-font" style="font-family:var(--font-display)"><b>Literata · titles, headings and Reader</b><span>Library · Two weeks in Japan by train</span></div></div>
      <div class="ds-types">${DS_TYPES.map(([t, l, d]) => `<div class="ds-type"><code>${t}</code><span style="font:var(--type-${t})">${l}</span><small>${d}</small></div>`).join("")}</div>
    </section>
    <section class="ds-sec"><h2>Empty states</h2><p class="t-muted t-sm">Our own drawings: the icons' 1.5px grey line, a quiet fill and one muted accent. No outside library.</p><div class="ds-ills">${[["inbox", "Inbox is clear", "Every bookmark has a category."], ["search", "Nothing matches “levian”", "Try fewer words. Typos are fine."], ["review", "All reviewed", "New suggestions show up here as bookmarks get processed."], ["trash", "Trash is empty", "Deleted bookmarks wait here until you empty it."], ["offline", "You're offline", "Saves wait on this phone and sync when you're back."]].map(([ill, title, text]) => U.empty({ ill, title, text })).join("")}</div></section>
    <section class="ds-sec"><h2>Spacing (4px grid)</h2>${[1, 2, 3, 4, 6, 8, 12].map((n) => `<div class="row-x"><code class="ds-code">space-${n}</code><div class="ds-bar" style="width:var(--space-${n})"></div></div>`).join("")}</section>
    <section class="ds-sec"><h2>Corners and shadows</h2><div class="ds-grid">${["xs", "sm", "md", "lg", "xl"].map((r) => `<div class="swatch"><div class="ds-radius" style="border-radius:var(--radius-${r})"></div><code>radius-${r}</code></div>`).join("")}${[1, 2, 3].map((s) => `<div class="swatch"><div class="ds-shadow" style="box-shadow:var(--shadow-${s})"></div><code>shadow-${s}</code></div>`).join("")}</div></section>
    <section class="ds-sec"><h2>Motion</h2><div class="cluster">${U.button({ label: "Tap feedback 80 ms", size: "sm" })}${U.button({ label: "Show a sheet", size: "sm", "data-act": "remind", "data-id": "levain" })}${U.button({ label: "Show undo bar", size: "sm", "data-act": "ds-toast" })}</div><p class="t-sm t-faint">Fast: 140 ms. Normal: 220 ms. Sheets: 320 ms. All motion turns off when the phone's "reduce motion" setting is on.</p></section>
    <section class="ds-sec"><h2>Components</h2>
      <div class="cluster">${U.button({ label: "Save", variant: "primary" })}${U.button({ label: "Secondary" })}${U.button({ label: "Ghost", variant: "ghost" })}${U.button({ label: "Delete", variant: "danger", icon: "trash-2" })}${U.button({ label: "Delete forever", variant: "danger-solid" })}</div>
      <div class="cluster">${U.chip({ label: "Bread", icon: "wheat", selected: true })}${U.chip({ label: "Coffee", icon: "coffee" })}${U.chip({ label: "Fermentation", icon: "sparkles", kind: "new" })}${U.chip({ label: "Reddit", icon: "message-square", kind: "filter", remove: true, count: 9 })}</div>
      <div class="cluster">${U.tag({ name: "to-try" })}${U.tag({ name: "tutorial", ai: true, removable: true })}${U.status({ kind: "info", label: "Getting details" })}${U.status({ kind: "warn", label: "Needs details", ic: "circle-alert" })}<span class="badge">3</span></div>
      ${U.searchField({ id: "ds-search", value: "", placeholder: "Search field" })}
      <div class="row-x">${U.toggle({ id: "ds-t", checked: true, label: "Example switch" })}<span class="t-sm">Switch</span></div>
      <div class="card card-bare">${bmRow({ b: bm("levain"), m: null })}</div>
      ${U.aiNote("AI note: used wherever AI explains a suggestion.")}
    </section>
  </div>`;
};

/* Save flow over another app (Android share sheet) */
const saveScreen = (mode) => `<div class="host">
    <div class="host-bar">${icon("arrow-left")}<span>Another app (sample)</span><span class="spacer"></span>${icon("more-vertical")}</div>
    ${mode === "text" || mode === "textlink" ? `<div class="host-post card stack-sm"><span class="t-xs t-faint">Message from a friend</span><p class="t-body">${esc(mode === "text" ? SHARED_TEXT : SHARED_LINK_TEXT)}</p><div class="cluster">${U.button({ label: "Share", icon: "share-2", size: "sm", "data-act": "share", "data-mode": mode })}</div></div>
    <div class="host-note" id="host-note">${mode === "text" ? "Some text with no link in it. Tap <b>Share</b> to keep it as a note." : "Text with a link inside. Tap <b>Share</b> to save the link."}</div>` : `<div class="host-post card stack-sm">
      <span class="t-xs t-faint">r/Sourdough · u/crumb_shot</span>
      <b>My levain keeps dying after day 4. What am I doing wrong?</b>
      <div class="ph thumb c2 thumb-lg">${icon("wheat")}</div>
      <div class="cluster">${U.button({ label: "Share", icon: "share-2", size: "sm", "data-act": "share", "data-mode": mode })}</div>
    </div>
    <div class="host-note" id="host-note">${mode === "dup" ? "You saved this post before. Tap <b>Share</b> to see what happens." : "You're reading a post in another app. Tap <b>Share</b> to save it."}</div>`}
  </div>`;

const extensionScreen = () => `<div class="browser">
    <div class="browser-bar">${icon("arrow-left")}${icon("rotate-ccw")}<span class="browser-url">reddit.com/r/espresso/comments/dialing_in_light_roasts</span>${U.iconButton({ icon: "bookmark-plus", label: "Save page", class: "ext-btn", "data-act": "noop" })}</div>
    <div class="browser-page"><b class="t-h3">Dialing in light roasts: the guide that finally made sense to me</b>${[90, 100, 70, 95, 60, 85, 40].map((w) => `<div class="ph" style="width:${w}%"></div>`).join("")}</div>
    <div class="popup" id="popup">
      <div class="saved-line">${icon("circle-check")}Saved<span class="spacer"></span><span class="t-xs t-faint" id="ext-cm">Reading comments from this tab…</span></div>
      <div class="save-item">${U.thumb(bm("espresso"))}<div class="stack-tight"><b class="t-sm">${esc(bm("espresso").title)}</b><span class="t-xs t-faint">r/espresso</span></div></div>
      <button class="banner" data-act="open" data-id="espresso">${icon("history")}<span><b>Already saved</b> · first on ${fmtD(bm("espresso").saved)} · saved ${bm("espresso").saves.length} time${bm("espresso").saves.length > 1 ? "s" : ""}</span>${icon("chevron-right")}</button>
      ${cpHtml()}
      <input class="input" placeholder="What caught your eye? Added to the note." aria-label="What caught your eye?">
      <div class="cluster">${U.button({ label: "Remind me", icon: "bell", size: "sm", variant: "ghost", "data-act": "remind", "data-id": "espresso" })}<span class="spacer"></span>${U.button({ label: "Done", variant: "primary", size: "sm", "data-act": "noop-toast", "data-msg": "Saved again · the popup closes" })}</div>
    </div>
  </div>
  <p class="pad t-sm t-muted">Vivaldi extension popup. The dot on the toolbar button means this page is already saved. On Reddit the extension reads the comments straight from the open tab, which is the most reliable route.</p>`;

/* Sign-in: email magic link */
const signinScreen = () => `<div class="signin">
  <div class="side-brand signin-brand"><i>${icon("bookmark")}</i>Shoebox</div>
  ${S.sent ? `<div class="stack">${icon("mail-check")}<h1 class="t-title">Check your email</h1><p class="t-muted">We sent a sign-in link to <b>${esc(S.sent)}</b>. Open it on this device and you're in. You stay signed in after that.</p>${U.button({ label: "Use a different email", variant: "ghost", "data-act": "signin-reset" })}${U.button({ label: "Open the link (prototype)", icon: "log-in", variant: "primary", "data-act": "go", "data-val": "library" })}</div>`
  : `<div class="stack"><h1 class="t-title">Sign in</h1><p class="t-muted">No password. We email you a link, and you tap it.</p><div class="field"><label class="t-label" for="email">Email</label><input class="input" id="email" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com"></div>${U.button({ label: "Email me a sign-in link", icon: "mail", variant: "primary", block: true, "data-act": "send-link" })}</div>`}
</div>`;


/* ------------------------------------------------------------------ */
/* Trash (spec 4.5) and First run / Get started card (spec 1c)         */
/* ------------------------------------------------------------------ */
const H = 3.6e6, DAY = 864e5;
S.trash = [
  { id: "t1", kind: "bm", type: "article", title: "The best budget espresso grinders, tested", site: "brewguide.example", cover: "c3", from: "Coffee", at: D.now - 2 * H },
  { id: "t2", kind: "cat", title: "Flat hunting", icon: "house", subs: 2, at: D.now - 1 * DAY },
  { id: "t3", kind: "bm", type: "reddit", title: "Is a 10GbE switch worth it for a small home lab?", site: "r/homelab", cover: "c4", from: "Networking", at: D.now - 3 * DAY },
  { id: "t4", kind: "bm", type: "note", title: "Saturday market list", site: "Note", cover: "c2", at: D.now - 12 * DAY },
  { id: "t5", kind: "bm", type: "image", title: "Screenshot_2026-10-02-18-41.png", site: "Photo", cover: "c5", from: "Japan", at: D.now - 40 * DAY },
];
const delAgo = (t) => { const h = Math.round((D.now - t) / H); return h < 1 ? "just now" : h < 24 ? `${h} h ago` : ago(t).replace(/^1 months/, "1 month"); };
const trashRow = (t) => `<div class="trash-row">
    ${t.kind === "cat" ? `<div class="thumb thumb-cat" aria-hidden="true">${icon(t.icon || "folder")}</div>` : U.thumb(t)}
    <span class="bm-body">
      <span class="bm-title">${esc(t.title)}</span>
      <span class="bm-meta">${t.kind === "cat" ? `<span class="src">${icon("folder")}Category${t.subs ? ` and ${t.subs} subcategories` : ""}</span>` : `<span class="src">${U.favicon(t)}${esc(t.site)}</span>`}${t.from ? `<span>from ${esc(t.from)}</span>` : ""}<span>deleted ${delAgo(t.at)}</span></span>
    </span>
    <span class="trash-acts">${U.button({ label: "Restore", icon: "undo-2", size: "sm", "data-act": "trash-restore", "data-id": t.id })}${U.iconButton({ icon: "ellipsis", label: "More", "data-act": "trash-menu", "data-id": t.id })}</span>
  </div>`;
const trashScreen = () => {
  const items = [...S.trash].sort((a, b) => b.at - a.at);
  return `<header class="topbar">${U.iconButton({ icon: "arrow-left", label: "Back", "data-act": "go", "data-val": "library", class: "back-phone" })}<h1>Trash</h1>${items.length ? U.button({ label: "Empty Trash", size: "sm", variant: "danger", "data-act": "trash-empty" }) : ""}</header>
    ${items.length ? `<div class="lib-count"><span>${items.length} item${items.length === 1 ? "" : "s"}, newest first</span>${U.infoTip("Deleted bookmarks and categories stay here until you empty Trash or delete them one by one. Nothing is removed automatically. Restoring a category brings back its subcategories.")}</div><div class="list">${items.map(trashRow).join("")}</div>`
      : U.empty({ ill: "trash", title: "Trash is empty", text: "Deleted bookmarks wait here until you empty it." })}`;
};

/* Get started card: shown on an empty Library after the first sign-in. Phone and desktop list different steps. */
S.gs = { open: true, done: new Set() };
const GS_STEPS = () => [
  { id: "import", ic: "droplet", label: "Import from Raindrop", sub: "Bring in your bookmarks and categories", btn: "Start", act: "go", val: "import" },
  { id: "ext", ic: "chrome", label: "Install the Vivaldi extension", sub: "Save any page from the toolbar", btn: "Show steps", act: "gs-ext" },
  isDesk() ? { id: "android", ic: "smartphone", label: "Install the Android app", sub: "Save from any app's share menu", btn: "Show steps", act: "gs-android" }
           : { id: "battery", ic: "battery-full", label: "Set battery use to Unrestricted", sub: "So the phone never puts Shoebox to sleep", btn: "Open setting", act: "gs-battery" },
];
const getStarted = () => {
  if (!S.gs.open) return "";
  const steps = GS_STEPS(), done = steps.filter((x) => S.gs.done.has(x.id)).length;
  return `<section class="card gs-card" aria-label="Get started">
    <div class="gs-head"><h2 class="t-h3">Get started</h2><span class="t-xs t-faint gs-n">${done} of ${steps.length} done</span><span class="spacer"></span>${U.iconButton({ icon: "x", label: "Hide Get started", "data-act": "gs-hide", class: "icon-btn-xs" })}</div>
    ${steps.map((x) => { const ok = S.gs.done.has(x.id); return `<div class="set-row has-sub gs-row${ok ? " is-done" : ""}"><span class="gs-tick" aria-hidden="true">${ok ? icon("check") : icon(x.ic)}</span><span class="stack-tight spacer"><span>${x.label}${x.tip ? U.infoTip(x.tip) : ""}</span><span class="t-xs t-faint">${ok ? "Done" : x.sub}</span></span>${ok ? "" : U.button({ label: x.btn, size: "sm", "data-act": x.act, "data-val": x.val, "data-id": x.id })}</div>`; }).join("")}
  </section>`;
};
const extSteps = () => `<ol class="gs-steps">
    <li><span>Download the extension and unzip it into a folder you'll keep.</span>${U.button({ label: "Download", icon: "download", size: "sm", "data-act": "noop-toast", "data-msg": "shoebox-extension.zip downloaded" })}</li>
    <li><span>In Vivaldi, open <code>vivaldi://extensions</code> and switch on <b>Developer mode</b> (top right).</span>${U.button({ label: "Copy address", icon: "copy", size: "sm", variant: "ghost", "data-act": "noop-toast", "data-msg": "Copied vivaldi://extensions" })}</li>
    <li><span>Click <b>Load unpacked</b> and pick the unzipped folder.</span></li>
    <li><span>Pin the Shoebox button to the toolbar, click it once and sign in with the same email.</span></li>
  </ol>`;
const androidSteps = () => `<div class="gs-qr">${icon("qr-code")}<span class="t-sm t-muted">Scan with your phone's camera, or open the link on your phone.</span></div>
  <ol class="gs-steps">
    <li><span>Download the app on your phone.</span>${U.button({ label: "Copy link", icon: "copy", size: "sm", variant: "ghost", "data-act": "noop-toast", "data-msg": "Download link copied" })}</li>
    <li><span>When Android asks, allow your browser to install apps.</span></li>
    <li><span>Open Shoebox and sign in with the same email.</span></li>
    <li><span>Tap <b>Open setting</b> on the Get started card and set battery use to Unrestricted.</span></li>
  </ol>`;


/* First run: the empty Library right after the first sign-in, with the Get started card on top. */
const firstRunScreen = () => `<header class="lib-head">
    <div class="lib-title"><h1>Library</h1></div>
    ${U.searchField({ id: "q-first", value: "", placeholder: "Search, or try r/paris, #to-try, 2024", kbd: isDesk() ? "/" : "" })}
  </header>
  <div class="pad gs-wrap">${getStarted()}</div>
  ${U.empty({ ill: "inbox", title: "Nothing saved yet", text: isDesk() ? "Press New, or save a page with the Vivaldi extension." : "Share a link to Shoebox from any app, or tap +." })}
  <button class="fab" data-act="new-item" aria-label="New: save a link or write a note">${icon("plus")}</button>`;


/* Settings sample state: signed-in devices, background jobs and free-plan usage (spec 9) */
S.devices = [
  { id: "d1", ic: "monitor", name: "Vivaldi on Windows", seen: "Active now", here: true },
  { id: "d2", ic: "smartphone", name: "foldable Android phone", seen: "Active 5 min ago" },
  { id: "d3", ic: "puzzle", name: "Vivaldi extension", seen: "Active today" },
];
S.jobs = { waiting: 3, snapLeft: 412, snapRunning: false, failed: [
  { id: "j1", what: "Get comments: “Is a 10GbE switch worth it…”", why: "Reddit didn't answer", when: "2 h ago" },
  { id: "j2", what: "Get details: shop.example/grinder", why: "The site blocked us", when: "yesterday" },
] };
const GB = (x) => `${x.toLocaleString("en-GB", { maximumFractionDigits: 1 })} GB`, MB = (x) => `${Math.round(x)} MB`;
S.usage = [
  { ic: "database", label: "Database", used: 182, max: 500, fmt: MB, sub: "Bookmarks, notes, comments and search" },
  { ic: "hard-drive", label: "File storage", used: 8.3, max: 10, fmt: GB, sub: "Snapshots, pictures and files" },
  { ic: "sparkles", label: "AI today", used: 310, max: 1500, fmt: (x) => x.toLocaleString("en-GB"), sub: "Requests on the free Gemini plan. Resets at 09:00." },
];


/* Note edited on two devices before they synced (spec 1, Sync and offline): both texts are kept in the note, each under a small grey stamp. No banner. */
(() => { const e = S.bms.find((b) => b.id === "espresso"); if (!e) return;
  const v = [["Phone", "Today 08:12, offline", ["Grind finer, ratio 1:2.5, 94°C.", "New beans: try 93°C and a longer pre-infusion."]], ["Desktop", "Today 09:40", ["Grind finer, ratio 1:2.5, 94°C.", "Pre-infuse 8 s. Basket: 18 g."]]];
  e.noteHtml = v.map(([d, t, ls]) => `<p class="note-stamp">${d} · ${t}</p>${ls.map((l) => `<p>${esc(l)}</p>`).join("")}`).join(""); })();

/* Settings and Import screens */
const SRC = {
  raindrop: { name: "Raindrop", file: "raindrop-export.csv", rows: 9124, fresh: 8960, merged: 142, skipped: 22, ic: "droplet" },
  lifefeed: { name: "LifeFeed", file: "lifefeed-export.json", rows: 42, fresh: 30, merged: 12, skipped: 0, ic: "rss" },
  account: { name: "Account file", file: "bookmarks-account-2026-12-13.zip", rows: 9311, fresh: 9311, merged: 0, skipped: 0, ic: "package" },
};
const n = (x) => x.toLocaleString("en-GB");
const steps = (at) => `<ol class="steps">${["Choose file", "Dry run", "Staging", "Spot-check", "Live"].map((l, i) => `<li class="${i < at ? "is-done" : i === at ? "is-now" : ""}"><i>${i < at ? icon("check") : i + 1}</i><span>${l}</span></li>`).join("")}</ol>`;
const importScreen = () => {
  const im = S.imp, s = SRC[im.src];
  const head = `<header class="topbar">${U.iconButton({ icon: "arrow-left", label: "Back", "data-act": "go", "data-val": "settings" })}<h1>Import</h1></header>`;
  let body = "";
  if (im.step === 0) {
    body = `<p class="t-sm t-muted">Nothing is written until you've seen a dry run. Every import can be undone later in one tap.</p>
      ${Object.entries(SRC).map(([k, v]) => `<button class="src-card" data-act="imp-src" data-val="${k}"><span class="ci">${icon(v.ic)}</span><span class="stack-tight spacer"><b>${v.name}</b><span class="t-xs t-faint">${{ raindrop: "CSV export (HTML also works)", lifefeed: "JSON export", account: "A full export from any copy of this app" }[k]}</span></span>${icon("chevron-right")}</button>`).join("")}`;
  } else if (im.step === 1) {
    const sum = s.fresh + s.merged + s.skipped;
    body = `<div class="stat-head">${icon("file-check")}<div class="stack-tight"><b>Dry run of ${esc(s.file)}</b><span class="t-xs t-faint">Nothing has been written yet</span></div></div>
      <p class="t-h3">${n(s.rows)} found: ${n(s.fresh)} new, ${n(s.merged)} already saved${s.skipped ? `, ${n(s.skipped)} skipped` : ""}</p>
      <div class="bars">${[["New", s.fresh, "accent"], ["Already saved (merged: dates, categories, notes added)", s.merged, "ok"], ["Skipped, with a reason", s.skipped, "warn"]].map(([l, v, k]) => `<div class="bar-row"><span class="t-sm">${l}</span><b>${n(v)}</b><div class="bar"><i class="bar-${k}" style="width:${Math.max(v ? 1 : 0, (v / s.rows) * 100)}%"></i></div></div>`).join("")}</div>
      <div class="capture">${icon(sum === s.rows ? "circle-check" : "circle-alert")}<span>${n(s.fresh)} + ${n(s.merged)} + ${n(s.skipped)} = ${n(sum)}, matching the ${n(s.rows)} rows in the file.</span></div>
      ${s.skipped ? `<section class="stack-sm"><h3 class="t-label">Problems found</h3><div class="list">${[["14 rows have no link", "link-2-off"], ["5 rows have an unreadable date (kept, using the file date)", "calendar-x"], ["3 rows are the same link twice in the file", "copy"]].map(([t, ic]) => `<div class="hist-row">${icon(ic)}<span class="spacer">${t}</span></div>`).join("")}</div>${U.button({ label: "Copy the skipped list", icon: "copy", size: "sm", variant: "ghost", "data-act": "noop-toast", "data-msg": "Copied 22 rows with reasons" })}</section>` : ""}
      ${im.src === "raindrop" ? `<section class="stack-sm"><h3 class="t-label">Count check per collection</h3><div class="list">${[["Cooking › Bread", 412, 412], ["Home lab", 288, 288], ["Travel › Japan", 96, 96], ["Unsorted (goes to Inbox)", 1730, 1730]].map(([c, a, b]) => `<div class="hist-row">${icon("circle-check")}<span class="spacer">${c}</span><span class="t-xs t-faint">${a} in file · ${b} after</span></div>`).join("")}</div></section>` : ""}`;
    body += `<div class="cluster">${U.button({ label: im.src === "lifefeed" ? "Import 42" : "Import to staging first", icon: "upload", variant: "primary", "data-act": "imp-go" })}${U.button({ label: "Cancel", variant: "ghost", "data-act": "imp-reset" })}</div>`;
  } else if (im.step === 2) {
    const st = [["Bookmarks and categories", 100], ["Notes, tags and highlights", 100], ["AI category and icon suggestions", 46], ["Snapshots", 8], ["Reddit comments", -1]];
    body = `<p class="t-sm t-muted">Running in the cloud on the staging copy. Your phone and computer can be off. You'll get a notification as each stage finishes.</p>
      <div class="bars">${st.map(([l, p]) => `<div class="bar-row"><span class="t-sm">${l}</span><b class="t-xs">${p < 0 ? "Waiting" : p === 100 ? "Done" : p + "%"}</b><div class="bar"><i class="bar-${p === 100 ? "ok" : "accent"}" style="width:${Math.max(p, 0)}%"></i></div>${p < 0 ? `<span class="t-xs t-faint">Reddit blocks servers, so these are fetched later from your phone or Vivaldi.</span>` : ""}</div>`).join("")}</div>
      ${U.button({ label: "Bookmarks are in: spot-check now", icon: "list-checks", variant: "primary", "data-act": "imp-next" })}`;
  } else if (im.step === 3) {
    const sample = [["Quiet cafés in Belleville where you can work for a few hours?", "Paris", "2024-03-02", "paris"], ["Dialing in light roasts: the guide that finally made sense to me", "Coffee", "2025-01-08", "coffee"], ["Merino base layers that actually last", "Buy later", "2025-10-14", "buy"]];
    body = `<p class="t-sm t-muted">20 random items from staging, each next to its original row in the file. Showing 3 of 20.</p>
      ${sample.map(([t, c, d, id]) => `<div class="spot"><div class="spot-col"><span class="t-xs t-faint">Imported</span><b class="t-sm">${esc(t)}</b><span class="cat">${U.catGlyph(cat(id))}${esc(c)}</span><span class="t-xs t-faint">Saved ${d}</span></div><div class="spot-col spot-raw"><span class="t-xs t-faint">Original row</span><code>${esc(`"${t}",${c},${d}T09:14:00Z,…`)}</code></div></div>`).join("")}
      <div class="cluster">${U.button({ label: "Looks right: import to live", icon: "check", variant: "primary", "data-act": "imp-next" })}${U.button({ label: "Something's wrong", variant: "ghost", "data-act": "noop-toast", "data-msg": "Opens a short form; the live import waits" })}</div>
      <p class="t-xs t-faint">A fresh backup is taken just before the live import.</p>`;
  } else {
    body = `${U.empty({ ic: "party-popper", title: `${s.name} import finished`, text: `${n(s.fresh)} new, ${n(s.merged)} merged, ${n(s.skipped)} skipped. AI suggestions keep arriving in Review over the next day.` })}
      <div class="cluster">${U.button({ label: "Open the library", icon: "library", variant: "primary", "data-act": "go", "data-val": "library" })}${U.button({ label: "Undo this import", icon: "undo-2", variant: "danger", "data-act": "imp-undo" })}</div>`;
  }
  return head + `<div class="pad stack-lg">${im.step ? steps(im.step) : ""}${body}</div>`;
};
const settingsScreen = () => {
  const row = (ic, label, right, sub) => `<div class="set-row${sub ? " has-sub" : ""}">${icon(ic)}<span class="stack-tight spacer"><span>${label}</span>${sub ? `<span class="t-xs t-faint">${sub}</span>` : ""}</span>${right}</div>`;
  const sec = (t, rows) => `<section class="stack-sm"><h2 class="t-label sec-label">${t}</h2><div class="card set-card">${rows.join("")}</div></section>`;
  return `<header class="topbar">${U.iconButton({ icon: "arrow-left", label: "Back", "data-act": "go", "data-val": "library", class: "back-phone" })}<h1>Settings</h1></header>
  <div class="pad stack-lg">
    ${sec("Account", [
      row("mail", "Email", `<span class="t-sm t-muted">you@example.com</span>`),
      row("globe", "Time zone", `<button class="btn btn-ghost btn-sm" data-act="noop-toast" data-msg="Opens a searchable list of time zones">Europe/Paris${icon("chevron-down")}</button>`, "Used for reminders, the morning push and the digest"),
      ...S.devices.map((d) => row(d.ic, d.name, d.here ? U.button({ label: "Sign out", size: "sm", "data-act": "go", "data-val": "signin" }) : U.button({ label: "Sign out", size: "sm", variant: "ghost", "data-act": "dev-out", "data-id": d.id }), d.here ? `This device · ${d.seen}` : d.seen)),
      row("package", "Export everything", U.button({ label: "Export", size: "sm", "data-act": "noop-toast", "data-msg": "Builds one file with all bookmarks, notes, history and snapshots" }), "One file you can load into any copy of the app")])}
    ${sec("Get started", [row("list-checks", "Get started card", U.button({ label: "Show", size: "sm", "data-act": "gs-show" }), "Import, extension and phone setup steps")])}
    ${sec("Import", [row("upload", "Import bookmarks", U.button({ label: "Start", size: "sm", "data-act": "go", "data-val": "import" }), "Raindrop, LifeFeed or an account file"), row("history", "Raindrop CSV · 13 Dec", U.button({ label: "Undo this import", size: "sm", variant: "ghost", "data-act": "imp-undo" }), "8,960 new · 142 merged · 22 skipped")])}
    ${sec("AI", [`<div class="set-row">${icon("sparkles")}<span class="spacer">Provider</span></div>${U.segmented({ name: "ai", value: S.ai || "gemini", options: [{ value: "gemini", label: "Gemini (free)" }, { value: "claude", label: "Claude" }] })}`, `<div class="field set-pad"><label class="t-label" for="aikey">Your AI key</label><input class="input" id="aikey" type="password" value="sk-example-key-0000" autocomplete="off"><span class="t-xs t-faint">Stored for your account only. Each person can bring their own.</span></div>`])}
    ${sec("Reddit", [row("message-square", "Comments to save per thread", `<input class="input input-num" type="number" value="1000" step="100" min="100" aria-label="Comment cap">`, "Hidden replies are opened up to this cap")])}
    ${sec("Rediscover", [row("sparkles", "Items per day", `<div class="stepper">${U.iconButton({ icon: "minus", label: "Fewer", "data-act": "rd-count", "data-val": "-1" })}<b>${S.rdCount}</b>${U.iconButton({ icon: "plus", label: "More", "data-act": "rd-count", "data-val": "1" })}</div>`)])}
    ${sec("Reminder times", [row("moon", "Tonight", `<input class="input input-time" type="time" value="20:00" aria-label="Tonight time">`), row("sun", "Tomorrow", `<input class="input input-time" type="time" value="09:00" aria-label="Tomorrow time">`), row("calendar", "This weekend", `<span class="t-sm">Sat</span><input class="input input-time" type="time" value="10:00" aria-label="Weekend time">`), row("calendar-clock", "Next week", `<span class="t-sm">Mon</span><input class="input input-time" type="time" value="09:00" aria-label="Next week time">`)])}
    ${sec("Notifications", [row("sun", "Morning Rediscover", `<input class="input input-time" type="time" value="08:00" aria-label="Morning time">${U.toggle({ id: "s-morning", checked: false, label: "Morning Rediscover" })}`, "One item each morning. Off by default."), row("bell-ring", "Weekly digest", `<span class="t-sm">Sun</span><input class="input input-time" type="time" value="18:00" aria-label="Digest time">${U.toggle({ id: "s-digest", checked: false, label: "Weekly digest" })}`, "A push notification")])}
    ${sec("Library health", [row("link-2-off", "Dead link check", U.segmented({ name: "strict", value: S.strict || "3", options: [{ value: "2", label: "2" }, { value: "3", label: "3" }, { value: "5", label: "5" }] }), "Failures in a row before a link counts as dead"), row("trash-2", "Trash", U.button({ label: "Open", size: "sm", "data-act": "go", "data-val": "trash" }), "Kept until you empty it. Never emptied automatically.")])}
    ${sec("Background work", [
      row("loader", "Waiting", `<span class="t-sm t-muted">${S.jobs.waiting}</span>`, "Details, comments and tags still being fetched"),
      ...(S.jobs.failed.length > 3 ? [row("circle-alert", `${S.jobs.failed.length} failed jobs`, U.button({ label: "Retry all", icon: "rotate-ccw", size: "sm", "data-act": "job-retry-all" }), "Newest 3 below")] : []),
      ...S.jobs.failed.slice(0, 3).map((f) => row("circle-alert", f.what, U.button({ label: "Retry", icon: "rotate-ccw", size: "sm", "data-act": "job-retry", "data-id": f.id }), `${esc(f.why)} · ${esc(f.when)}`)),
      row("camera", `Snapshots ${U.infoTip("New saves get a saved copy in batches every few hours, to stay within the free limits. Run next batch starts one now.")}`, S.jobs.snapRunning ? U.status({ kind: "info", label: "Running" }) : U.button({ label: "Run next batch", size: "sm", "data-act": "snap-run" }), `${n(S.jobs.snapLeft)} bookmarks still need a snapshot`),
      row("shield-check", "Last nightly backup", `<span class="status status-ok">${icon("check")}Today 03:00</span>`, "30 kept"),
      row("rotate-ccw", `Monthly restore test ${U.infoTip("Once a month the latest backup is restored into a test copy, to prove it works.")}`, `<span class="status status-ok">${icon("check")}1 Dec</span>`),
      row("download", "Back up now", U.button({ label: "Back up", size: "sm", "data-act": "noop-toast", "data-msg": "Backup started" }))])}
    ${sec(`Usage ${U.infoTip("Shoebox runs on free plans. You get a notice in the app when anything reaches 80%.")}`, S.usage.map((u) => { const pct = Math.round((u.used / u.max) * 100); return `<div class="set-row has-sub use-row">${icon(u.ic)}<span class="stack-tight spacer"><span class="use-top"><span>${u.label}</span><span class="t-sm ${pct >= 80 ? "t-warn" : "t-muted"}">${u.fmt(u.used)} of ${u.fmt(u.max)}</span></span><span class="meter${pct >= 80 ? " is-warn" : ""}" role="meter" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${u.label} ${pct}%"><i style="width:${pct}%"></i></span><span class="t-xs t-faint">${u.sub}</span></span></div>`; }))}
    ${U.button({ label: "Design system", icon: "palette", variant: "ghost", "data-act": "go", "data-val": "design" })}
  </div>`;
};

/* ------------------------------------------------------------------ */
/* Insights (made-up data in insights-data.js)                         */
/* Every number, bar, cell and row can be tapped: it either zooms the  */
/* whole screen into a category or time span, or opens the matching    */
/* bookmarks in the library list.                                      */
/* ------------------------------------------------------------------ */
const I = window.INSIGHTS;
const IS = { tab: "interests", range: "12m", custom: null, scope: null, compare: true /* always on: the owner removed the switch */, sel: null, src: "subs" };
let drill = null; /* { label, list, shown }: the library shows bookmarks picked on Insights */
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], DAYS_L = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const mLabel = (m) => `${MON[I.mo(m)]} ${I.y(m)}`;
const RANGES = { "12m": [I.MONTHS - 12, I.MONTHS - 1], "3y": [I.MONTHS - 36, I.MONTHS - 1], all: [0, I.MONTHS - 1] };
const insRange = () => IS.custom || { from: RANGES[IS.range][0], to: RANGES[IS.range][1] };
const prevOf = (r) => { const len = r.to - r.from + 1; return r.from - len >= 0 ? { from: r.from - len, to: r.from - 1 } : null; };
const spanText = (r) => (r.from === 0 && r.to === I.MONTHS - 1 ? "all time" : r.from === r.to ? mLabel(r.from) : I.mo(r.from) === 0 && I.mo(r.to) === 11 && I.y(r.from) === I.y(r.to) ? String(I.y(r.from)) : `${MON[I.mo(r.from)]}${I.y(r.from) === I.y(r.to) ? "" : " " + I.y(r.from)} – ${mLabel(r.to)}`);
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const delta = (cur, prev) => { if (prev == null || !prev) return ""; const d = Math.round(((cur - prev) / prev) * 100); return `<span class="ins-delta ${d > 0 ? "is-up" : d < 0 ? "is-down" : ""}">${icon(d >= 0 ? "trending-up" : "trending-down")}${d > 0 ? "+" : ""}${d}%</span>`; };

/* Scope: which category the screen is zoomed into (null = everything) */
const scopeMemo = {};
const scopeSet = () => (IS.scope ? (scopeMemo[IS.scope] ||= new Set(I.subtree(IS.scope))) : null);
const childMemo = {};
const childMap = () => {
  const key = IS.scope || "*";
  if (childMemo[key]) return childMemo[key];
  const map = {};
  if (!IS.scope) S.cats.forEach((c) => (map[c.id] = I.topOf(c.id)));
  else { map[IS.scope] = IS.scope; I.kidsOf(IS.scope).forEach((k) => I.subtree(k.id).forEach((id) => (map[id] = k.id))); }
  return (childMemo[key] = map);
};
const keyOf = (x) => childMap()[x.cat];
const keyName = (k) => (k === IS.scope ? `${cat(k).name}, not in a sub-category` : cat(k)?.name || k);
const recsIn = (r, more) => { const ss = scopeSet(); return I.recs.filter((x) => x.m >= r.from && x.m <= r.to && (!ss || ss.has(x.cat)) && (!more || more(x))); };
const recsAll = (more) => { const ss = scopeSet(); return I.recs.filter((x) => (!ss || ss.has(x.cat)) && (!more || more(x))); };
const countBy = (list, f) => { const o = {}; for (const x of list) { const k = f(x); if (k != null) o[k] = (o[k] || 0) + 1; } return o; };
const ranked = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]);

/* Colours follow the category, not its rank: a category keeps its colour when the range changes */
const SERIES = 6; /* categories shown by name; the rest is grey "Other" */
const colourMemo = {};
const colourOf = (keys) => {
  const id = (IS.scope || "*");
  const order = (colourMemo[id] ||= ranked(countBy(recsAll(), keyOf)).map(([k]) => k));
  const out = {}, used = new Set();
  keys.forEach((k) => { const i = order.indexOf(k); if (i > -1 && i < SERIES) { out[k] = i + 1; used.add(i + 1); } });
  keys.forEach((k) => { if (!out[k]) { for (let s = 1; s <= SERIES; s++) if (!used.has(s)) { out[k] = s; used.add(s); break; } } });
  return out;
};

/* Drill down: open the matching bookmarks in the library list */
const openDrill = (label, list) => { drill = { label, list: [...list].sort((a, b) => b.m - a.m || b.hour - a.hour), shown: 40 }; S.q = ""; S.select = false; go("library"); };
const insDrills = {};
let dn = 0;
const dAttr = (label, list) => { const id = "d" + ++dn; insDrills[id] = [label, list]; return `data-act="ins-drill" data-d="${id}"`; };
const scopeLabel = () => (IS.scope ? cat(IS.scope).name + " · " : "");

/* A stacked bar chart, used for the interest timeline and the content mix */
const buckets = (r) => { const len = r.to - r.from + 1, g = len <= 18 ? 1 : 3, out = []; for (let m = r.from; m <= r.to; m += g) out.push({ from: m, to: Math.min(r.to, m + g - 1), g }); return out; };
const bLabel = (b, i) => (b.g === 1 ? (I.mo(b.from) === 0 && i > 0 ? `’${String(I.y(b.from)).slice(2)}` : MON[I.mo(b.from)]) : I.mo(b.from) < 3 || i === 0 ? `’${String(I.y(b.from)).slice(2)}` : "");
const bShow = (b, i, all) => (b.g === 1 ? all.length <= 12 || i % 2 === 0 : I.mo(b.from) < 3 || i === 0);
const bName = (b) => (b.g === 1 ? mLabel(b.from) : `${MON[I.mo(b.from)]}–${MON[I.mo(b.to)]} ${I.y(b.from)}`);
const stackChart = ({ id, list, keyFn, keys, nameFn, colours, share, prev, zoomable }) => {
  const r = insRange(), bs = buckets(r);
  const grid = bs.map((b) => { const o = { _t: 0 }; for (const x of list) if (x.m >= b.from && x.m <= b.to) { const k = keys.includes(keyFn(x)) ? keyFn(x) : "other"; o[k] = (o[k] || 0) + 1; o._t++; } return o; });
  const prevT = prev ? buckets(prev).map((b) => prev._list.filter((x) => x.m >= b.from && x.m <= b.to).length) : null;
  const max = share ? 1 : Math.max(1, ...grid.map((g) => g._t), ...(prevT || [0]));
  const nice = share ? 1 : (() => { const p = Math.pow(10, Math.floor(Math.log10(max))); return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((f) => f * p).find((v) => v >= max); })();
  const sel = IS.sel && IS.sel.chart === id ? IS.sel : null;
  const all = [...keys, "other"];
  const bars = grid.map((g, i) => {
    const segs = all.filter((k) => g[k]).map((k) => {
      const v = g[k], h = share ? (100 * v) / g._t : (100 * v) / nice;
      const on = sel && sel.b === i && (sel.k === k || sel.k === "*");
      return `<button class="ins-seg${on ? " is-sel" : ""}" style="height:${h}%;--c:${k === "other" ? "var(--series-other)" : `var(--series-${colours[k]})`}" data-act="ins-seg" data-chart="${id}" data-k="${k}" data-b="${i}" data-tip="${esc(`${k === "other" ? "Other" : nameFn(k)} · ${bName(bs[i])}: ${n(v)}${share ? ` (${pct(v, g._t)}%)` : ""}`)}" aria-label="${esc(`${k === "other" ? "Other" : nameFn(k)}, ${bName(bs[i])}: ${v}`)}"></button>`;
    }).join("");
    const pm = prevT && prevT[i] != null ? `<i class="ins-prev" style="bottom:${(100 * prevT[i]) / nice}%" data-tip="Same time one period earlier: ${n(prevT[i])}"></i>` : "";
    return `<div class="ins-bar${sel && sel.b === i ? " is-sel" : ""}">${segs}${pm}</div>`;
  }).join("");
  const xs = bs.map((b, i) => `<button class="ins-x${sel && sel.b === i && sel.k === "*" ? " is-sel" : ""}" data-act="ins-seg" data-chart="${id}" data-k="*" data-b="${i}" ${bShow(b, i, bs) ? "" : 'aria-hidden="true" tabindex="-1"'}>${bShow(b, i, bs) ? bLabel(b, i, bs) : ""}</button>`).join("");
  const yl = share ? ["100%", "50%", "0"] : [n(nice), n(nice / 2), "0"];
  let selBar = "";
  if (sel) {
    const b = bs[sel.b], pick = list.filter((x) => x.m >= b.from && x.m <= b.to && (sel.k === "*" || (sel.k === "other" ? !keys.includes(keyFn(x)) : keyFn(x) === sel.k)));
    const nm = sel.k === "*" ? "All" : sel.k === "other" ? "Other" : nameFn(sel.k);
    const canZoom = zoomable && sel.k !== "*" && sel.k !== "other" && sel.k !== IS.scope && I.kidsOf(sel.k).length;
    selBar = `<div class="ins-selbar"><span class="spacer"><b>${esc(nm)}</b> · ${esc(bName(b))} · ${n(pick.length)} saved</span>${U.button({ label: "Show", icon: "list", size: "sm", ...attrsOf(dAttr(`${scopeLabel()}${nm} · ${bName(b)}`, pick)) })}${canZoom ? U.button({ label: "Zoom in", icon: "zoom-in", size: "sm", "data-act": "ins-zoom", "data-id": sel.k }) : ""}${U.iconButton({ icon: "x", label: "Clear selection", "data-act": "ins-unsel", class: "icon-btn-xs" })}</div>`;
  }
  return `<div class="ins-chart${sel ? " has-sel" : ""}"><div class="ins-y">${yl.map((l) => `<span>${l}</span>`).join("")}</div><div class="ins-plot"><div class="ins-grid"><i></i><i></i><i></i></div><div class="ins-bars">${bars}</div></div><div></div><div class="ins-xs">${xs}</div></div>${selBar}`;
};
/* A line chart: one line per category on the same baseline, used for interests over time.
   Tapping a period shows each category's count there; tapping a name zooms in. */
const lineChart = ({ id, list, keyFn, keys, nameFn, colours, prev, zoomable }) => {
  const r = insRange(), bs = buckets(r);
  const grid = bs.map((b) => { const o = { _t: 0 }; for (const x of list) if (x.m >= b.from && x.m <= b.to) { const k = keyFn(x); if (keys.includes(k)) o[k] = (o[k] || 0) + 1; o._t++; } return o; });
  const pgrid = prev ? buckets(prev).map((b) => { const o = {}; for (const x of prev._list) if (x.m >= b.from && x.m <= b.to) { const k = keyFn(x); if (keys.includes(k)) o[k] = (o[k] || 0) + 1; } return o; }) : null;
  const max = Math.max(1, ...grid.flatMap((g) => keys.map((k) => g[k] || 0)), ...(pgrid ? pgrid.flatMap((g) => keys.map((k) => g[k] || 0)) : [0]));
  const p10 = Math.pow(10, Math.floor(Math.log10(max))), nice = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((f) => f * p10).find((v) => v >= max);
  const X = (i) => ((i + 0.5) * 1000) / bs.length, Y = (v) => 1000 - (1000 * v) / nice;
  /* Smooth curve through the points (monotone: it never bends above a peak or below zero, so no made-up highs or lows) */
  const pts = (g, k) => {
    const p = g.map((o, i) => [X(i), Y(o[k] || 0)]), m = p.length;
    if (m < 2) return "";
    const d = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0]));
    const t = p.map((_, i) => (i === 0 ? d[0] : i === m - 1 ? d[m - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
    return `M${p[0][0].toFixed(1)},${p[0][1].toFixed(1)}` + p.slice(1).map((q, i) => { const a = p[i], h = (q[0] - a[0]) / 3; return `C${(a[0] + h).toFixed(1)},${(a[1] + h * t[i]).toFixed(1)} ${(q[0] - h).toFixed(1)},${(q[1] - h * t[i + 1]).toFixed(1)} ${q[0].toFixed(1)},${q[1].toFixed(1)}`; }).join("");
  };
  const sel = IS.sel && IS.sel.chart === id ? IS.sel : null;
  const lines = keys.map((k) => `${pgrid ? `<path class="ins-pline" data-line="${k}" d="${pts(pgrid.slice(0, bs.length), k)}" style="--c:var(--series-${colours[k]})"/>` : ""}<path class="ins-lline" data-line="${k}" d="${pts(grid, k)}" style="--c:var(--series-${colours[k]})"/>`).join("");
  const cols = bs.map((b, i) => `<button class="ins-col${sel && sel.b === i ? " is-sel" : ""}" data-act="ins-seg" data-chart="${id}" data-k="*" data-b="${i}" data-tip="${esc(`${bName(b)}: ${keys.map((k) => `${nameFn(k)} ${grid[i][k] || 0}`).join(", ")}`)}" aria-label="${esc(`${bName(b)}: ${grid[i]._t} saved`)}"></button>`).join("");
  const dots = sel ? `<i class="ins-cross" style="left:${X(sel.b) / 10}%"></i>${keys.map((k) => `<i class="ins-dot" style="left:${X(sel.b) / 10}%;bottom:${(100 * (grid[sel.b][k] || 0)) / nice}%;--c:var(--series-${colours[k]})"></i>`).join("")}` : "";
  const xs = bs.map((b, i) => `<button class="ins-x${sel && sel.b === i ? " is-sel" : ""}" data-act="ins-seg" data-chart="${id}" data-k="*" data-b="${i}" ${bShow(b, i, bs) ? "" : 'aria-hidden="true" tabindex="-1"'}>${bShow(b, i, bs) ? bLabel(b, i, bs) : ""}</button>`).join("");
  let selBar = "";
  if (sel) {
    const b = bs[sel.b], inB = list.filter((x) => x.m >= b.from && x.m <= b.to);
    selBar = `<div class="ins-selbar ins-selbar-line"><div class="ins-selbar-top"><span class="spacer"><b>${esc(bName(b))}</b> · ${n(inB.length)} saved</span>${U.button({ label: "Show all", icon: "list", size: "sm", ...attrsOf(dAttr(`${scopeLabel()}${bName(b)}`, inB)) })}${U.iconButton({ icon: "x", label: "Clear selection", "data-act": "ins-unsel", class: "icon-btn-xs" })}</div>
      <div class="ins-selkeys">${keys.map((k) => { const v = grid[sel.b][k] || 0, pv = pgrid ? pgrid[sel.b]?.[k] || 0 : null; return `<button class="ins-key" ${dAttr(`${scopeLabel()}${nameFn(k)} · ${bName(b)}`, inB.filter((x) => keyFn(x) === k))}><i style="--c:var(--series-${colours[k]})"></i>${esc(nameFn(k))}<span class="count">${n(v)}${pv != null ? ` · ${n(pv)} before` : ""}</span></button>`; }).join("")}</div></div>`;
  }
  return `<div class="ins-chart ins-linechart${sel ? " has-sel" : ""}"><div class="ins-y">${[n(nice), n(nice / 2), "0"].map((l) => `<span>${l}</span>`).join("")}</div><div class="ins-plot"><div class="ins-grid"><i></i><i></i><i></i></div><svg class="ins-lines" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>${dots}<div class="ins-hits">${cols}</div></div><div></div><div class="ins-xs">${xs}</div></div>${selBar}`;
};
/* data-act and data-d out of dAttr, as button attributes */
const attrsOf = (s) => Object.fromEntries([...s.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));

const legend = (keys, colours, counts, nameFn, hl) => `<div class="ins-legend">${keys.map((k) => `<button class="ins-key" ${hl ? `data-hl="${k}"` : ""} ${I.kidsOf(k).length && k !== IS.scope ? `data-act="ins-zoom" data-id="${k}"` : `data-act="ins-drill-key" data-k="${k}"`} title="${I.kidsOf(k).length && k !== IS.scope ? "Zoom into " : "Show "}${esc(nameFn(k))}"><i style="--c:var(--series-${colours[k]})"></i>${esc(nameFn(k))}<span class="count">${n(counts[k] || 0)}</span></button>`).join("")}${counts.other ? `<span class="ins-key is-other"><i style="--c:var(--series-other)"></i>Other<span class="count">${n(counts.other)}</span></span>` : ""}</div>`;

const spark = (vals) => { const mx = Math.max(1, ...vals), w = 64, h = 18; return `<svg class="ins-spark" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${vals.map((v, i) => `${((i * w) / (vals.length - 1 || 1)).toFixed(1)},${(h - 1 - ((h - 2) * v) / mx).toFixed(1)}`).join(" ")}"/></svg>`; };
const monthly = (list, from, to) => { const a = Array(to - from + 1).fill(0); list.forEach((x) => { if (x.m >= from && x.m <= to) a[x.m - from]++; }); return a; };

const card = (title, body, { tip, ai, right = "" } = {}) => `<section class="card ins-card"><div class="ins-card-head"><h2>${ai ? icon("sparkles") : ""}${esc(title)}</h2>${tip ? U.infoTip(tip) : ""}<span class="spacer"></span>${right}</div>${body}</section>`;
const tile = (label, value, sub, attrs) => `<button class="ins-tile" ${attrs}><span class="ins-tile-l">${esc(label)}</span><span class="ins-tile-v">${value}</span><span class="ins-tile-s">${sub}</span></button>`;
const keyGlyph = (k) => (cat(k) ? U.catGlyph(cat(k)) : icon("folder"));
const row = (attrs, left, right) => `<button class="ins-row" ${attrs}>${left}<span class="spacer"></span>${right}</button>`;

/* ---------- Tab: Interests ---------- */
const insInterests = () => {
  const r = insRange(), pr = prevOf(r), list = recsIn(r), plist = pr ? recsIn(pr) : null;
  const counts = countBy(list, keyOf), top = ranked(counts).slice(0, SERIES).map(([k]) => k);
  const colours = colourOf(top);
  const other = list.length - top.reduce((s, k) => s + counts[k], 0);
  const opened = list.filter((x) => x.opened !== null), op = opened.filter((x) => x.opened).length;
  const weeks = Math.max(1, ((r.to - r.from + 1) * 30.4) / 7);
  const pOpened = plist ? plist.filter((x) => x.opened !== null) : [];
  const kpis = `<div class="ins-tiles">
    ${tile("Saved", n(list.length), IS.compare && plist ? `${delta(list.length, plist.length)} vs ${spanText(pr)}` : spanText(r), dAttr(`${scopeLabel()}Saved · ${spanText(r)}`, list))}
    ${tile("Per week", (list.length / weeks).toFixed(1), "on average", dAttr(`${scopeLabel()}Saved · ${spanText(r)}`, list))}
    ${tile("Opened", opened.length ? pct(op, opened.length) + "%" : "–", opened.length ? `${n(opened.length - op)} not yet${IS.compare && pOpened.length ? " · " + delta(op / opened.length, pOpened.filter((x) => x.opened).length / pOpened.length) : ""}` : "known from Jan 2026", opened.length ? dAttr(`${scopeLabel()}Not opened yet · ${spanText(r)}`, opened.filter((x) => !x.opened)) : 'data-act="noop-toast" data-msg="Opens are only known from when you started using the app"')}
    ${tile("Categories used", n(new Set(list.map((x) => x.cat)).size), `of ${n(IS.scope ? I.subtree(IS.scope).length : S.cats.length)}`, `data-act="ins-tab" data-val="forgotten"`)}
  </div>`;
  const prevTag = IS.compare && pr ? Object.assign({ ...pr }, { _list: plist }) : null;
  const tl = card(IS.scope ? `${cat(IS.scope).name} over time` : "Interests over time", lineChart({ id: "tl", list, keyFn: keyOf, keys: top, nameFn: keyName, colours, prev: prevTag, zoomable: true }) + legend(top, colours, { ...counts, other }, keyName, true) + (IS.scope ? "" : erasStrip()), { tip: "Tap the chart to see each category's count for that time, and open its bookmarks. Tap a name to zoom into it. Point at a name to see a dashed line for the period before. Other is everything outside the top six." });
  /* Rising and fading */
  const cur = r, prv = pr || { from: Math.max(0, r.to - 23), to: r.to - 12 }, curL = pr ? list : recsIn({ from: r.to - 11, to: r.to }), prvL = pr ? plist : recsIn(prv);
  const cC = countBy(curL, keyOf), pC = countBy(prvL, keyOf);
  const ch = Object.keys({ ...cC, ...pC }).filter((k) => (cC[k] || 0) + (pC[k] || 0) >= 8).map((k) => ({ k, c: cC[k] || 0, p: pC[k] || 0, d: ((cC[k] || 0) - (pC[k] || 0)) / Math.max(pC[k] || 0, 3) }));
  const rf = (arr, up) => arr.length ? arr.map((x) => row(I.kidsOf(x.k).length && x.k !== IS.scope ? `data-act="ins-zoom" data-id="${x.k}"` : dAttr(`${scopeLabel()}${keyName(x.k)} · ${spanText(pr ? cur : { from: r.to - 11, to: r.to })}`, curL.filter((y) => keyOf(y) === x.k)), `${keyGlyph(x.k)}<span class="ins-row-name">${esc(keyName(x.k))}</span>`, `${spark(monthly(recsAll((y) => keyOf(y) === x.k), (pr || prv).from, cur.to))}<span class="ins-num">${n(x.p)} → ${n(x.c)}</span>${delta(x.c, x.p)}`)).join("") : `<p class="ins-none">${up ? "Nothing is clearly rising." : "Nothing is clearly fading."}</p>`;
  const rising = ch.filter((x) => x.d > 0.25).sort((a, b) => b.d - a.d).slice(0, 4), fading = ch.filter((x) => x.d < -0.25).sort((a, b) => a.d - b.d).slice(0, 4);
  const rfCard = card("Rising and fading", `<h3 class="ins-sub">Rising</h3>${rf(rising, true)}<h3 class="ins-sub">Fading</h3>${rf(fading, false)}`, { tip: pr ? `Compares ${spanText(r)} with ${spanText(pr)}.` : "All time has nothing before it, so this compares the last 12 months with the 12 before." });
  /* Recurring obsessions: topics that come back in bursts */
  const obs = Object.keys(countBy(recsAll(), keyOf)).map((k) => {
    const mm = monthly(recsAll((y) => keyOf(y) === k), 0, I.MONTHS - 1), mean = mm.reduce((a, b) => a + b, 0) / mm.length;
    /* A burst month has at least 1.8 times the usual saves of the months around it */
    const hot = mm.map((v, i) => { const w = mm.slice(Math.max(0, i - 9), Math.max(0, i - 2)).concat(mm.slice(i + 3, i + 10)).sort((x, z) => x - z); return v >= Math.max(6, w[Math.floor(w.length / 2)] * 1.8, mean * 1.7) ? i : -1; }).filter((i) => i > -1);
    const years = [...new Set(hot.map(I.y))];
    const moC = ranked(countBy(hot, (i) => ["winter", "winter", "spring", "spring", "spring", "summer", "summer", "summer", "autumn", "autumn", "autumn", "winter"][I.mo(i)]));
    const groups = hot.filter((i, j) => j === 0 || hot[j - 1] !== i - 1).length;
    return { k, hot, years, when: moC[0] && moC[0][1] >= hot.length * 0.6 ? `Every ${moC[0][0]}` : `${groups} bursts`, mm };
  }).filter((o) => o.years.length >= 3 && o.hot.length <= o.years.length * 4).sort((a, b) => b.years.length - a.years.length).slice(0, 5);
  const yrs = Array.from({ length: 9 }, (_, i) => I.START_YEAR + i);
  const obsCard = card("Comes back in bursts", obs.length ? obs.map((o) => `<div class="ins-obs"><button class="ins-obs-name" ${I.kidsOf(o.k).length && o.k !== IS.scope ? `data-act="ins-zoom" data-id="${o.k}"` : `data-act="ins-drill-key" data-k="${o.k}"`}>${keyGlyph(o.k)}<span>${esc(keyName(o.k))}</span><span class="ins-meta">${esc(o.when)}</span></button><div class="ins-years">${yrs.map((yy) => { const ms = o.hot.filter((i) => I.y(i) === yy); return ms.length ? `<button class="is-hot" ${dAttr(`${scopeLabel()}${keyName(o.k)} · burst in ${yy}`, recsAll((x) => keyOf(x) === o.k && ms.includes(x.m)))} data-tip="${esc(`${yy}: ${ms.map((i) => MON[I.mo(i)]).join(", ")}`)}" aria-label="${yy} burst">’${String(yy).slice(2)}</button>` : `<span>’${String(yy).slice(2)}</span>`; }).join("")}</div></div>`).join("") : `<p class="ins-none">No topic comes back in bursts here.</p>`, { tip: "A burst is a month with almost twice the usual saves of the months around it. Shown when it happens in at least 3 different years." });
  /* Things saved twice */
  const tw = list.filter((x) => x.twice);
  const twCard = card("Saved more than once", tw.length ? tw.slice(0, 4).map((x) => row(dAttr(`${scopeLabel()}Saved more than once · ${spanText(r)}`, tw), `${icon(U.typeIcon[x.type])}<span class="ins-row-name">${esc(I.titleFor(x))}</span>`, `<span class="ins-num">${x.id.length % 3 ? 2 : 3}×</span>`)).join("") + (tw.length > 4 ? `<button class="ins-more" ${dAttr(`${scopeLabel()}Saved more than once · ${spanText(r)}`, tw)}>Show all ${n(tw.length)}</button>` : "") : `<p class="ins-none">Nothing saved twice in ${spanText(r)}.</p>`, { tip: "Saving the same link again often means it still matters to you." });
  return kpis + tl + `<div class="ins-cols">${rfCard}${obsCard}</div>` + twCard;
};
const erasStrip = () => {
  const r = insRange(), vis = I.eras.filter((e) => e.to >= r.from && e.from <= r.to);
  if (!vis.length) return "";
  return `<div class="ins-eras-head">${icon("sparkles")}<span>Your eras</span>${U.infoTip("The AI names phases from what you saved. Tap one to look at just that time.")}</div><div class="ins-eras">${vis.map((e) => `<button class="ins-era" data-act="ins-era" data-val="${I.eras.indexOf(e)}" data-tip="${esc(e.why)}"><b>${esc(e.name)}</b><span>${esc(spanText(e))}</span></button>`).join("")}</div>`;
};

/* ---------- Tab: Habits ---------- */
const insHabits = () => {
  const r = insRange(), list = recsIn(r);
  const heat = Array.from({ length: 7 }, () => Array(24).fill(0));
  list.forEach((x) => heat[x.dow][x.hour]++);
  const mx = Math.max(1, ...heat.flat());
  let best = [0, 0]; heat.forEach((d, i) => d.forEach((v, h) => { if (v > heat[best[0]][best[1]]) best = [i, h]; }));
  const lvl = (v) => (v === 0 ? 0 : Math.min(6, 1 + Math.floor((5.99 * v) / mx)));
  const hm = `<div class="ins-heat" role="grid" aria-label="Saves by weekday and hour">${heat.map((d, i) => `<span class="ins-heat-d">${DAYS[i]}</span>${d.map((v, h) => `<button class="ins-cell" style="--c:var(--seq-${lvl(v)})" ${dAttr(`${scopeLabel()}Saved on ${DAYS_L[i]}s, ${h}:00–${h + 1}:00 · ${spanText(r)}`, list.filter((x) => x.dow === i && x.hour === h))} data-tip="${DAYS[i]} ${h}:00–${h + 1}:00: ${n(v)} saved" aria-label="${DAYS[i]} ${h}:00, ${v} saved"></button>`).join("")}`).join("")}<span></span>${Array.from({ length: 24 }, (_, h) => `<span class="ins-heat-h">${h % 6 === 0 ? h : ""}</span>`).join("")}</div>
`;
  const heatKey = `<div class="ins-heat-key" aria-label="Colour scale"><span>Fewer</span>${[1, 2, 3, 4, 5, 6].map((i) => `<i style="--c:var(--seq-${i})"></i>`).join("")}<span>More</span></div>`;
  const rhythm = card("When you save", `<p class="ins-lead">Most saves: <b>${DAYS_L[best[0]]}s around ${best[1]}:00</b></p>` + hm, { tip: "Tap a square to see what you saved at that time.", right: heatKey });
  /* Devices */
  const ph = list.filter((x) => x.dev === "phone"), vv = list.filter((x) => x.dev === "vivaldi");
  const dev = card("Phone or Vivaldi", `<div class="ins-split">${[[ph, "Phone", "smartphone", 1], [vv, "Vivaldi", "monitor", 2]].map(([l, nm, ic, c]) => `<button style="flex:${l.length || 0.0001};--c:var(--series-${c})" ${dAttr(`${scopeLabel()}Saved on ${nm} · ${spanText(r)}`, l)} data-tip="${nm}: ${n(l.length)}" aria-label="${nm}: ${l.length}"></button>`).join("")}</div><div class="ins-split-l">${[[ph, "Phone", "smartphone"], [vv, "Vivaldi", "monitor"]].map(([l, nm, ic], i) => `<span><i style="--c:var(--series-${i + 1})"></i>${nm} <b>${pct(l.length, list.length)}%</b> <span class="t-faint">${n(l.length)}</span></span>`).join("")}</div>`, { tip: "Imported bookmarks keep the device Raindrop recorded, when it has one." });
  /* Saved vs opened */
  const since = Math.max(r.from, I.APP_START), olist = recsIn({ from: since, to: r.to }).filter((x) => x.opened !== null);
  const oc = ranked(countBy(olist, keyOf)).slice(0, 8).map(([k, v]) => { const o = olist.filter((x) => keyOf(x) === k && x.opened).length; return { k, v, o }; }).sort((a, b) => a.o / a.v - b.o / b.v);
  const gap = card("Saved but not opened", olist.length ? `<div class="ins-bars-h">${oc.map((x) => `<button class="ins-hbar" ${dAttr(`${scopeLabel()}${keyName(x.k)} · not opened yet`, olist.filter((y) => keyOf(y) === x.k && !y.opened))}><span class="ins-hbar-l">${keyGlyph(x.k)}${esc(keyName(x.k))}</span><span class="ins-hbar-t"><i style="width:${pct(x.o, x.v)}%;--c:var(--series-1)"></i></span><span class="ins-num">${pct(x.o, x.v)}% of ${n(x.v)}</span></button>`).join("")}</div>` : `<p class="ins-none">Opens are known from January 2026, when you started using the app.</p>`, { tip: "Share of bookmarks you opened at least once, since January 2026. Lowest first: these are the ones you save but don't read. Tap one to see the unread ones." });
  /* Backlog */
  const un = recsIn(r, (x) => x.opened === false), mins = un.reduce((s, x) => s + x.mins, 0);
  const bt = ranked(countBy(un, (x) => x.type));
  const backlog = card("Reading backlog", !recsIn(r, (x) => x.opened !== null).length ? `<p class="ins-none">Opens are known from January 2026, when you started using the app.</p>` : `<button class="ins-hero" ${dAttr(`${scopeLabel()}Not opened yet · ${spanText(r)}`, un)}><span class="ins-hero-v">${n(Math.round(mins / 60))} hours</span><span class="ins-hero-s">in ${n(un.length)} unopened bookmarks</span></button>${bt.map(([t, v]) => row(dAttr(`${scopeLabel()}${typeName[t]} not opened yet`, un.filter((x) => x.type === t)), `${icon(U.typeIcon[t])}<span class="ins-row-name">${typeName[t]}</span>`, `<span class="ins-num">${n(v)} · ${n(Math.round(un.filter((x) => x.type === t).reduce((s, x) => s + x.mins, 0) / 60))} h</span>`)).join("")}`, { tip: "Reading time is estimated from the length of each page, or the video length. Only bookmarks saved since January 2026 count, because older opens are unknown." });
  /* Rediscover keep vs archive */
  const rd = recsAll((x) => x.rd), rk = ranked(countBy(rd, keyOf)).slice(0, 7).map(([k, v]) => ({ k, v, keep: rd.filter((x) => keyOf(x) === k && x.rd === "keep").length })).sort((a, b) => b.keep / b.v - a.keep / a.v);
  const mx2 = Math.max(1, ...rk.map((x) => Math.max(x.keep, x.v - x.keep)));
  const matters = card("What still matters", `<div class="ins-div-key"><span><i style="--c:var(--series-8)"></i>Archived</span><span><i style="--c:var(--series-1)"></i>Kept</span></div>${rk.map((x) => `<div class="ins-div"><span class="ins-hbar-l">${keyGlyph(x.k)}${esc(keyName(x.k))}</span><span class="ins-div-l"><button style="width:${(100 * (x.v - x.keep)) / mx2}%;--c:var(--series-8)" ${dAttr(`${scopeLabel()}${keyName(x.k)} · archived in Rediscover`, rd.filter((y) => keyOf(y) === x.k && y.rd === "archive"))} data-tip="Archived: ${x.v - x.keep}" aria-label="${esc(keyName(x.k))} archived ${x.v - x.keep}"></button></span><span class="ins-div-r"><button style="width:${(100 * x.keep) / mx2}%;--c:var(--series-1)" ${dAttr(`${scopeLabel()}${keyName(x.k)} · kept in Rediscover`, rd.filter((y) => keyOf(y) === x.k && y.rd === "keep"))} data-tip="Kept: ${x.keep}" aria-label="${esc(keyName(x.k))} kept ${x.keep}"></button></span><span class="ins-num">${pct(x.keep, x.v)}%</span></div>`).join("")}`, { tip: "What you did when Rediscover showed you an old bookmark, since January 2026. Categories you keep archiving may be ones you've moved on from." });
  return `<div class="ins-cols">${rhythm}${dev}</div><div class="ins-cols">${gap}${backlog}</div>${matters}`;
};

/* ---------- Tab: Forgotten ---------- */
const insForgotten = () => {
  const ss = scopeSet(), inS = (id) => !ss || ss.has(id) || I.subtree(id).some((x) => ss.has(x));
  const cl = I.clusters.filter((c) => inS(c.cat));
  const clCard = card("Forgotten clusters", cl.length ? cl.map((c) => { const list = recsAll((x) => I.subtree(c.cat).includes(x.cat) && x.m >= c.since && x.opened !== true).slice(0, c.n); return `<div class="ins-cluster"><div class="ins-cluster-t"><b>${esc(c.name)}</b><span class="ins-meta">${n(c.n)} bookmarks · since ${mLabel(c.since)} · ${U.catLabel(cat(c.cat))}</span><span class="ins-why">${esc(c.why)}</span></div><div class="ins-cluster-a">${U.button({ label: "Show", icon: "list", size: "sm", ...attrsOf(dAttr(`Forgotten: ${c.name}`, list)) })}${U.button({ label: "Add to Rediscover", icon: "shuffle", size: "sm", variant: "ghost", "data-act": "noop-toast", "data-msg": `${c.name}: some of these will show up in Rediscover this week` })}</div></div>`; }).join("") : `<p class="ins-none">No forgotten groups here.</p>`, { ai: true, tip: "Groups of similar bookmarks you saved but never opened. The AI finds them by meaning, not by category." });
  const co = I.connections.filter((c) => c.cats.some(inS));
  const coCard = card("Hidden connections", co.length ? co.map((c) => `<div class="ins-cluster"><div class="ins-cluster-t"><b>${esc(c.name)}</b><span class="ins-meta">${n(c.n)} bookmarks in ${c.cats.length} categories</span><span class="cluster">${c.cats.map((id) => U.catLabel(cat(id))).join("")}</span><span class="ins-why">${esc(c.why)}</span></div><div class="ins-cluster-a">${U.button({ label: "Show", icon: "list", size: "sm", ...attrsOf(dAttr(`Connected: ${c.name}`, recsAll((x) => c.cats.some((id) => I.subtree(id).includes(x.cat))).slice(0, c.n))) })}${U.button({ label: "Suggest a category", icon: "sparkles", size: "sm", variant: "ghost", "data-act": "noop-toast", "data-msg": `Sent to Review: a new “${c.name}” category for ${c.n} bookmarks. Nothing moves until you approve.` })}</div></div>`).join("") : `<p class="ins-none">No hidden connections here.</p>`, { ai: true, tip: "Bookmarks about the same thing that sit in different categories. Suggestions go to Review; nothing moves until you approve." });
  /* Category health */
  const recent = I.MONTHS - 24, cnt = countBy(I.recs, (x) => x.cat), last = {};
  I.recs.forEach((x) => { last[x.cat] = Math.max(last[x.cat] ?? -1, x.m); });
  const subN = (id) => I.subtree(id).reduce((s, x) => s + (cnt[x] || 0), 0), subLast = (id) => Math.max(-1, ...I.subtree(id).map((x) => last[x] ?? -1));
  const pool = S.cats.filter((c) => !c.builtIn && (!ss || ss.has(c.id)));
  const quiet = pool.filter((c) => subN(c.id) && subLast(c.id) < recent).slice(0, 5);
  const crowded = pool.filter((c) => !I.kidsOf(c.id).length && subN(c.id) >= 140).sort((a, b) => subN(b.id) - subN(a.id)).slice(0, 4);
  const names = countBy(S.cats, (c) => c.name), twins = pool.filter((c) => names[c.name] > 1);
  const hRow = (c, right, label) => row(dAttr(`${label}: ${c.name}`, recsAll((x) => I.subtree(c.id).includes(x.cat))), `${U.catGlyph(c)}<span class="ins-row-name">${esc(catPath(c))}</span>`, `<span class="ins-num">${right}</span>`);
  const health = card("Category health", `<h3 class="ins-sub">Quiet for 2 years${U.infoTip("Used before, but nothing saved here in the last 24 months.")}</h3>${quiet.length ? quiet.map((c) => hRow(c, `last ${mLabel(subLast(c.id))}`, "Quiet")).join("") : `<p class="ins-none">None.</p>`}
    <h3 class="ins-sub">Crowded${U.infoTip("Big categories with no sub-categories. The AI can suggest a split in Review.")}</h3>${crowded.length ? crowded.map((c) => hRow(c, `${n(subN(c.id))} bookmarks`, "Crowded")).join("") : `<p class="ins-none">None.</p>`}
    <h3 class="ins-sub">Same name, different places</h3>${twins.length ? twins.map((c) => hRow(c, `${n(subN(c.id))}`, "Same name")).join("") : `<p class="ins-none">None.</p>`}`, { tip: "Ideas for tidying up. Nothing changes unless you do it." });
  const dead = recsAll((x) => x.dead), copy = Math.round(dead.length * 0.87);
  const rot = card("Dead links", `<button class="ins-hero" ${dAttr(`${scopeLabel()}Dead links`, dead)}><span class="ins-hero-v">${n(dead.length)}</span><span class="ins-hero-s">links no longer work · ${n(copy)} have a saved copy</span></button>${row(dAttr(`${scopeLabel()}Dead links without a saved copy`, dead.slice(copy)), `${icon("link-2-off")}<span class="ins-row-name">No saved copy</span>`, `<span class="ins-num">${n(dead.length - copy)}</span>`)}`, { tip: "Checked in the background. A link counts as dead after it fails several checks in a row (see Settings)." });
  return clCard + coCard + `<div class="ins-cols">${health}${rot}</div>`;
};

/* ---------- Tab: Sources ---------- */
const TYPES = ["reddit", "article", "video", "pdf", "image", "note"];
const insSources = () => {
  const r = insRange(), list = recsIn(r), tc = countBy(list, (x) => x.type);
  const colours = Object.fromEntries(TYPES.map((t, i) => [t, i + 1]));
  const mix = card("What you save", stackChart({ id: "ty", list, keyFn: (x) => x.type, keys: TYPES, nameFn: (t) => typeName[t], colours, share: true }) + `<div class="ins-legend">${TYPES.filter((t) => tc[t]).map((t) => `<button class="ins-key" ${dAttr(`${scopeLabel()}${typeName[t]} · ${spanText(r)}`, list.filter((x) => x.type === t))}><i style="--c:var(--series-${colours[t]})"></i>${typeName[t]}<span class="count">${pct(tc[t], list.length)}%</span></button>`).join("")}</div>`, { tip: "Share of each kind of bookmark. Tap a bar to see that period." });
  const isSub = IS.src === "subs", src = ranked(countBy(list.filter((x) => (isSub ? x.type === "reddit" : x.type !== "reddit" && x.type !== "note")), (x) => x.src)).slice(0, 8), mx = Math.max(1, ...src.map((s) => s[1]));
  const top = card("Top sources", `${U.segmented({ name: "ins-src", value: IS.src, options: [{ value: "subs", label: "Subreddits" }, { value: "sites", label: "Sites" }] })}<div class="ins-bars-h">${src.map(([s, v]) => `<button class="ins-hbar" ${dAttr(`${scopeLabel()}${s} · ${spanText(r)}`, list.filter((x) => x.src === s))}><span class="ins-hbar-l">${isSub ? icon("message-square") : `<span class="favicon" aria-hidden="true">${esc(s[0].toUpperCase())}</span>`}${esc(s)}</span><span class="ins-hbar-t"><i style="width:${(100 * v) / mx}%;--c:var(--series-1)"></i></span><span class="ins-num">${n(v)}</span></button>`).join("")}</div>`);
  const ss = scopeSet(), men = I.mentioned.filter((m) => !ss || ss.has(m.cat));
  const mention = card("Most recommended in comments", men.length ? men.map((m) => row(dAttr(`Threads that mention ${m.site}`, recsAll((x) => x.type === "reddit" && I.subtree(m.cat).includes(x.cat)).slice(0, m.n)), `<span class="favicon" aria-hidden="true">${esc(m.site[0].toUpperCase())}</span><span class="ins-row-name">${esc(m.title)}</span>`, `<span class="ins-num">in ${m.n} threads</span>`)).join("") : `<p class="ins-none">No links mentioned here yet.</p>`, { tip: "Links that people recommend in the comments of Reddit threads you saved. Tap one to see those threads." });
  const au = ranked(countBy(list.filter((x) => x.author), (x) => x.author)).slice(0, 6);
  const voices = card("Voices you trust", au.length ? au.map(([a, v]) => row(dAttr(`Posts by u/${a}`, list.filter((x) => x.author === a)), `${icon("user-round")}<span class="ins-row-name">u/${esc(a)}</span>`, `<span class="ins-num">${n(v)} saved</span>`)).join("") : `<p class="ins-none">No repeat authors in ${spanText(r)}.</p>`, { tip: "Reddit authors whose posts you saved more than once." });
  return mix + `<div class="ins-cols">${top}${mention}</div>` + voices;
};

/* ---------- Tab: Reports ---------- */
const insReports = () => {
  const yy = I.y(I.MONTHS - 1), list = I.recs.filter((x) => I.y(x.m) === yy), prev = I.recs.filter((x) => I.y(x.m) === yy - 1);
  const tc = ranked(countBy(list, (x) => x.top)), pc = countBy(prev, (x) => x.top);
  const riser = tc.map(([k, v]) => [k, (v - (pc[k] || 0)) / Math.max(3, pc[k] || 0)]).sort((a, b) => b[1] - a[1])[0];
  const busy = ranked(countBy(list, (x) => x.m))[0];
  const sub = ranked(countBy(list.filter((x) => x.type === "reddit"), (x) => x.src))[0];
  const year = card(`${yy} in bookmarks`, `<ul class="ins-facts">
      <li>${icon("bookmark")}<span><b>${n(list.length)}</b> saved, ${delta(list.length, prev.length)} on ${yy - 1}</span></li>
      <li>${U.catGlyph(cat(tc[0][0]))}<span>Most saved: <b>${esc(cat(tc[0][0]).name)}</b> (${n(tc[0][1])})</span></li>
      <li>${icon("trending-up")}<span>Biggest riser: <b>${esc(cat(riser[0]).name)}</b></span></li>
      <li>${icon("calendar")}<span>Busiest month: <b>${MON[I.mo(+busy[0])]}</b> (${n(busy[1])})</span></li>
      <li>${icon("message-square")}<span>Top subreddit: <b>${esc(sub[0])}</b></span></li>
    </ul>${U.button({ label: "Read the full report", icon: "file-chart-column", size: "sm", "data-act": "ins-report" })}`, { ai: true, tip: "Written by the AI at the end of each year from your saves, opens and notes. Ready on 31 December." });
  const brief = card("Topic brief", `${IS.scope ? `<p class="ins-lead">${n(recsAll().length)} bookmarks in <b>${esc(cat(IS.scope).name)}</b>, summed up in one page.</p>` : ""}${U.button({ label: IS.scope ? `Write a brief on ${cat(IS.scope).name}` : "Choose a category", icon: IS.scope ? "sparkles" : "folder", size: "sm", "data-act": IS.scope ? "ins-brief" : "ins-scope-menu" })}`, { ai: true, tip: "A one-page summary of what you saved about one category. The AI reads its bookmarks, notes and highlights. Choose the category at the top." });
  const themes = card("Themes in your notes", `<div class="cluster">${I.themes.map(([t, v]) => U.chip({ label: t, count: v, size: "sm", ...attrsOf(dAttr(`Notes about “${t}”`, I.recs.filter((x) => x.twice || x.id.endsWith("7")).slice(0, v))) })).join("")}</div>`, { ai: true, tip: "What your notes and highlights keep coming back to." });
  const digest = card("In this week's digest", `<p class="ins-lead">${icon("mail")} You saved 14 things about <b>Home lab</b> this week, more than any week before. 6 of them are about power use.</p>`, { ai: true, tip: "One insight goes into the weekly digest. Change when it's sent in Settings." });
  return year + `<div class="ins-cols">${brief}${themes}</div>` + digest;
};

/* Filter bar: time range switch on the far right; category as a breadcrumb, or as a filled chip with × once one is chosen (the owner picked this) */
const insFilters = (crumbs) => {
  const range = IS.custom ? `<button class="chip is-selected ins-custom" data-act="ins-uncustom" aria-label="Back to the normal ranges">${icon("calendar-range")}${esc(spanText(IS.custom))}${icon("x")}</button>` : U.segmented({ name: "ins-range", value: IS.range, options: [{ value: "12m", label: "12 months" }, { value: "3y", label: "3 years" }, { value: "all", label: "All time" }] });
  const pickBtn = U.iconButton({ icon: "list-filter", label: "Choose a category", "data-act": "ins-scope-menu", class: "icon-btn-xs" });
  const category = IS.scope
    ? `<div class="row-x" aria-label="Category filter"><span class="ins-on">${crumbs.map((c, i) => `${i ? icon("chevron-right") : ""}<button data-act="ins-zoom" data-id="${c.id}">${U.catGlyph(c)}${esc(c.name)}</button>`).join("")}<button class="ins-on-x" data-act="ins-zoom" data-id="" aria-label="Show all categories">${icon("x")}</button></span>${pickBtn}</div>`
    : `<nav class="ins-crumbs" aria-label="Category"><button data-act="ins-zoom" data-id="" aria-current="true">All categories</button>${pickBtn}</nav>`;
  return `<div class="ins-controls pad"><div class="row-x ins-range">${range}</div>${category}</div>`;
};

const insightsScreen = () => {
  dn = 0; for (const k in insDrills) delete insDrills[k];
  const crumbs = [];
  for (let c = IS.scope ? cat(IS.scope) : null; c; c = c.parent ? cat(c.parent) : null) crumbs.unshift(c);
  const tabs = [["interests", "Interests"], ["habits", "Habits"], ["forgotten", "Forgotten"], ["sources", "Sources"], ["reports", "Reports"]];
  const body = { interests: insInterests, habits: insHabits, forgotten: insForgotten, sources: insSources, reports: insReports }[IS.tab]();
  return `<header class="topbar"><h1>Insights</h1>${U.infoTip("Sample data for the prototype: about 9,000 made-up bookmarks since 2018. Opens and Rediscover answers only exist from January 2026, when the app started.")}</header>
    ${insFilters(crumbs)}
    <div class="tabs ins-tabs pad" role="tablist">${tabs.map(([k, l]) => `<button role="tab" aria-selected="${IS.tab === k}" data-act="ins-tab" data-val="${k}">${l}</button>`).join("")}</div>
    <div class="ins-body">${body}</div>`;
};

/* Library list when it was opened from Insights */
const drillRow = (x) => {
  const c = cat(x.cat);
  return `<button class="bm" data-act="noop-toast" data-msg="Sample row: in the app this opens the bookmark">${U.thumb({ cover: "c" + (1 + (+x.id.slice(1) % 6)), type: x.type })}<span class="bm-body"><span class="bm-title">${esc(I.titleFor(x))}</span><span class="bm-meta"><span class="src">${U.favicon({ type: x.type, site: x.src.replace(/^r\//, "reddit.com") })}${esc(x.src)}</span><span>${mLabel(x.m)}</span>${x.opened === false ? "<span>Not opened</span>" : ""}</span><span class="bm-cats">${c && !c.builtIn ? U.catLabel(c) : `<span class="cat">${icon("inbox")}Inbox</span>`}</span></span></button>`;
};
const drillList = () => {
  const q = S.q.trim().toLowerCase(), list = q ? drill.list.filter((x) => I.titleFor(x).toLowerCase().includes(q) || x.src.toLowerCase().includes(q)) : drill.list;
  if (!list.length) return U.empty({ ill: "search", ic: "search-x", title: `Nothing matches “${S.q}”`, text: "Try fewer words." });
  return `<div class="lib-count"><span>${n(list.length)} bookmark${list.length === 1 ? "" : "s"}</span>${U.infoTip("Made-up sample rows for the prototype. In the app these are your real bookmarks, and search, Filters and Sort all still work on them.")}<span class="spacer"></span></div>
    <div class="list">${list.slice(0, drill.shown).map(drillRow).join("")}</div>${list.length > drill.shown ? `<div class="pad ins-more-wrap">${U.button({ label: `Show ${Math.min(40, list.length - drill.shown)} more`, variant: "ghost", size: "sm", "data-act": "drill-more" })}</div>` : ""}`;
};
const drillScreen = () => `<header class="lib-head">
    <div class="lib-title">${U.iconButton({ icon: "arrow-left", label: "Back to Insights", "data-act": "drill-back" })}<h1>Library</h1></div>
    ${U.searchField({ id: "q", value: S.q, placeholder: "Search these bookmarks" })}
    <div class="scroll-x filter-row">${U.chip({ label: drill.label, icon: "chart-column", kind: "filter", remove: true, "data-act": "drill-x", "aria-label": `Remove filter ${drill.label}` })}</div>
  </header>
  <div id="lib-list">${drillList()}</div>`;

/* Hover tooltip for chart marks (desktop); tap selects instead on phone */
let insTip = null;
document.addEventListener("pointerover", (e) => {
  const t = e.target.closest?.("[data-tip]");
  if (!t || e.pointerType === "touch") { if (insTip) insTip.hidden = true; return; }
  if (!insTip) { insTip = document.createElement("div"); insTip.className = "ins-tip"; insTip.setAttribute("role", "tooltip"); document.body.appendChild(insTip); }
  insTip.textContent = t.dataset.tip; insTip.hidden = false;
  const a = t.getBoundingClientRect(), r = insTip.getBoundingClientRect();
  insTip.style.left = Math.max(8, Math.min(a.left + a.width / 2 - r.width / 2, innerWidth - r.width - 8)) + "px";
  insTip.style.top = Math.max(8, a.top - r.height - 6) + "px";
});
document.addEventListener("pointerdown", () => { if (insTip) insTip.hidden = true; }, true);
/* Point at a legend name: that line stands out, with its dashed line for the period before */
document.addEventListener("pointerover", (e) => {
  const k = e.target.closest?.("[data-hl]")?.dataset.hl, card = e.target.closest?.(".ins-card"), ch = card?.querySelector(".ins-linechart");
  document.querySelectorAll(".ins-linechart.has-hl").forEach((c) => { if (c !== ch || !k) { c.classList.remove("has-hl"); c.querySelectorAll(".is-hl").forEach((l) => l.classList.remove("is-hl")); } });
  if (!k || !ch) return;
  ch.classList.add("has-hl"); ch.querySelectorAll("[data-line]").forEach((l) => l.classList.toggle("is-hl", l.dataset.line === k));
});

/* ------------------------------------------------------------------ */
/* Shell                                                               */
/* ------------------------------------------------------------------ */
const pendingReview = () => S.review.reduce((n, r) => n + r.sugs.filter((s) => !s.st).length, 0) + S.iconReview.filter((r) => !r.st).length;
const tabbar = (route) => `<nav class="tabbar" aria-label="Main">${[["library", "Library", "library"], ["categories", "Categories", "folder"], ["rediscover", "Rediscover", "shuffle"], ["review", "Review", "list-checks"], ["insights", "Insights", "chart-column"]].map(([r, l, ic]) => `<button class="tab" data-act="go" data-val="${r}" ${route === r || (r === "library" && route.startsWith("bm-")) ? 'aria-current="page"' : ""}><span class="pill">${icon(ic)}</span>${l}${r === "review" && pendingReview() ? `<span class="badge badge-ai">${pendingReview()}</span>` : ""}</button>`).join("")}</nav>`;

const sidebar = (route) => {
  const link = (r, l, ic, count, act = "go") => `<button class="side-link" data-act="${act}" data-val="${r}" ${route === r ? 'aria-current="page"' : ""}>${icon(ic)}${l}${count ? `<span class="count">${count}</span>` : ""}</button>`;
  const cl = (c, lvl) => `<button class="side-link" style="padding-left:calc(var(--space-2) + ${lvl} * var(--space-5))" data-act="filter-cat" data-id="${c.id}" ${route === "library" && S.f.cats.length === 1 && S.f.cats[0] === c.id ? 'aria-current="page"' : ""}>${c.emoji ? `<span class="emo">${esc(c.emoji)}</span>` : icon(c.icon)}${esc(c.name)}<span class="count">${catCount(c.id)}</span></button>`;
  return `<aside class="sidebar">
    <div class="side-brand"><i>${icon("bookmark")}</i>Shoebox</div>
    ${U.button({ label: "New", icon: "plus", variant: "primary", block: true, "data-act": "new-item", class: "side-save" })}
    <div class="side-sec">Browse</div>
    ${link("library", "Library", "library", S.bms.filter((b) => !b.deleted && !b.archived).length)}
    ${link("rediscover", "Rediscover", "shuffle", 5 - Math.min(5, S.rd))}
    ${link("review", "Review", "list-checks", pendingReview())}
    ${link("insights", "Insights", "chart-column")}
    <div class="side-sec">Quick filters</div>
    ${link("q-fav", "Favorites", "star", S.bms.filter((b) => b.fav).length, "q-fav")}
    ${link("q-rem", "Reminders", "bell", S.bms.filter((b) => b.reminder && b.reminder.state !== "done").length, "q-rem")}
    ${link("q-arch", "Archive", "archive", S.bms.filter((b) => b.archived).length, "q-arch")}
    ${link("trash", "Trash", "trash-2", S.trash.length)}
    <div class="side-sec side-sec-act"><button class="side-sec-link" data-act="go" data-val="categories" title="Open the Categories page" ${route === "categories" ? 'aria-current="page"' : ""}><span class="count">${S.cats.length}</span>Categories</button>${U.iconButton({ icon: S.sideFind !== null ? "x" : "search", label: S.sideFind !== null ? "Close search" : "Find a category", "data-act": "side-find", class: "icon-btn-xs" })}</div>
    ${S.sideFind !== null ? `<input id="side-find" class="input input-sm" placeholder="Find a category" value="${esc(S.sideFind)}" autocomplete="off">` : ""}
    ${S.pinned.size && S.sideFind === null ? `<div class="side-pinned" aria-label="Pinned categories">${[...S.pinned].map(cat).filter(Boolean).map((c) => catRow("side", c, 0, false, false)).join("")}</div><hr class="side-div">` : ""}
    <div id="side-cats">${S.sideFind ? catFind("side", S.sideFind) : catTree("side")}</div>
    <div class="side-sec">Prototype</div>
    ${link("settings", "Settings", "settings")}
    ${link("tour", "Prototype tour", "map", 0, "proto-menu")}
    ${link("design", "Design system", "palette")}
    ${link("save", "Phone share sheet", "smartphone")}
  </aside>`;
};

const route = () => (location.hash || "#library").slice(1);
let lastRoute = null;
const render = () => {
  const r = route();
  const desk = isDesk();
  const app = $("#app");
  let main = "", pane = "";
  if (r === "save" || r === "save-dup" || r === "save-text" || r === "save-textlink") { app.className = "app-host"; app.innerHTML = saveScreen({ save: "new", "save-dup": "dup", "save-text": "text", "save-textlink": "textlink" }[r]); U.refreshIcons(); lastRoute = r; return; }
  app.className = "app";
  if (r !== "library") drill = null;
  if (r.startsWith("bm-")) {
    S.active = r.slice(3);
    if (desk) { main = libraryScreen(); if (S.paneOpen) pane = detailScreen(bm(S.active), true); }
    else main = detailScreen(bm(S.active), false);
  } else if (r === "categories") main = categoriesScreen();
  else if (r === "place") main = libraryScreen();
  else if (r === "rediscover") main = rediscoverScreen();
  else if (r === "review") main = reviewScreen();
  else if (r === "insights") main = insightsScreen();
  else if (r === "design") main = designScreen();
  else if (r === "settings") main = settingsScreen();
  else if (r === "trash") main = trashScreen();
  else if (r === "first-run") main = firstRunScreen();
  else if (r === "signin") { app.className = "app-host"; app.innerHTML = signinScreen(); U.refreshIcons(); lastRoute = r; return; }
  else if (r === "import") main = importScreen();
  else if (r === "extension") { if (!CP || CP.ctx !== "ext") { cpMake(bm("espresso").cats, ["coffee", "buy", "reading"]); CP.ctx = "ext"; } main = extensionScreen(); }
  else { main = libraryScreen(); if (desk && S.paneOpen) pane = detailScreen(bm(S.active), true); }
  if (pane) app.classList.add("has-pane");
  app.innerHTML = `${desk ? sidebar(r.startsWith("bm-") ? "library" : r) : ""}<main class="main" id="main">${main}</main>${pane ? `<aside class="pane" id="pane">${pane}</aside>` : ""}${desk ? "" : tabbar(r === "place" ? "categories" : r) + `<button class="proto-tour" data-act="proto-menu" aria-label="Prototype tour" title="Prototype tour">${icon("map")}</button>`}`;
  U.refreshIcons();
  if (r !== lastRoute && !(desk && r.startsWith("bm-") && lastRoute && (lastRoute === "library" || lastRoute.startsWith("bm-")))) $("#main").scrollTo?.(0, 0), window.scrollTo(0, 0);
  lastRoute = r;
  if (r === "rediscover") { bindSwipe(); S.rdEnter = false; }
  if (r === "extension") setTimeout(() => { const e = $("#ext-cm"); if (e) e.textContent = "176 comments saved"; }, 1600);
  if (S.hit && (r.startsWith("bm-"))) setTimeout(() => $("#cm-" + S.hit)?.scrollIntoView({ block: "center", behavior: "smooth" }), 120);
};
const renderList = () => { const l = $("#lib-list"); if (l) { l.innerHTML = libraryList(); U.refreshIcons(); } };
const renderHead = () => { const r = route(); if (r === "library" || r === "place" || r.startsWith("bm-")) { const pos = $("#q")?.selectionStart; render(); const q = $("#q"); if (q && document.activeElement !== q && S.searchFocus) { q.focus(); try { q.setSelectionRange(pos, pos); } catch (e) {} } } else render(); };
const setPane = (open) => { S.paneOpen = open; try { localStorage.setItem("proto-pane-open", open ? "1" : "0"); } catch (e) {} };
const go = (r) => { if (location.hash.slice(1) === r) render(); else location.hash = r; };

/* ------------------------------------------------------------------ */
/* Sheets                                                              */
/* ------------------------------------------------------------------ */
const allTags = () => [...new Set(S.bms.flatMap((b) => b.tags.map((t) => t.n)))].sort();
const tagChips = () => allTags().filter((t) => t.includes(S.tagQ.toLowerCase())).map((t) => U.chip({ label: "#" + t, size: "sm", selected: S.f.tags.includes(t), count: countWith({ tags: [...new Set([...S.f.tags, t])] }), "data-act": "f-tag", "data-val": t })).join("") || `<span class="t-sm t-faint">No tag matches</span>`;
const filtersSheet = () => {
  const opt = (label, ic, n, on, act, val, emoji) => `<button class="option-row${on ? " is-selected" : ""}" data-act="${act}" data-val="${esc(val)}" aria-pressed="${on}">${emoji ? `<span class="cat-emoji">${esc(emoji)}</span>` : icon(on ? "circle-check" : ic)}${esc(label)}<span class="count">${n}</span></button>`;
  const f = S.f;
  const catOpts = S.cats.filter((c) => !c.parent).map((c) => [c, ...kids(c.id)]).flat().map((c) => opt((c.parent ? "— " : "") + c.name, c.icon || "folder", countWith({ cats: [c.id] }), f.cats.includes(c.id), "f-cat", c.id, c.emoji)).join("");
  const types = Object.keys(typeName).map((t) => U.chip({ label: typeName[t], icon: typeIcon[t], selected: f.types.includes(t), count: countWith({ types: [t] }), "data-act": "f-type", "data-val": t })).join("");
  const dates = [["today", "Today"], ["week", "This week"], ["month", "This month"], ["year", "This year"]].map(([v, l]) => U.chip({ label: l, selected: f.date === v, count: countWith({ date: v }), "data-act": "f-date", "data-val": v })).join("") + U.chip({ label: "Pick dates", icon: "calendar", "data-act": "noop-toast", "data-msg": "Opens a calendar range picker" });
  const sites = [...new Set(S.bms.map((b) => b.sub || b.site))].slice(0, 9).map((s) => U.chip({ label: s, selected: f.sites.includes(s), count: countWith({ sites: [s] }), "data-act": "f-site", "data-val": s })).join("");
  const sw = (key, l, ic, patch) => `<div class="option-row">${icon(ic)}<span>${l}</span><span class="count">${countWith(patch)}</span>${U.toggle({ id: "t-" + key, checked: !!f[key], label: l })}</div>`;
  const rems = [["upcoming", "Upcoming"], ["overdue", "Overdue"], ["done", "Done"]].map(([v, l]) => U.chip({ label: l, selected: f.rem === v, count: countWith({ rem: v }), "data-act": "f-rem", "data-val": v })).join("");
  U.openSheet({
    title: "Filters",
    body: `<div class="stack-lg">
      <section class="stack-sm"><h3 class="t-label">Content type</h3><div class="cluster">${types}</div></section>
      <section class="stack-sm"><h3 class="t-label">Reminders</h3><div class="cluster">${rems}</div></section>
      <section class="stack-sm"><h3 class="t-label">Show only</h3><div class="list">${sw("fav", "Favorites", "star", { fav: true })}${sw("unread", "Unread", "circle-dot", { unread: true })}${sw("notes", "Has notes", "sticky-note", { notes: true })}${sw("hl", "Has highlights", "highlighter", { hl: true })}${sw("archived", "Archived", "archive", { archived: true })}${sw("needs", "Needs details", "circle-alert", { needs: true })}</div></section>
      <section class="stack-sm"><h3 class="t-label">Saved</h3><div class="cluster">${dates}</div></section>
      <section class="stack-sm"><h3 class="t-label">Sites and subreddits</h3><div class="cluster">${sites}</div></section>
      <section class="stack-sm"><h3 class="t-label">Tags</h3>${U.searchField({ id: "tag-q", value: S.tagQ, placeholder: "Search tags" })}<div class="cluster" id="tag-list">${tagChips()}</div></section>
      <section class="stack-sm"><h3 class="t-label">Categories</h3><div class="list">${catOpts}</div></section>
    </div>`,
    foot: `${U.button({ label: "Clear all", variant: "ghost", "data-act": "clear-all" })}${U.button({ label: `Show ${results().length} bookmarks`, variant: "primary", block: true, "data-act": "close-sheet" })}`,
  });
};
const refreshFilters = () => { const y = U.sheetBody()?.scrollTop; filtersSheet(); if (U.sheetBody()) U.sheetBody().scrollTop = y; renderHead(); };

const sortSheet = () => {
  U.openSheet({ title: "Sort", body: `<div class="menu" role="radiogroup">${[["newest", "Newest saved", "arrow-down-wide-narrow"], ["oldest", "Oldest saved", "arrow-up-narrow-wide"], ["opened", "Last opened", "history"], ["title", "Title A to Z", "arrow-down-a-z"], ["manual", "Manual order (drag)", "grip-vertical"], ["random", "Random", "shuffle"]].map(([v, l, ic]) => `<button role="radio" aria-checked="${S.sort === v}" data-act="set-sort" data-val="${v}">${icon(S.sort === v ? "check" : ic)}${l}</button>`).join("")}</div><p class="t-sm t-faint">While searching, results are always sorted by best match. Each category remembers its own sort.</p>` });
};

/* ------------------------------------------------------------------ */
/* Shared category picker: save sheet, Vivaldi popup, editing          */
/* ------------------------------------------------------------------ */
let CP = null;
const catPath = (c) => (c.parent ? catPath(cat(c.parent)) + " › " : "") + c.name;
const cpMake = (picked, sugg) => (CP = { picked: new Set(picked), sugg, q: "", inside: false, parent: null, ai: null, locked: null });
const cpHtml = () => {
  if (CP.browse) return cpTreeHtml();
  const q = CP.q.trim().toLowerCase();
  const chipFor = (id) => { const c = cat(id); return U.chip({ label: catPath(c), icon: c.emoji ? undefined : c.icon, emoji: c.emoji, selected: CP.picked.has(id), "data-act": "cp", "data-val": id }); };
  let inner;
  if (!q) {
    const ids = [...new Set([...[...CP.picked].filter((p) => !p.startsWith("new:")), ...CP.sugg])];
    const newOnes = [...CP.picked].filter((p) => p.startsWith("new:") && (!CP.ai || p !== CP.ai.key));
    inner = `<div class="cluster">${ids.map(chipFor).join("")}${newOnes.map((k) => U.chip({ label: k.slice(4), icon: "folder-plus", selected: true, "data-act": "cp", "data-val": k })).join("")}
      ${U.chip({ label: "Browse all", icon: "list-tree", "data-act": "cp-browse" })}
      ${CP.ai ? `<span class="fade-in">${U.chip({ label: CP.ai.name, icon: "sparkles", kind: "new", selected: CP.picked.has(CP.ai.key), "data-act": "cp", "data-val": CP.ai.key, "aria-label": "New category suggested by AI: " + CP.ai.name })}</span>` : ""}</div>
      ${CP.ai ? `<span class="t-xs t-faint fade-in">${icon("sparkles")} Dashed = a new category AI suggests. It's only created if you pick it.</span>` : ""}`;
  } else {
    const list = S.cats.filter((c) => !c.builtIn && catPath(c).toLowerCase().includes(q)).sort((a, b) => (b.name.toLowerCase().startsWith(q) ? 1 : 0) - (a.name.toLowerCase().startsWith(q) ? 1 : 0));
    const exact = list.some((c) => c.name.toLowerCase() === q);
    const create = exact ? "" : `<div class="cp-create"><button class="option-row" data-act="cp-create">${icon("folder-plus")}<span>Create “<b>${esc(CP.q.trim())}</b>”${CP.parent ? ` inside ${esc(cat(CP.parent).name)}` : ""}</span></button>${U.button({ label: "inside…", size: "sm", variant: "ghost", "data-act": "cp-inside" })}</div>
      ${CP.inside ? `<div class="cluster cp-parents"><span class="t-xs t-faint">Put it inside:</span>${U.chip({ label: "Top level", size: "sm", selected: !CP.parent, "data-act": "cp-parent", "data-val": "" })}${S.cats.filter((c) => !c.builtIn && !c.parent).map((c) => U.chip({ label: c.name, size: "sm", selected: CP.parent === c.id, "data-act": "cp-parent", "data-val": c.id })).join("")}</div>` : ""}`;
    inner = `<div class="list">${create}${list.map((c) => `<button class="option-row${CP.picked.has(c.id) ? " is-selected" : ""}" data-act="cp" data-val="${c.id}" aria-pressed="${CP.picked.has(c.id)}">${icon(CP.picked.has(c.id) ? "square-check-big" : "square")}<span>${c.parent ? `<span class="t-faint">${esc(cat(c.parent).name)} › </span>` : ""}${mark(c.name, [q])}</span></button>`).join("")}</div>`;
  }
  return `<div class="stack-sm" id="cp">${U.searchField({ id: "cp-q", value: CP.q, placeholder: "Search or create a category" })}${inner}</div>`;
};
const cpDraw = () => {
  const el = $("#cp"); if (!el) return;
  const had = document.activeElement?.id === "cp-q", pos = $("#cp-q")?.selectionStart;
  el.outerHTML = cpHtml(); U.refreshIcons();
  if (had) { const i = $("#cp-q"); i.focus(); try { i.setSelectionRange(pos, pos); } catch (e) {} }
};
const cpCreate = () => {
  const name = CP.q.trim(); const id = "c" + Date.now();
  S.cats.push({ id, name, icon: "folder", parent: CP.parent || undefined });
  CP.picked.add(id); CP.q = ""; CP.inside = false; CP.parent = null; cpDraw();
  U.toast(`Created “${name}”. AI will suggest an icon in Review.`, { ic: "sparkles" });
};
const resolveNew = (picked) => [...picked].map((p) => { if (!p.startsWith("new:")) return p; const id = "c" + Date.now() + p.length; S.cats.push({ id, name: p.slice(4), icon: "folder" }); return id; });

/* "Browse all": the whole category tree, search at the top */
const openBranches = new Set(["cooking"]);
const cpTreeHtml = () => {
  const q = CP.q.trim().toLowerCase();
  const all = S.cats.filter((c) => !c.builtIn);
  const kidsOf = (id) => all.filter((c) => (c.parent || null) === id);
  const desc = (id) => kidsOf(id).flatMap((k) => [k, ...desc(k.id)]);
  const hits = (c) => { return c.name.toLowerCase().includes(q) || desc(c.id).some((d) => d.name.toLowerCase().includes(q)); };
  const row = (c, lvl) => {
    if (q && !hits(c)) return "";
    const ks = kidsOf(c.id);
    const open = q ? ks.some(hits) : openBranches.has(c.id);
    const on = CP.picked.has(c.id);
    const inside = !open ? desc(c.id).filter((d) => CP.picked.has(d.id)).length : 0;
    return `<div class="tree-row" style="--lvl:${lvl}">
        ${ks.length ? `<button class="tree-arrow" data-act="cp-branch" data-val="${c.id}" aria-expanded="${open}" aria-label="${open ? "Collapse" : "Expand"} ${esc(c.name)}">${icon(open ? "chevron-down" : "chevron-right")}</button>` : `<span class="tree-arrow"></span>`}
        <button class="tree-name${on ? " is-selected" : ""}" data-act="cp" data-val="${c.id}" data-hold="${c.id}" aria-pressed="${on}"><span class="ci">${U.catGlyph(c)}</span><span class="spacer">${mark(c.name, q ? [q] : [])}${inside ? ` <span class="t-xs t-faint">(${inside}) ticked inside</span>` : ""}</span>${icon(on ? "square-check-big" : "square")}</button>
      </div>
      ${CP.holdOn === c.id ? `<div class="tree-row" style="--lvl:${lvl + 1}"><span class="tree-arrow"></span>${U.button({ label: `New inside ${c.name}`, icon: "folder-plus", size: "sm", variant: "secondary", "data-act": "cp-new-inside", "data-val": c.id })}</div>` : ""}
      ${CP.creating && CP.parent === c.id ? newRow(lvl + 1) : ""}
      ${open ? ks.map((k) => row(k, lvl + 1)).join("") : ""}`;
  };
  const newRow = (lvl) => `<div class="tree-row" style="--lvl:${lvl}"><span class="tree-arrow"></span><div class="row-x spacer"><input class="input" id="cp-newname" placeholder="New category name" aria-label="New category name">${U.button({ label: "Create", size: "sm", variant: "primary", "data-act": "cp-create-named" })}</div></div>`;
  return `<div class="stack-sm" id="cp">${U.searchField({ id: "cp-q", value: CP.q, placeholder: "Search all categories" })}
    <div class="tree">${kidsOf(null).map((c) => row(c, 0)).join("") || U.empty({ ic: "search-x", title: "No category matches", text: "Create it below." })}</div>
    ${CP.creating && !CP.parent ? newRow(0) : U.button({ label: q ? `New category “${CP.q.trim()}”` : "New category", icon: "plus", variant: "ghost", "data-act": q ? "cp-create" : "cp-new-top" })}
    <p class="t-xs t-faint">Tap a name to tick it. Ticking a parent ticks only that parent. Long-press a category for “New inside”.</p></div>`;
};
const openBrowse = () => {
  CP.browse = true; CP.q = ""; CP.holdOn = null; CP.creating = false;
  U.openSheet({ title: "All categories", body: cpHtml(), foot: U.button({ label: `Done`, variant: "primary", block: true, "data-act": "cp-browse-done" }) });
};

const catPickSheet = (ids, onDone, title = "Categories") => {
  cpMake(ids.length === 1 ? bm(ids[0]).cats : [], ["bread", "coffee", "paris", "running", "reading"]);
  const show = () => U.openSheet({ title, body: cpHtml(), foot: U.button({ label: "Done", variant: "primary", block: true, "data-act": "cp-done" }) });
  CP.back = show; show();
  catPickSheet.done = () => { U.closeSheet(true); onDone(resolveNew(CP.picked)); };
};

let ipState = null;
const iconPicker = (name, onPick) => {
  const c = S.cats.find((x) => x.name === name) || { name, icon: "folder" };
  ipState = { name, mode: "icons", q: "", sel: c.emoji ? { e: c.emoji } : { i: c.icon }, onPick };
  drawIP(true);
};
const aiIcons = (name) => ({ Bread: ["wheat", "croissant", "cookie"], "Kitchen tips": ["utensils", "chef-hat", "leaf"], Money: ["piggy-bank", "wallet", "chart-line"], "Reading list": ["book-open", "library", "notebook"], Japan: ["train-front", "mountain", "map"] }[name] || ["folder", "star", "bookmark"]);
const drawIP = (open) => {
  const st = ipState;
  const recent = ["coffee", "map-pin", "server", "footprints", "palette"];
  const q = st.q.toLowerCase();
  const match = (n) => !q || n.includes(q) || (D.iconWords[n] || "").includes(q);
  const tile = (n, ai) => `<button class="icon-tile${ai ? " is-ai" : ""}${st.sel.i === n ? " is-selected" : ""}" data-act="ip-i" data-val="${n}" aria-label="${n}${ai ? ", suggested" : ""}" title="${n}">${icon(n)}</button>`;
  const etile = (e) => `<button class="icon-tile${st.sel.e === e ? " is-selected" : ""}" data-act="ip-e" data-val="${e}" aria-label="emoji ${e}">${e}</button>`;
  const groups = st.mode === "icons"
    ? D.iconGroups.map((g) => ({ g: g.g, items: g.icons.filter(match) })).filter((g) => g.items.length).map((g) => `<div class="ip-group">${esc(g.g)}</div><div class="icon-grid">${g.items.map((n) => tile(n)).join("")}</div>`).join("")
    : D.emojiGroups.map((g) => `<div class="ip-group">${esc(g.g)}</div><div class="icon-grid">${g.icons.map(etile).join("")}</div>`).join("");
  const body = `<div class="stack">
    <div class="ip-preview"><span class="ci">${st.sel.e ? esc(st.sel.e) : icon(st.sel.i)}</span><div class="stack-tight"><b>${esc(st.name)}</b><span class="t-xs t-faint">Preview</span></div></div>
    <section class="stack-sm"><h3 class="t-label"><span class="ai-mark">${icon("sparkles")}</span> Suggested for “${esc(st.name)}”</h3><div class="icon-grid">${aiIcons(st.name).map((n) => tile(n, true)).join("")}</div></section>
    <div class="ip-jump stack-sm">${U.searchField({ id: "ipq", value: st.q, placeholder: "Search icons: bread, travel, money…" })}${U.segmented({ name: "ipmode", value: st.mode, options: [{ value: "icons", label: "Icons" }, { value: "emoji", label: "Emoji" }] })}</div>
    ${!q ? `<section><div class="ip-group">Recent</div><div class="icon-grid">${recent.map((n) => tile(n)).join("")}</div></section>` : ""}
    ${groups || U.empty({ ic: "search-x", title: "No icon matches", text: "Try a broader word, or switch to emoji." })}
  </div>`;
  if (open) U.openSheet({ title: "Choose an icon", body, foot: `${U.button({ label: "Cancel", variant: "ghost", "data-act": "close-sheet" })}${U.button({ label: "Use this icon", variant: "primary", block: true, "data-act": "ip-done" })}` });
  else { const y = U.sheetBody().scrollTop; U.sheetBody().innerHTML = body; U.sheetBody().scrollTop = y; U.refreshIcons(); }
};

/* Save sheet (phone share target). mode: new | dup | text */
let saveSt = null;
const SHARED_TEXT = "Ask the bakery on Weserstraße if they sell whole rye flour in 5 kg bags.";
const SHARED_LINK_TEXT = "This fixed my starter, look at the rye trick https://www.reddit.com/r/Sourdough/comments/1h9x?utm_source=share&utm_medium=android_app";
const fmtDT = (t) => new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const fmtD = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const systemShare = (mode) => {
  U.openSheet({ title: "Share", body: `<div class="share-row">${[["bookmark", "Shoebox", true], ["message-circle", "Messages"], ["mail", "Email"], ["copy", "Copy"], ["cloud", "Drive"], ["send", "Telegram"], ["file-text", "Notes"], ["more-horizontal", "More"]].map(([ic, l, ours]) => `<button class="share-target${ours ? " is-ours" : ""}" data-act="${ours ? "open-save" : "noop"}" data-mode="${mode}"><i>${icon(ic)}</i>${l}</button>`).join("")}</div><p class="t-xs t-faint">This is Android's own share menu, drawn here so the flow makes sense.</p>` });
};
const saveSheet = (mode) => {
  saveSt = { mode, note: "", rem: null, moreNote: false };
  cpMake(mode === "dup" ? bm("levain").cats : [], ["bread", "cooking", "coffee"]);
  if (mode === "dup") CP.locked = new Set(bm("levain").cats);
  if (mode === "textlink") saveSt.note = SHARED_LINK_TEXT.replace(/\s*https?:\/\/\S+/, "").trim();
  CP.back = () => drawSave(true);
  drawSave(true);
};
const drawSave = (open) => {
  const st = saveSt, b = bm("levain");
  setTimeout(() => { st.ticked = true; }, 0); /* the tick animates only the first time */
  const saves = b.saves;
  const banner = st.mode === "dup" ? `<button class="banner" data-act="sv-open">${icon("history")}<span><b>Already saved</b> · first on ${fmtD(saves[0].at)} · saved ${saves.length} times</span>${icon("chevron-right")}</button>
      ${b.note ? `<div class="stack-tight"><div class="note-prev${st.moreNote ? " is-open" : ""}">${b.noteHtml}</div><button class="link-btn" data-act="sv-more-note">${st.moreNote ? "less" : "more"}</button></div>` : ""}` : "";
  const item = st.mode === "textlink"
    ? `<div class="save-item">${U.thumb(b)}<div class="stack-tight"><b class="t-sm">reddit.com/r/Sourdough/comments/1h9x</b><span class="t-xs t-faint">Link found in the shared text · tracking codes removed</span></div></div>`
    : st.mode === "text"
    ? `<div class="save-item"><div class="thumb c2" aria-hidden="true">${icon("sticky-note")}</div><div class="stack-tight"><b class="t-sm">${esc(SHARED_TEXT)}</b><span class="t-xs t-faint">No link found, so it's saved as a text note. The first line is its title.</span></div></div>`
    : `<div class="save-item">${U.thumb(b)}<div class="stack-tight"><b class="t-sm">${esc(b.title)}</b><span class="t-xs t-faint">r/Sourdough · reddit.com</span></div></div>`;
  const body = `<div class="stack-lg">
    <div class="row-x">${U.iconButton({ icon: "x", label: "Cancel, don't save", "data-act": "sv-cancel" })}<b class="spacer sec-label"><span class="save-tick${st.ticked ? "" : " is-new"}" aria-hidden="true">${icon("check")}</span>${st.mode === "text" ? "Saved as a note" : "Saved to library"}${U.infoTip("It's already saved. Done, swiping the sheet away or Back all keep it. Only × cancels.")}</b></div>
    ${item}${banner}
    <section class="stack-sm"><h3 class="t-label">Categories</h3>${cpHtml()}</section>
    ${st.mode === "text" ? "" : `<section class="field"><label class="t-label" for="sv-note">What caught your eye?</label><input class="input" id="sv-note" value="${esc(st.note)}" placeholder="${st.mode === "dup" ? "Optional. Added to the note under today's date." : "Optional. Becomes the first line of the note."}">${st.mode === "textlink" ? `<span class="t-xs t-faint">The rest of the shared text was put here.</span>` : ""}</section>`}
    <section class="stack-sm"><h3 class="t-label">Remind me</h3><div class="scroll-x">${["Tonight", "Tomorrow", "Weekend", "Next week", "Pick date"].map((l) => U.chip({ label: l, icon: l === "Pick date" ? "calendar" : undefined, selected: st.rem === l, "data-act": "sv-rem", "data-val": l })).join("")}</div></section>
  </div>`;
  if (open) U.openSheet({ title: null, body, foot: U.button({ label: "Done", variant: "primary", block: true, "data-act": "sv-done" }), onclose: () => finishSave() });
  else { const y = U.sheetBody().scrollTop; U.sheetBody().innerHTML = body; U.sheetBody().scrollTop = y; U.refreshIcons(); }
};
const finishSave = () => {
  if (!saveSt) return;
  const st = saveSt; saveSt = null;
  const picked = resolveNew(CP.picked);
  const names = picked.map((p) => cat(p).name);
  const b = bm("levain");
  if (st.mode === "dup") {
    const old = { cats: [...b.cats], noteHtml: b.noteHtml, note: b.note, saves: [...b.saves] };
    undoable("Saved again", () => {
      b.cats = [...new Set([...old.cats, ...picked])]; b.saves.push({ at: Date.now(), dev: "Phone, share sheet" });
      if (st.note.trim()) { b.noteHtml += `<p class="note-dated">${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</p><p>${esc(st.note)}</p>`; b.note += "\n" + st.note; }
    }, () => Object.assign(b, old));
  } else if (st.mode === "text") {
    const n = { id: "n" + Date.now(), type: "note", title: SHARED_TEXT, site: "Note", cover: "c2", icon: "sticky-note", cats: picked, tags: [], note: SHARED_TEXT, noteHtml: `<p>${esc(SHARED_TEXT)}</p>`, saved: Date.now(), saves: [{ at: Date.now(), dev: "Phone, share sheet" }] };
    undoable("Saved as a note", () => S.bms.unshift(n), () => S.bms.splice(S.bms.indexOf(n), 1));
  } else {
    U.toast(`Saved · ${names.length ? names.join(", ") : "Inbox"}${st.rem ? ` · reminder ${st.rem.toLowerCase()}` : ""}`, { undo: () => U.toast("Removed. Nothing was saved.", { ic: "undo-2" }) });
  }
  const n = $("#host-note");
  if (n) { n.innerHTML = `You're back in the app you came from, in under a second. Details, comments and the snapshot are fetched in the background.<br><br>${U.button({ label: "Replay", icon: "rotate-ccw", size: "sm", "data-act": "go", "data-val": route() })} ${U.button({ label: "See it in the library", icon: "library", size: "sm", "data-act": "go", "data-val": "library" })}`; U.refreshIcons(); }
};

const protoMenu = () => {
  const flows = [
    ["save", "smartphone", "Save from the phone", "Share a Reddit post, search or create categories, add a note. Done, tapping outside or Back all keep it; only X cancels. Then Saved · Undo."],
    ["save-textlink", "message-circle", "Share text that contains a link", "The link is saved and the rest of the text goes into the note."],
    ["save-dup", "copy", "Share something already saved", "Banner with first save date and count, existing note, categories pre-ticked, Saved again."],
    ["save-text", "sticky-note", "Share text with no link", "It becomes a text note; the first line is its title."],
    ["new-item", "plus", "New: link or note", "One box. Paste a link, write a note, or both. The app works out which."],
    ["new-note", "notebook-pen", "Write a long note", "The formatted note editor with its 8 buttons."],
    ["browse-cats", "list-tree", "Category picker: browse all", "The full tree with search, expand and collapse, long-press for New inside."],
    ["library", "library", "Library, search and filters", "Try typing rye, cafe or a typo like levian. Tap Filters and Sort."],
    ["bm-levain", "message-square", "Reddit bookmark", "Nested comments, removed comment, links mentioned, notes, AI tags."],
    ["search-hit", "search", "Search hit inside a comment", "Search finds a word in a deep reply and jumps to it."],
    ["rediscover", "shuffle", "Rediscover", "Today's 5. Swipe or tap to keep, archive, snooze or recategorize."],
    ["insights", "chart-column", "Insights", "Your interests, habits and forgotten saves over the years. Tap any bar, square or number to dig in."],
    ["review", "list-checks", "AI suggestions review", "Approve or skip category and icon suggestions."],
    ["icons", "palette", "Category icon picker", "Right-click a category and choose Change icon. AI suggestions, search, groups, emoji."],
    ["import", "upload", "Import from Raindrop or LifeFeed", "Dry run, staging, spot-check, then live. Undo any import."],
    ["signin", "log-in", "Sign in", "Email magic link: no password."],
    ["first-run", "list-checks", "First run: Get started", "The empty Library after the first sign-in, with the Get started card."],
    ["bm-shot", "image", "Photo bookmark", "A screenshot shared from the phone. Picture and Details tabs."],
    ["bm-lease", "file", "PDF file bookmark", "A PDF shared from the phone. File and Details tabs."],
    ["bm-espresso", "git-compare", "Note edited on two devices", "Open Details: both texts are kept, each with a small grey stamp."],
    ["trash", "trash-2", "Trash", "Restore or delete forever. Empty Trash asks once."],
    ["settings", "settings", "Settings", "Rediscover count, reminder times, morning and weekly push, AI key per person, account export, backups, Trash."],
    ["extension", "chrome", "Vivaldi extension popup", "Saving from desktop."],
    ["design", "swatch-book", "Design system and dials", "Change the accent colour, corners, density, light or dark. Every screen follows."],
  ];
  U.openSheet({ title: "Prototype tour", body: `<p class="t-sm t-muted">Everything here is clickable sample data. The map button at the top of each main screen brings you back here. Open it on your phone and in Vivaldi; on a wide window it switches to the desktop layout.</p>${flows.map(([r, ic, t, d]) => `<button class="flow-row" data-act="flow" data-val="${r}">${icon(ic)}<span><b>${t}</b><span>${d}</span></span></button>`).join("")}` });
};

/* ------------------------------------------------------------------ */
/* Events                                                              */
/* ------------------------------------------------------------------ */
const undoable = (msg, apply, revert) => { apply(); render(); U.toast(msg, { undo: () => { revert(); render(); } }); };

const selectItem = () => `<button role="menuitem" data-act="select">${icon("list-checks")}Select many</button>`;
const appLinks = () => `<button role="menuitem" data-act="go" data-val="trash">${icon("trash-2")}Trash</button><button role="menuitem" data-act="go" data-val="settings">${icon("settings")}Settings</button>`;
const acts = {
  "dev-out": (el) => { const i = S.devices.findIndex((d) => d.id === el.dataset.id), d = S.devices[i]; undoable(`Signed out ${d.name}`, () => S.devices.splice(i, 1), () => S.devices.splice(i, 0, d)); },
  "job-retry": (el) => { S.jobs.failed = S.jobs.failed.filter((f) => f.id !== el.dataset.id); S.jobs.waiting++; render(); U.toast("Trying again in the background"); },
  "job-retry-all": () => { S.jobs.waiting += S.jobs.failed.length; S.jobs.failed = []; render(); U.toast("Trying them all again in the background"); },
  "snap-run": () => { S.jobs.snapRunning = true; render(); U.toast("Next batch started. About 50 snapshots."); },

  "trash-restore": (el) => { const t = S.trash.find((x) => x.id === el.dataset.id), i = S.trash.indexOf(t); undoable(t.kind === "cat" ? `Restored “${t.title}” and its subcategories` : `Restored “${t.title}”`, () => S.trash.splice(i, 1), () => S.trash.splice(i, 0, t)); },
  "trash-menu": (el) => { if (el.getAttribute("aria-expanded") === "true") return U.closeMenu(); U.openMenu(el, `<button role="menuitem" class="is-danger" data-act="trash-forever" data-id="${el.dataset.id}">${icon("trash-2")}Delete forever</button>`); },
  "trash-forever": (el) => { U.closeMenu(); const t = S.trash.find((x) => x.id === el.dataset.id), i = S.trash.indexOf(t); undoable("Deleted forever", () => S.trash.splice(i, 1), () => S.trash.splice(i, 0, t)); },
  "trash-empty": () => U.openSheet({ title: `Delete ${S.trash.length} items forever?`, body: `<p class="t-sm">Everything in Trash is removed for good. This can't be undone.</p>`, foot: `${U.button({ label: "Cancel", variant: "ghost", "data-act": "close-sheet" })}${U.button({ label: "Empty Trash", variant: "danger-solid", block: true, "data-act": "trash-empty-ok" })}` }),
  "trash-empty-ok": () => { S.trash = []; U.closeSheet(true); render(); U.toast("Trash emptied"); },
  "gs-hide": () => undoable("Hidden. Get started is in Settings.", () => (S.gs.open = false), () => (S.gs.open = true)),
  "gs-show": () => { S.gs.open = true; go("first-run"); },
  "gs-ext": () => U.openSheet({ title: "Install the Vivaldi extension", body: extSteps(), foot: U.button({ label: "Done", variant: "primary", block: true, "data-act": "gs-tick", "data-id": "ext" }) }),
  "gs-android": () => U.openSheet({ title: "Install the Android app", body: androidSteps(), foot: U.button({ label: "Done", variant: "primary", block: true, "data-act": "gs-tick", "data-id": "android" }) }),
  "gs-battery": () => { U.toast("Opens Android's battery setting for Shoebox", { ic: "battery-full" }); S.gs.done.add("battery"); setTimeout(render, 600); },
  "gs-tick": (el) => { S.gs.done.add(el.dataset.id); U.closeSheet(true); render(); },
  "ins-tab": (el) => { IS.tab = el.dataset.val; IS.sel = null; go("insights"); },
  "ins-zoom": (el) => { IS.scope = el.dataset.id || null; IS.sel = null; render(); },
  "ins-seg": (el) => { const k = el.dataset.k, b = +el.dataset.b, c = el.dataset.chart; IS.sel = IS.sel && IS.sel.chart === c && IS.sel.k === k && IS.sel.b === b ? null : { chart: c, k, b }; const y = $("#main").scrollTop; render(); $("#main").scrollTop = y; },
  "ins-unsel": () => { IS.sel = null; const y = $("#main").scrollTop; render(); $("#main").scrollTop = y; },
  "ins-drill": (el) => { const d = insDrills[el.dataset.d]; if (d) openDrill(d[0], d[1]); },
  "ins-drill-key": (el) => { const r = insRange(), k = el.dataset.k; openDrill(`${scopeLabel()}${keyName(k)} · ${spanText(r)}`, recsIn(r, (x) => keyOf(x) === k)); },
  "ins-era": (el) => { const e = I.eras[+el.dataset.val]; IS.custom = { from: e.from, to: e.to }; IS.sel = null; render(); U.toast(`${e.name}: ${spanText(e)}`, { ic: "calendar-range" }); },
  "ins-uncustom": () => { IS.custom = null; IS.sel = null; render(); },
  "ins-scope-menu": (el) => { const base = IS.scope ? I.kidsOf(IS.scope) : S.cats.filter((c) => !c.parent); U.openMenu(el, `${IS.scope ? `<button role="menuitem" data-act="ins-zoom" data-id="${cat(IS.scope).parent || ""}">${icon("arrow-up")}Up one level</button><hr class="menu-sep">` : ""}${base.length ? base.map((c) => `<button role="menuitem" data-act="ins-zoom" data-id="${c.id}">${U.catGlyph(c)}${esc(c.name)}</button>`).join("") : `<span class="menu-empty">No sub-categories</span>`}`); },
  "ins-report": () => U.openSheet({ title: `${I.y(I.MONTHS - 1)} in bookmarks`, body: `<div class="stack ins-report">${U.aiNote("Written by the AI from your saves, opens and notes. Sample text.")}<h3 class="t-h3">The year of the home lab</h3><p>You saved more about self-hosting this year than in the four years before together. It started with Home Assistant in spring and turned into a small server cluster by autumn.</p><h3 class="t-h3">What you kept coming back to</h3><p>Running came back in February, as it has every year since 2019. Bread is still your most saved topic overall, but you saved half as much as in 2020.</p><h3 class="t-h3">What you let go</h3><p>You archived most of the photography bookmarks Rediscover showed you. Film scanning has not had a new save since 2021.</p><h3 class="t-h3">Worth a second look</h3><p>38 espresso grinder threads you never opened, and 14 links that people in your saved Reddit threads recommend again and again.</p></div>` }),
  "ins-brief": () => U.openSheet({ title: `Brief: ${cat(IS.scope).name}`, body: `<div class="stack ins-report">${U.aiNote("Written by the AI from the bookmarks, notes and highlights in this category. Sample text.")}<p>You have ${n(recsAll().length)} bookmarks here, saved since ${mLabel(Math.min(...recsAll().map((x) => x.m)))}. Most come from Reddit threads and a few trusted sites.</p><h3 class="t-h3">What the sources agree on</h3><p>Start simple, change one thing at a time, and write down what you changed. Most of the long threads end with the same three tips.</p><h3 class="t-h3">Where they disagree</h3><p>Whether the expensive option is worth it. The articles say yes; the Reddit comments mostly say no.</p><h3 class="t-h3">Open questions in your notes</h3><p>Two of your notes ask the same question and no bookmark answers it yet.</p></div>` }),
  "drill-back": () => { drill = null; go("insights"); },
  "drill-x": () => { drill = null; render(); },
  "drill-more": () => { drill.shown += 40; renderList(); },
  go: (el) => { U.closeSheet(true); if (el.dataset.val === "library") drill = null; go(el.dataset.val); },
  open: (el) => { setPane(true); S.hit = el.dataset.hit || null; S.detailTab = S.hit ? "reader" : "page"; S.savedTab = "comments"; if (S.hit) S.collapsed.clear(); go("bm-" + el.dataset.id); },
  "pane-close": () => { setPane(false); go("library"); },
  back: () => { S.hit = null; history.length > 1 ? history.back() : go("library"); },
  "close-sheet": () => U.closeSheet(),
  "toast-undo": () => { const t = $("#toast"); t._undo && t._undo(); U.hideToast(); },
  "toast-action": () => { const t = $("#toast"); t._action && t._action(); U.hideToast(); },
  "noop-toast": (el) => U.toast(el.dataset.msg, { ic: "info" }),
  noop: () => {},
  "clear-search": (el) => { const inp = el.closest(".search")?.querySelector("input"); if (!inp || inp.id === "q") { S.q = ""; renderHead(); $("#q")?.focus(); } else { inp.value = ""; inp.dispatchEvent(new Event("input", { bubbles: true })); $("#" + inp.id)?.focus(); } },
  "set-q": (el) => { S.q = el.dataset.val; S.searchFocus = false; renderHead(); },
  filters: filtersSheet,
  sort: sortSheet,
  "set-sort": (el) => { S.sort = el.dataset.val; U.closeSheet(); renderHead(); },
  "chip-x": (el) => { clearKey(el.dataset.key, el.dataset.val); renderHead(); },
  "clear-all": () => { S.f = { cats: placeCat() ? [placeCat()] : [], types: [], date: null, fav: false, notes: false, archived: false, rem: null, sites: [], needs: false, tags: [], unread: false, hl: false }; if ($("#sheet").classList.contains("is-open")) refreshFilters(); else renderHead(); },
  "q-fav": () => { S.f.fav = true; go("library"); },
  "q-rem": () => { S.f.rem = "upcoming"; go("library"); },
  "q-reddit": () => { S.f.types = ["reddit"]; renderHead(); },
  "q-inbox": () => { S.f.cats = ["inbox"]; renderHead(); },
  "q-notes": () => { S.f.notes = true; renderHead(); },
  "q-needs": () => { S.f.needs = true; go("library"); },
  "q-arch": () => { S.f.archived = true; go("library"); },
  "f-cat": (el) => { const v = el.dataset.val; S.f.cats = S.f.cats.includes(v) ? S.f.cats.filter((x) => x !== v) : [...S.f.cats, v]; refreshFilters(); },
  "f-type": (el) => { const v = el.dataset.val; S.f.types = S.f.types.includes(v) ? S.f.types.filter((x) => x !== v) : [...S.f.types, v]; refreshFilters(); },
  "f-tag": (el) => { const v = el.dataset.val; S.f.tags = S.f.tags.includes(v) ? S.f.tags.filter((x) => x !== v) : [...S.f.tags, v]; refreshFilters(); },
  "filter-tag": (el) => { S.f = { ...S.f, tags: [el.dataset.val] }; S.q = ""; go("library"); },
  "f-site": (el) => { const v = el.dataset.val; S.f.sites = S.f.sites.includes(v) ? S.f.sites.filter((x) => x !== v) : [...S.f.sites, v]; refreshFilters(); },
  "f-date": (el) => { S.f.date = S.f.date === el.dataset.val ? null : el.dataset.val; refreshFilters(); },
  "f-rem": (el) => { S.f.rem = S.f.rem === el.dataset.val ? null : el.dataset.val; refreshFilters(); },
  "filter-cat": (el) => { S.f = { ...S.f, cats: [el.dataset.id] }; S.q = ""; U.closeSheet(true); go(!isDesk() && (route() === "categories" || route() === "place") ? "place" : "library"); },
  /* Phone: a category opened from the Categories tab stays inside that tab, and Back returns to the tree. */
  "place-back": () => { clearKey("cats", S.f.cats[0]); go(route() === "place" ? "categories" : "library"); },
  select: () => { S.select = !S.select; S.selected.clear(); render(); },
  "toggle-sel": (el) => { const id = el.dataset.id; S.selected.has(id) ? S.selected.delete(id) : S.selected.add(id); render(); },
  "sel-archive": () => { const ids = [...S.selected]; if (!ids.length) return U.toast("Select some bookmarks first", { ic: "info" }); S.select = false; undoable(`Archived ${ids.length}`, () => ids.forEach((i) => (bm(i).archived = true)), () => ids.forEach((i) => (bm(i).archived = false))); },
  "sel-delete": () => { const ids = [...S.selected]; if (!ids.length) return U.toast("Select some bookmarks first", { ic: "info" }); S.select = false; undoable(`Moved ${ids.length} to Trash`, () => ids.forEach((i) => (bm(i).deleted = true)), () => ids.forEach((i) => (bm(i).deleted = false))); },
  "sel-cat": () => { const ids = [...S.selected]; if (!ids.length) return U.toast("Select some bookmarks first", { ic: "info" }); catPickSheet(ids, (cs) => { ids.forEach((i) => { const b = bm(i); cs.forEach((c) => !b.cats.includes(c) && b.cats.push(c)); }); S.select = false; render(); U.toast(`Added ${ids.length} bookmarks`); }); },
  "sel-tag": () => U.toast("Opens the tag list, same as categories", { ic: "info" }),
  fav: (el) => { const b = bm(el.dataset.id); b.fav = !b.fav; render(); },
  archive: (el) => { const b = bm(el.dataset.id); undoable("Archived", () => (b.archived = true), () => (b.archived = false)); if (!isDesk()) go("library"); },
  delete: (el) => { const b = bm(el.dataset.id); undoable("Moved to Trash", () => (b.deleted = true), () => (b.deleted = false)); if (!isDesk()) go("library"); },
  remind: (el) => { remindFor = el.dataset.id; U.openSheet({ title: "Remind me", body: remindMenu("set-rem") + `<p class="t-xs t-faint">Arrives as a notification. From it you can open, mark done or snooze again.</p>` }); },
  "set-rem": (el) => { const b = bm(remindFor); U.closeSheet(true); if (b) { b.reminder = { when: el.dataset.val.split(" · ")[0], state: "upcoming" }; render(); } U.toast(`Reminder set: ${el.dataset.val}`, { ic: "bell" }); },
  "rem-done": (el) => { const b = bm(el.dataset.id); const old = b.reminder; undoable("Reminder done", () => (b.reminder = { ...old, state: "done" }), () => (b.reminder = old)); },
  "rm-tag": (el) => { const b = bm(el.dataset.id); const i = +el.dataset.i; const t = b.tags[i]; undoable(`Removed #${t.n}. AI won't add it again here.`, () => b.tags.splice(i, 1), () => b.tags.splice(i, 0, t)); },
  "add-cat": (el) => { const id = el.dataset.id; catPickSheet([id], (cs) => { bm(id).cats = cs; render(); U.toast(cs.length ? "Categories updated" : "Back in Inbox"); }); },
  cp: (el) => { if (CP.justHeld) { CP.justHeld = false; return; } const v = el.dataset.val; if (CP.locked?.has(v)) return U.toast("Re-saving never removes a category. Edit the bookmark to change it.", { ic: "info" }); CP.picked.has(v) ? CP.picked.delete(v) : CP.picked.add(v); CP.holdOn = null; cpDraw(); },
  "cp-create": () => cpCreate(),
  "cp-inside": () => { CP.inside = !CP.inside; cpDraw(); },
  "cp-parent": (el) => { CP.parent = el.dataset.val || null; cpDraw(); },
  "cp-done": () => catPickSheet.done(),
  "cp-browse": () => { U.closeSheet(true); setTimeout(openBrowse, 60); },
  "cp-browse-done": () => { CP.browse = false; CP.q = ""; CP.creating = false; CP.parent = null; U.closeSheet(true); setTimeout(() => (CP.back ? CP.back() : (render(), cpDraw())), 60); },
  "cp-branch": (el) => { const v = el.dataset.val; openBranches.has(v) ? openBranches.delete(v) : openBranches.add(v); cpDraw(); },
  "cp-new-top": () => { CP.creating = true; CP.parent = null; cpDraw(); setTimeout(() => $("#cp-newname")?.focus(), 30); },
  "cp-new-inside": (el) => { CP.creating = true; CP.parent = el.dataset.val; CP.holdOn = null; openBranches.add(el.dataset.val); cpDraw(); setTimeout(() => $("#cp-newname")?.focus(), 30); },
  "cp-create-named": () => { const v = $("#cp-newname")?.value.trim(); if (!v) return; CP.q = v; cpCreate(); CP.creating = false; },
  dtab: (el) => { S.detailTab = el.dataset.val; render(); },
  "reader-size": () => U.openSheet({ title: "Text size", body: U.segmented({ name: "rsize", value: S.readerSize, options: [{ value: "s", label: "Small" }, { value: "m", label: "Medium" }, { value: "l", label: "Large" }] }) }),
  stab: (el) => { S.savedTab = el.dataset.val; render(); },
  collapse: (el) => { const id = el.dataset.id; S.collapsed.has(id) ? S.collapsed.delete(id) : S.collapsed.add(id); const y = ($("#pane") || $("#main")).scrollTop, wy = window.scrollY; render(); ($("#pane") || $("#main")).scrollTop = y; window.scrollTo(0, wy); },
  more: () => U.toast("Shows the 23 saved replies under this comment", { ic: "info" }),
  jump: () => $("#cm-" + S.hit)?.scrollIntoView({ block: "center", behavior: "smooth" }),
  rd: (el) => rdAct(el.dataset.val),
  "rd-snooze": () => { remindFor = S.rdList[S.rd].id; U.openSheet({ title: "Snooze until", body: remindMenu("rd-snoozed") }); },
  "rd-snoozed": (el) => { U.closeSheet(true); rdAct("snooze", el.dataset.val); },
  "rd-cat": () => { const id = S.rdList[S.rd].id; catPickSheet([id], (cs) => { bm(id).cats = cs; rdAct("recat"); }, "Change categories"); },
  "rd-reset": () => { S.rd = 0; render(); },
  rv: (el) => { const r = S.review[+el.dataset.i], s = r.sugs[+el.dataset.j]; const b = bm(r.bm); const v = el.dataset.val; const name = s.new || cat(s.cat).name;
    undoable(v === "ok" ? (s.new ? `Created “${name}” and added the bookmark` : `Added to ${name}`) : "Skipped", () => { s.st = v; if (v === "ok" && s.cat) b.cats.push(s.cat); }, () => { s.st = null; if (v === "ok" && s.cat) b.cats = b.cats.filter((c) => c !== s.cat); }); },
  "rv-all": () => { const touched = []; S.review.forEach((r) => r.sugs.forEach((s) => { if (!s.st) touched.push([r, s]); }));
    undoable(`Approved ${touched.length} suggestions`, () => touched.forEach(([r, s]) => { s.st = "ok"; if (s.cat) bm(r.bm).cats.push(s.cat); }), () => touched.forEach(([r, s]) => { s.st = null; if (s.cat) bm(r.bm).cats = bm(r.bm).cats.filter((c) => c !== s.cat); })); },
  rvi: (el) => { const r = S.iconReview[+el.dataset.i]; undoable(`Icon set for ${r.cat}`, () => (r.st = "ok"), () => (r.st = null)); },
  icons: (el) => { const name = el.dataset.name || (el.dataset.id ? cat(el.dataset.id).name : "Bread"); const ri = el.dataset.ri; iconPicker(name, (sel) => { const c = S.cats.find((x) => x.name === name); if (c) { c.icon = sel.i; c.emoji = sel.e; } if (ri !== undefined) S.iconReview[+ri].st = "changed"; render(); U.toast(`Icon updated for ${name}`); }); },
  "ip-i": (el) => { ipState.sel = { i: el.dataset.val }; drawIP(); },
  "ip-e": (el) => { ipState.sel = { e: el.dataset.val }; drawIP(); },
  "ip-done": () => { U.closeSheet(true); ipState.onPick(ipState.sel); },
  "new-cat": () => { cpMake([], []); CP.back = null; openBrowse(); CP.creating = true; cpDraw(); setTimeout(() => $("#cp-newname")?.focus(), 350); },
  share: (el) => systemShare(el.dataset.mode),
  "open-save": (el) => { U.closeSheet(true); setTimeout(() => saveSheet(el.dataset.mode), 120); },
  "sv-rem": (el) => { saveSt.rem = saveSt.rem === el.dataset.val ? null : el.dataset.val; drawSave(); },
  "sv-done": () => U.closeSheet(),
  "sv-cancel": () => { saveSt = null; U.closeSheet(true); U.toast("Cancelled. Nothing was saved.", { ic: "x" }); const n = $("#host-note"); if (n) { n.innerHTML = `Cancelled with X, so nothing was saved.<br><br>${U.button({ label: "Try again", icon: "rotate-ccw", size: "sm", "data-act": "go", "data-val": "save" })}`; U.refreshIcons(); } },
  "sv-more-note": () => { saveSt.moreNote = !saveSt.moreNote; drawSave(); },
  "sv-open": () => { saveSt = null; U.closeSheet(true); S.hit = null; S.detailTab = "page"; go("bm-levain"); },
  flow: (el) => { const v = el.dataset.val; U.closeSheet(true);
    if (v === "search-hit") { S.f = { cats: [], types: [], date: null, fav: false, notes: false, archived: false, rem: null, sites: [], needs: false, tags: [], unread: false, hl: false }; S.q = "rye"; go("library"); setTimeout(() => U.toast("“rye” only appears in a reply. Tap the result to jump there.", { ic: "search" }), 300); return; }
    if (v === "import") S.imp = { src: "raindrop", step: 0 };
    if (v === "new-item") { go("library"); setTimeout(() => acts["new-item"](), 200); return; }
    if (v === "new-note") { go("library"); setTimeout(() => acts["new-note"](), 200); return; }
    if (v === "browse-cats") { go("bm-levain"); setTimeout(() => { acts["add-cat"]({ dataset: { id: "levain" } }); setTimeout(() => acts["cp-browse"](), 350); }, 250); return; }
    if (v === "icons") { go(isDesk() ? "library" : "categories"); setTimeout(() => acts.icons({ dataset: { id: "bread" } }), 250); return; }
    if (v.startsWith("bm-")) { S.hit = null; S.detailTab = "page"; }
    go(v); },
  "proto-menu": protoMenu,
  "cat-toggle": (el) => { const id = el.dataset.id, set = S.catOpen[el.closest(".cr-page") ? "page" : "side"]; set.has(id) ? set.delete(id) : set.add(id); saveCatPrefs(); render(); },
  "cat-menu": (el) => { if (el.getAttribute("aria-expanded") === "true") return U.closeMenu(); U.openMenu(el, (isDesk() || !el.closest(".lib-title") ? "" : `${selectItem()}<hr class="menu-sep">`) + catMenu(cat(el.dataset.id), false)); },
  "lib-more": (el) => { if (el.getAttribute("aria-expanded") === "true") return U.closeMenu(); U.openMenu(el, `${selectItem()}<hr class="menu-sep">${appLinks()}`); },
  "cat-rename": (el) => { const c = cat(el.dataset.id); U.openSheet({ title: "Rename category", body: `<input id="cat-newname" class="input" value="${esc(c.name)}" autocomplete="off" aria-label="Category name"><p class="new-hint">${icon("info")}<span>Bookmarks stay where they are. AI will suggest a new icon in Review.</span></p>`, foot: `${U.button({ label: "Cancel", variant: "ghost", "data-act": "close-sheet" })}${U.button({ label: "Rename", variant: "primary", block: true, "data-act": "cat-rename-save", "data-id": c.id })}` }); setTimeout(() => { const i = $("#cat-newname"); i?.focus(); i?.select(); }, 300); },
  "cat-rename-save": (el) => { const c = cat(el.dataset.id), old = c.name, name = ($("#cat-newname")?.value || "").trim(); if (!name) return U.toast("Give it a name first", { ic: "info" }); if (S.cats.some((x) => x !== c && (x.parent || null) === (c.parent || null) && x.name.toLowerCase() === name.toLowerCase())) return U.toast(`There's already a “${name}” here`, { ic: "info" }); U.closeSheet(true); if (name === old) return; undoable(`Renamed to “${name}”`, () => (c.name = name), () => (c.name = old)); },
  "cat-move": (el) => { catMv = { id: el.dataset.id, q: "" }; const c = cat(catMv.id); U.openSheet({ title: `Move “${c.name}” to…`, body: `<div class="stack-sm">${U.searchField({ id: "mv-q", value: "", placeholder: "Find a category" })}<p class="t-xs t-faint">${catHeight(c.id) >= 2 ? "It already has 3 levels inside it, so it can only go at the top level. Categories go up to 3 levels deep." : `${kids(c.id).length ? "Its subcategories move with it. " : ""}Categories go up to 3 levels deep, so some places aren't offered.`}</p><div id="mv-list">${catMoveList()}</div></div>` }); },
  "cat-move-to": (el) => { const c = cat(catMv.id), from = c.parent, to = el.dataset.val || undefined; U.closeSheet(true); if (to) { S.catOpen.side.add(to); S.catOpen.page.add(to); } saveCatPrefs(); undoable(`Moved “${c.name}” to ${to ? catPath(cat(to)) : "the top level"}`, () => (c.parent = to), () => (c.parent = from)); },
  "cat-delete": (el) => { const c = cat(el.dataset.id), ids = [c.id, ...descIds(c.id)], hit = S.bms.filter((b) => !b.deleted && b.cats.some((x) => ids.includes(x))), toInbox = hit.filter((b) => b.cats.every((x) => ids.includes(x))).length, nk = ids.length - 1;
    U.openSheet({ title: `Move “${c.name}” to Trash?`, body: `<div class="stack-sm t-sm"><p>${nk ? `Its ${nk} subcategor${nk === 1 ? "y goes" : "ies go"} to Trash with it. ` : ""}No bookmarks are deleted.</p><p>Bookmarks that are also in other categories stay there.${toInbox ? ` ${toInbox} bookmark${toInbox === 1 ? " has" : "s have"} no other category and will go back to the Inbox.` : ""}</p><p class="t-faint">You can restore it from Trash.</p></div>`, foot: `${U.button({ label: "Cancel", variant: "ghost", "data-act": "close-sheet" })}${U.button({ label: "Move to Trash", variant: "danger", block: true, "data-act": "cat-delete-ok", "data-id": c.id })}` }); },
  "cat-delete-ok": (el) => { const c = cat(el.dataset.id), ids = [c.id, ...descIds(c.id)], gone = S.cats.filter((x) => ids.includes(x.id)), before = S.bms.map((b) => [b, [...b.cats]]), wasPinned = ids.filter((i) => S.pinned.has(i)); U.closeSheet(true);
    if (S.f.cats.some((x) => ids.includes(x))) { S.f = { ...S.f, cats: [] }; go("categories"); }
    undoable(`Moved “${c.name}” to Trash`, () => { S.cats = S.cats.filter((x) => !ids.includes(x.id)); S.bms.forEach((b) => (b.cats = b.cats.filter((x) => !ids.includes(x)))); ids.forEach((i) => S.pinned.delete(i)); saveCatPrefs(); }, () => { S.cats.push(...gone); before.forEach(([b, cs]) => (b.cats = cs)); wasPinned.forEach((i) => S.pinned.add(i)); saveCatPrefs(); }); },
  "cat-pin": (el) => { const id = el.dataset.id, on = S.pinned.has(id); on ? S.pinned.delete(id) : S.pinned.add(id); saveCatPrefs(); render(); U.toast(on ? `Unpinned ${cat(id).name}` : `Pinned ${cat(id).name}`, { ic: "pin" }); },
  "side-find": () => { S.sideFind = S.sideFind === null ? "" : null; render(); if (S.sideFind !== null) setTimeout(() => $("#side-find")?.focus(), 20); },
  "new-item": () => {
    U.openSheet({ title: "New", body: `<textarea id="new-text" class="textarea new-box" rows="3" placeholder="Paste a link or start writing" aria-describedby="new-hint"></textarea><p id="new-hint" class="new-hint">${icon("info")}<span>A link becomes a bookmark. Text becomes a note. Both: the link is saved and the text is its note.</span></p>`,
      foot: U.button({ label: "Save", variant: "primary", block: true, "data-act": "new-save" }) });
    setTimeout(() => $("#new-text")?.focus(), 60);
  },
  "new-save": () => {
    const t = ($("#new-text")?.value || "").trim(); if (!t) return $("#new-text")?.focus();
    const m = t.match(/https?:\/\/\S+|(?:www\.)?[a-z0-9-]+\.[a-z]{2,}\/\S*/i), rest = m ? t.replace(m[0], "").trim() : t;
    const now = Date.now(), base = { id: "n" + now, cats: [], tags: [], saved: now, saves: [{ at: now, dev: isDesk() ? "Vivaldi, web app" : "Phone, New" }] };
    let n;
    if (m) {
      const url = m[0].replace(/^https?:\/\//, ""), site = url.split("/")[0].replace(/^www\./, ""), isR = /reddit\.com/.test(site);
      n = { ...base, type: isR ? "reddit" : "article", title: url.length > 48 ? url.slice(0, 46) + "…" : url, site, sub: isR ? (url.match(/r\/[^/]+/) || [""])[0] : undefined, cover: "c5", processing: true, note: rest, noteHtml: rest ? `<p>${esc(rest)}</p>` : "" };
    } else {
      const [first, ...more] = t.split("\n");
      n = { ...base, type: "note", title: first.slice(0, 80), site: "Note", cover: "c2", note: t, noteHtml: `<p><b>${esc(first)}</b></p>` + more.filter(Boolean).map((l) => `<p>${esc(l)}</p>`).join("") };
    }
    U.closeSheet(true);
    undoable(m ? (rest ? "Saved the link, with your text as its note" : "Saved · getting details") : "Note saved", () => S.bms.unshift(n), () => S.bms.splice(S.bms.indexOf(n), 1));
    S.detailTab = m ? "page" : "details"; S.hit = null; go("bm-" + n.id);
  },
  "new-note": () => { const n = { id: "n" + Date.now(), type: "note", title: "New note", site: "Note", cover: "c2", icon: "sticky-note", cats: [], tags: [], note: "", noteHtml: "", saved: Date.now(), saves: [{ at: Date.now(), dev: isDesk() ? "Vivaldi, web app" : "Phone, New note" }] }; S.bms.unshift(n); S.detailTab = "details"; S.hit = null; go("bm-" + n.id); setTimeout(() => $("#note")?.focus(), 150); },
  "bm-menu": (el) => { const b = bm(el.dataset.id); if (el.getAttribute("aria-expanded") === "true") return U.closeMenu(); U.openMenu(el, `<button data-act="remind" data-id="${b.id}">${icon("bell")}${b.reminder && b.reminder.state !== "done" ? "Change reminder" : "Remind me"}</button><button data-act="archive" data-id="${b.id}">${icon("archive")}Archive</button><hr class="menu-sep">${(b.type === "note" ? [] : [["link", "Open link as originally shared", b.sharedUrl ? "Opens " + b.sharedUrl : "Same as the cleaned link for this one"], ["copy", "Copy link", "Link copied"], ["refresh-cw", "Re-capture details", "Fetching details again in the background"], ["camera", "Take a new snapshot", "Snapshot queued"]]).map(([ic, l, m]) => `<button role="menuitem" data-act="noop-toast" data-id="${b.id}" data-msg="${esc(m)}">${icon(ic)}${l}</button>`).join("")}<hr class="menu-sep"><button role="menuitem" class="is-danger" data-act="delete" data-id="${b.id}">${icon("trash-2")}Move to Trash</button>`); },
  "note-open": (el) => { S.noteOpen = el.dataset.id; render(); setTimeout(() => $("#note")?.focus(), 30); },
  "rd-count": (el) => { S.rdCount = Math.min(20, Math.max(1, S.rdCount + +el.dataset.val)); S.rdList = S.rdList; render(); },
  "signin-reset": () => { S.sent = null; render(); },
  "send-link": () => { const e = $("#email"); if (!e.value.includes("@")) { e.focus(); return U.toast("Type your email address first", { ic: "info" }); } S.sent = e.value; render(); },
  "imp-src": (el) => { S.imp = { src: el.dataset.val, step: 1 }; render(); },
  "imp-go": () => { S.imp.step = S.imp.src === "lifefeed" ? 4 : 2; render(); if (S.imp.step === 2) U.toast("Notification: bookmarks and categories imported to staging", { ic: "bell" }); },
  "imp-next": () => { S.imp.step++; render(); },
  "imp-reset": () => { S.imp = { src: "raindrop", step: 0 }; render(); },
  "imp-undo": () => U.toast("Import undone. The library is back to how it was before it.", { undo: () => {}, ic: "undo-2" }),
  retry: (el) => { const b = bm(el.dataset.id); U.toast("Retrying now…", { ic: "rotate-ccw" }); setTimeout(() => { b.needsDetails = false; b.title = b.site === "instagram.com" ? "Sourdough scoring patterns, 12 ways (video)" : "Saved video"; b.type = "video"; render(); U.toast("Details found"); }, 1400); },
  "ds-hue": (el) => { KN.hue = el.dataset.val ? +el.dataset.val : null; KN.chroma = el.dataset.chroma ? +el.dataset.chroma : null; applyKnobs(); render(); },
  "ds-reset": () => { Object.assign(KN, { hue: null, chroma: null, round: null, density: 0.8, theme: "system", font: null, display: null }); applyKnobs(); render(); },
  "ds-toast": () => U.toast("Moved to Trash", { undo: () => {} }),
};
let remindFor = null;

const rdAct = (kind, extra) => {
  const card = $("#rd-card");
  const label = { keep: "Kept", archive: "Archived", snooze: `Snoozed until ${extra}`, recat: "Categories updated" }[kind];
  const b = bm(S.rdList[S.rd].id);
  if (card) { card.classList.add("is-" + kind); card.style.transform = `translateX(${kind === "archive" ? "-" : ""}120%) rotate(${kind === "archive" ? "-" : ""}6deg)`; card.style.opacity = "0"; }
  S.rdEnter = true;
  setTimeout(() => {
    const was = b.archived;
    undoable(label, () => { if (kind === "archive") b.archived = true; S.rd++; }, () => { b.archived = was; S.rd--; });
  }, 260);
};

const bindSwipe = () => {
  const c = $("#rd-card");
  if (!c) return;
  let x0 = null, dx = 0, moved = false;
  c.addEventListener("pointerdown", (e) => { x0 = e.clientX; dx = 0; moved = false; c.style.transition = "none"; });
  c.addEventListener("pointermove", (e) => { if (x0 === null) return; dx = e.clientX - x0; if (Math.abs(dx) > 6) moved = true; c.style.transform = `translateX(${dx}px) rotate(${dx / 40}deg)`; c.style.setProperty("--drag", Math.max(-1, Math.min(1, dx / 100))); });
  const end = () => { if (x0 === null) return; x0 = null; c.style.transition = ""; if (dx > 100) rdAct("keep"); else if (dx < -100) rdAct("archive"); else { c.style.transform = ""; c.style.removeProperty("--drag"); } };
  c.addEventListener("pointerup", end); c.addEventListener("pointercancel", end); c.addEventListener("pointerleave", end);
  c.addEventListener("click", (e) => { if (moved) { e.stopPropagation(); e.preventDefault(); } }, true);
};

document.addEventListener("click", (e) => {
  const seg = e.target.closest("[data-seg]");
  if (seg) {
    const n = seg.dataset.seg, v = seg.dataset.val;
    if (n === "rtab") { S.reviewTab = v; render(); }
    if (n === "ai") { S.ai = v; render(); }
    if (n === "strict") { S.strict = v; render(); }
    if (n === "theme") { KN.theme = v; applyKnobs(); render(); }
    if (n === "catsort") { S.catSort = v; render(); }
    if (n === "ins-range") { IS.range = v; IS.sel = null; render(); }
    if (n === "ins-src") { IS.src = v; const y = $("#main").scrollTop; render(); $("#main").scrollTop = y; }
    if (n === "rsize") { S.readerSize = v; U.closeSheet(true); render(); }
    if (n === "ipmode") { ipState.mode = v; drawIP(); }
    return;
  }
  const el = e.target.closest("[data-act]");
  if (!el) return;
  if (el.closest("#popmenu")) U.closeMenu();
  const f = acts[el.dataset.act];
  if (drill && f && !/^(drill-|noop|clear-search|set-q|close-sheet|toast|go)/.test(el.dataset.act)) drill = null;
  if (f) { e.preventDefault(); f(el); }
});
document.addEventListener("input", (e) => {
  const t = e.target;
  if (t.id === "side-find") { S.sideFind = t.value; $("#side-cats").innerHTML = t.value.trim() ? catFind("side", t.value) : catTree("side"); U.refreshIcons(); return; }
  if (t.id === "cat-q") { S.catQ = t.value; $("#cat-list").innerHTML = t.value.trim() ? catFind("page", t.value) : catTree("page", { showEmpty: S.showEmpty }); U.refreshIcons(); return; }
  if (t.id === "q" && / $/.test(t.value)) {
    const w = t.value.trim().split(/\s+/).pop(), rest = t.value.trim().split(/\s+/).slice(0, -1).join(" ");
    let hit = null;
    if (/^r\/\w+$/i.test(w)) { const sub = [...new Set(S.bms.map((b) => b.sub).filter(Boolean))].find((x) => x.toLowerCase() === w.toLowerCase()); if (sub) { S.f.sites = [...new Set([...S.f.sites, sub])]; hit = 1; } }
    else if (/^#\S+$/.test(w) && allTags().includes(w.slice(1).toLowerCase())) { S.f.tags = [...new Set([...S.f.tags, w.slice(1).toLowerCase()])]; hit = 1; }
    else if (/^(19|20)\d\d$/.test(w)) { S.f.year = +w; hit = 1; }
    if (hit) { S.q = rest ? rest + " " : ""; renderHead(); const q = $("#q"); q.focus(); q.setSelectionRange(q.value.length, q.value.length); return; }
  }
  if (t.id === "q") { S.q = t.value; renderList(); const clr = t.parentElement.querySelector("[data-act=clear-search], .kbd"); if (!!S.q !== !!(clr && clr.dataset.act)) { const pos = t.selectionStart; renderHead(); const q = $("#q"); q.focus(); q.setSelectionRange(pos, pos); } }
  if (t.id === "note" && e.inputType === "insertText" && e.data === " ") edShortcut();
  if (t.id === "note") { const b = bm(t.dataset.id); b.noteHtml = t.innerHTML; b.note = t.innerText; }
  if (t.id === "note") { const b = bm(t.dataset.id); if (b.type === "note") b.title = (b.note.split("\n").find((x) => x.trim()) || "New note").slice(0, 80); }
  if (t.id === "cp-q") { CP.q = t.value; cpDraw(); }
  if (t.id === "tag-q") { S.tagQ = t.value; $("#tag-list").innerHTML = tagChips(); U.refreshIcons(); }
  if (t.id === "ipq") { ipState.q = t.value; const p = t.selectionStart; drawIP(); const i = $("#ipq"); i.focus(); i.setSelectionRange(p, p); }
  if (t.id === "sv-note") saveSt.note = t.value;
  if (t.dataset.knob) { KN[t.dataset.knob] = +t.value; applyKnobs(); const lab = t.previousElementSibling?.querySelector(".t-faint"); if (lab) lab.textContent = t.value; }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "show-empty") { S.showEmpty = e.target.checked; render(); return; }
  const t = e.target;
  if (t.id && t.id.startsWith("t-")) { S.f[t.id.slice(2)] = t.checked; refreshFilters(); }
});
document.addEventListener("focusin", (e) => { if (e.target.id === "q" && !S.searchFocus) { S.searchFocus = true; if (!S.q) renderList(); } });
document.addEventListener("focusout", (e) => { if (e.target.id === "q") setTimeout(() => { if (document.activeElement?.id !== "q") { S.searchFocus = false; if (!S.q) renderList(); } }, 150); });
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName || "")) { const q = $("#q"); if (q) { e.preventDefault(); q.focus(); } }
  if (e.key === "Escape") { if ($("#sheet").classList.contains("is-open")) U.closeSheet(); else if (document.activeElement?.id === "q") document.activeElement.blur(); }
});
$("#scrim").addEventListener("click", () => U.closeSheet());

/* Note editor commands (in the real app: Tiptap) */
const edRun = (cmd) => {
  const ed = $("#note"); if (!ed) return;
  if (document.activeElement !== ed) ed.focus();
  const ex = (c, v) => document.execCommand(c, false, v);
  if (cmd === "bold") ex("bold"); else if (cmd === "italic") ex("italic"); else if (cmd === "strike") ex("strikeThrough");
  else if (cmd === "ul") ex("insertUnorderedList"); else if (cmd === "ol") ex("insertOrderedList");
  else if (cmd === "h") ex("formatBlock", document.queryCommandValue("formatBlock").toLowerCase() === "h3" ? "p" : "h3");
  else if (cmd === "link") { if (String(getSelection())) { ex("createLink", "https://example.com"); U.toast("In the app a small box asks for the address", { ic: "link" }); } else U.toast("Select some text first, then tap Link", { ic: "info" }); }
  else if (cmd === "check") { ex("insertUnorderedList"); const n = getSelection().anchorNode; const ul = (n.nodeType === 1 ? n : n.parentElement).closest("ul"); if (ul) ul.classList.toggle("checklist"); }
  ed.dispatchEvent(new Event("input", { bubbles: true }));
  edState();
};
const edShortcut = () => {
  const sel = getSelection(); if (!sel.rangeCount) return false;
  let blk = sel.anchorNode; blk = blk.nodeType === 1 ? blk : blk.parentElement;
  blk = blk.closest("p, div, h3, li") || blk;
  if (!blk || blk.id === "note" && blk.childNodes.length > 1) return false;
  const txt = (blk.id === "note" ? sel.anchorNode.textContent : blk.textContent).replace(/\u00a0/g, " ");
  const m = { "- ": "ul", "* ": "ul", "1. ": "ol", "[ ] ": "check" }[txt];
  if (!m || blk.closest("li")) return false;
  for (let i = 0; i < txt.length; i++) document.execCommand("delete");
  edRun(m); return true;
};
document.addEventListener("paste", (e) => {
  if (e.target.closest?.("#note")) { const t = e.clipboardData.getData("text/plain").trim(); if (/^https?:\/\/\S+$/.test(t)) { e.preventDefault(); document.execCommand("insertHTML", false, `<a href="${esc(t)}">${esc(t)}</a>&nbsp;`); } }
});
const edState = () => {
  const map = { bold: "bold", italic: "italic", strike: "strikeThrough" };
  document.querySelectorAll(".ed-btn").forEach((b) => { const c = map[b.dataset.ed]; if (c) b.setAttribute("aria-pressed", document.queryCommandState(c)); });
};
document.addEventListener("pointerdown", (e) => { const b = e.target.closest("[data-ed]"); if (b) { e.preventDefault(); edRun(b.dataset.ed); } });
document.addEventListener("selectionchange", () => { if (document.activeElement?.id === "note") edState(); });
document.addEventListener("click", (e) => { const li = e.target.closest(".ed ul.checklist > li"); if (li && e.offsetX < 28) { li.toggleAttribute("data-done"); const ed = $("#note"); ed.dispatchEvent(new Event("input", { bubbles: true })); } });
if (window.visualViewport) { const kb = () => document.documentElement.style.setProperty("--kb-offset", Math.max(0, innerHeight - visualViewport.height - visualViewport.offsetTop) + "px"); visualViewport.addEventListener("resize", kb); visualViewport.addEventListener("scroll", kb); }
let holdT = null;
const hold = (id) => { CP.holdOn = id; CP.justHeld = true; cpDraw(); if (navigator.vibrate) try { navigator.vibrate(10); } catch (e) {} };
document.addEventListener("pointerdown", (e) => { const h = e.target.closest("[data-hold]"); if (!h || !CP) return; clearTimeout(holdT); holdT = setTimeout(() => hold(h.dataset.hold), 500); });
["pointerup", "pointercancel", "pointerleave"].forEach((ev) => document.addEventListener(ev, () => clearTimeout(holdT)));
document.addEventListener("contextmenu", (e) => { const h = e.target.closest("[data-hold]"); if (h && CP) { e.preventDefault(); clearTimeout(holdT); hold(h.dataset.hold); CP.justHeld = false; } });

/* A bookmark always opens on its Page tab (or on the matching comment after a search hit). */
let lastBm = null;
window.addEventListener("hashchange", () => { const r = route(); if (r.startsWith("bm-") && r !== lastBm && !S.hit) S.detailTab = "page"; lastBm = r.startsWith("bm-") ? r : lastBm; U.closeSheet(true); render(); });
let wasDesk = isDesk();
window.addEventListener("resize", () => { if (isDesk() !== wasDesk) { wasDesk = isDesk(); render(); } });

loadKnobs();
applyKnobs();
render();
let seen = false;
try { seen = localStorage.getItem("proto-seen") === "1"; localStorage.setItem("proto-seen", "1"); } catch (e) {}
if (!seen && !location.hash) setTimeout(protoMenu, 400);

/* Keep info tips inside the screen: shift the bubble left if it would overflow */
document.addEventListener("focusin", (e) => {
  const t = e.target.closest?.(".tip"); if (!t) return;
  const pop = t.querySelector(".tip-pop"); t.style.removeProperty("--tip-x");
  const r = pop.getBoundingClientRect(), over = r.right - (innerWidth - 12);
  if (over > 0) t.style.setProperty("--tip-x", `${-8 - over}px`);
});

/* New box: say what will happen as you type */
document.addEventListener("input", (e) => {
  if (e.target.id !== "new-text") return;
  const t = e.target.value.trim(), h = $("#new-hint span"); if (!h) return;
  const link = /https?:\/\/\S+|(?:www\.)?[a-z0-9-]+\.[a-z]{2,}\/\S*/i.test(t), text = t.replace(/https?:\/\/\S+|(?:www\.)?[a-z0-9-]+\.[a-z]{2,}\/\S*/i, "").trim();
  h.textContent = !t ? "A link becomes a bookmark. Text becomes a note. Both: the link is saved and the text is its note."
    : link && text ? "Will save the link, with your text as its note." : link ? "Will save this link as a bookmark." : "Will save as a note. The first line is its title.";
  e.target.style.height = "auto"; e.target.style.height = Math.min(e.target.scrollHeight + 2, innerHeight * 0.5) + "px";
});
document.addEventListener("keydown", (e) => { if (e.target.id === "cat-newname" && e.key === "Enter") acts["cat-rename-save"]($('[data-act="cat-rename-save"]')); });
document.addEventListener("input", (e) => { if (e.target.id === "mv-q" && catMv) { catMv.q = e.target.value; $("#mv-list").innerHTML = catMoveList(); U.refreshIcons(); } });
document.addEventListener("keydown", (e) => { if (e.target.id === "new-text" && e.key === "Enter" && (e.metaKey || e.ctrlKey)) acts["new-save"](); });

/* Right-click a category (sidebar or Categories page) to manage it */
document.addEventListener("contextmenu", (e) => {
  const row = e.target.closest("[data-cat]"); if (!row) return;
  const c = cat(row.dataset.cat); if (!c || c.builtIn) return;
  e.preventDefault();
  const at = { getBoundingClientRect: () => ({ left: e.clientX, right: e.clientX + 1, top: e.clientY, bottom: e.clientY }), setAttribute: () => {} };
  U.openMenu(at, catMenu(c, true));
});
}

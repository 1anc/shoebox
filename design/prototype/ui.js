/* =====================================================================
   SHARED COMPONENT FUNCTIONS. Screens call these, never write their own
   markup for a button, chip, row or sheet. In the real app each one
   becomes a React component with the same name and options.
   ===================================================================== */
window.UI = (() => {
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const attrs = (a = {}) => Object.entries(a).filter(([, v]) => v !== undefined && v !== false && v !== null).map(([k, v]) => (v === true ? k : `${k}="${esc(v)}"`)).join(" ");

  const icon = (name) => `<i data-lucide="${esc(name)}" aria-hidden="true"></i>`;

  /** Button. variant: primary | secondary | ghost | danger. size: sm */
  const button = ({ label, icon: ic, variant = "secondary", size, block, ...rest }) =>
    `<button class="btn btn-${variant}${size ? " btn-" + size : ""}${block ? " btn-block" : ""}" ${attrs(rest)}>${ic ? icon(ic) : ""}${label ? `<span>${esc(label)}</span>` : ""}</button>`;

  /** Round icon-only button. Always needs a label for screen readers. */
  const iconButton = ({ icon: ic, label, on, star, ...rest }) =>
    `<button class="icon-btn${on ? " is-on" : ""}${star ? " is-star" : ""}" aria-label="${esc(label)}" title="${esc(label)}" ${attrs(rest)}>${icon(ic)}</button>`;

  /** Chip. kind: default | new (AI-proposed new category) | filter */
  const chip = ({ label, icon: ic, emoji, selected, kind, count, remove, size, ...rest }) =>
    `<button class="chip${kind ? " chip-" + kind : ""}${size ? " chip-" + size : ""}${selected ? " is-selected" : ""}" aria-pressed="${selected ? "true" : "false"}" ${attrs(rest)}>${ic ? icon(ic) : ""}${emoji ? `<span class="cat-emoji">${esc(emoji)}</span>` : ""}<span>${esc(label)}</span>${count !== undefined ? `<span class="chip-count">${esc(count)}</span>` : ""}${remove ? icon("x") : ""}</button>`;

  /** Tag. AI tags look different and can be removed with one tap. */
  const tag = ({ name, ai, removable, ...rest }) =>
    `<span class="tag${ai ? " tag-ai" : ""}">${ai ? icon("sparkles") : ""}${esc(name)}${removable ? `<button class="tag-x" aria-label="Remove tag ${esc(name)}" ${attrs(rest)}>${icon("x")}</button>` : ""}</span>`;

  /** Category label shown on a bookmark */
  const catLabel = (c) => `<span class="cat">${c.emoji ? `<span class="cat-emoji">${esc(c.emoji)}</span>` : icon(c.icon || "folder")}${esc(c.name)}</span>`;
  const catGlyph = (c) => (c.emoji ? `<span class="cat-emoji">${esc(c.emoji)}</span>` : icon(c.icon || "folder"));

  /** Cover picture (sample covers are tinted blocks with an icon) */
  /* One icon per content type: used for the meta line, type filters, and the stand-in thumbnail when a bookmark has no picture. */
  const typeIcon = { reddit: "message-square", article: "file-text", video: "video", image: "image", pdf: "file", note: "sticky-note", link: "link" };
  /* Site favicon before the site name. The real app stores each site's favicon at save time; the prototype uses a letter square as a stand-in. Notes have no site, so they keep the note icon. */
  const favicon = (bm) => bm.type === "note" || bm.file ? icon(typeIcon[bm.type] || "file") : `<span class="favicon" aria-hidden="true">${esc((bm.site || "?").replace(/^www\./, "")[0].toUpperCase())}</span>`;
  const thumb = (bm, large) =>
    `<div class="thumb ${esc(bm.cover)}${large ? " thumb-lg" : ""}${bm.pic ? " has-pic" : ""}" aria-hidden="true">${bm.pic ? `<img src="${esc(bm.pic)}" alt="" loading="lazy">` : icon(typeIcon[bm.type] || "link")}</div>`;

  const status = ({ kind, label, ic }) => `<span class="status status-${kind}">${ic ? icon(ic) : `<i class="dot dot-processing"></i>`}${esc(label)}</span>`;

  const toggle = ({ id, checked, label }) =>
    `<label class="switch"><input type="checkbox" id="${esc(id)}" ${checked ? "checked" : ""} aria-label="${esc(label)}"><span></span></label>`;

  const segmented = ({ options, value, name }) =>
    `<div class="seg" role="group">${options.map((o) => `<button type="button" data-seg="${esc(name)}" data-val="${esc(o.value)}" aria-pressed="${o.value === value}">${o.icon ? icon(o.icon) : ""}${esc(o.label)}</button>`).join("")}</div>`;

  const searchField = ({ id, value, placeholder, kbd }) =>
    `<label class="search">${icon("search")}<span class="sr">Search</span><input id="${esc(id)}" type="text" inputmode="search" value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="off" enterkeyhint="search">${value ? `<button class="icon-btn" data-act="clear-search" aria-label="Clear search">${icon("x")}</button>` : kbd ? `<span class="kbd">${esc(kbd)}</span>` : ""}</label>`;

  const sectionHead = (title, right = "") => `<div class="section-head"><h2>${esc(title)}</h2><span class="spacer"></span>${right}</div>`;

  const empty = ({ ic, ill, title, text, action = "" }) =>
    `<div class="empty">${ill && window.ILL && ILL[ill] ? ILL[ill] : icon(ic)}<div class="t-h3">${esc(title)}</div><div class="t-sm">${esc(text)}</div>${action}</div>`;

  const aiNote = (text) => `<div class="ai-note">${icon("sparkles")}<div>${esc(text)}</div></div>`;

  /* ---------- Sheet (bottom sheet on phone, dialog on desktop) ---------- */
  let onClose = null;
  const openSheet = ({ title, body, foot = "", close = true, onclose }) => {
    const s = document.getElementById("sheet");
    s.innerHTML = `<div class="sheet-grip"></div>${title !== null ? `<div class="sheet-head"><h2 id="sheet-title">${esc(title)}</h2>${close ? iconButton({ icon: "x", label: "Close", "data-act": "close-sheet" }) : ""}</div>` : ""}<div class="sheet-body">${body}</div>${foot ? `<div class="sheet-foot">${foot}</div>` : ""}`;
    s.setAttribute("aria-labelledby", "sheet-title");
    onClose = onclose || null;
    requestAnimationFrame(() => { s.classList.add("is-open"); document.getElementById("scrim").classList.add("is-open"); });
    refreshIcons();
  };
  const closeSheet = (silent) => {
    document.getElementById("sheet").classList.remove("is-open");
    document.getElementById("scrim").classList.remove("is-open");
    const f = onClose; onClose = null;
    if (f && !silent) f();
  };
  /* ---------- Dropdown menu (shadcn DropdownMenu): opens under its button ---------- */
  const closeMenu = () => { const m = document.getElementById("popmenu"); if (m) m.remove(); document.querySelectorAll("[aria-expanded=true][data-menu-btn]").forEach((b) => b.setAttribute("aria-expanded", "false")); };
  const openMenu = (anchor, html) => {
    closeMenu();
    const m = document.createElement("div");
    m.id = "popmenu"; m.className = "popmenu menu"; m.setAttribute("role", "menu"); m.innerHTML = html;
    menuAt = Date.now(); document.body.appendChild(m); refreshIcons();
    anchor.setAttribute("aria-expanded", "true"); anchor.setAttribute("data-menu-btn", "");
    const a = anchor.getBoundingClientRect(), r = m.getBoundingClientRect();
    const left = Math.max(8, Math.min(anchor.tagName ? a.right - r.width : a.left, innerWidth - r.width - 8));
    let top = a.bottom + 4; if (top + r.height > innerHeight - 8) top = Math.max(8, a.top - r.height - 4);
    m.style.left = left + "px"; m.style.top = top + "px";
    m.querySelector("button")?.focus({ preventScroll: true });
  };
  document.addEventListener("pointerdown", (e) => { const m = document.getElementById("popmenu"); if (m && !m.contains(e.target) && !e.target.closest("[data-menu-btn]")) closeMenu(); }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });
  let menuAt = 0; addEventListener("scroll", () => { if (Date.now() - menuAt > 300) closeMenu(); }, true); addEventListener("resize", closeMenu);

  const sheetBody = () => document.querySelector("#sheet .sheet-body");

  /* ---------- Toast with optional Undo (6 s, per spec) ---------- */
  let tTimer;
  const toast = (msg, { undo, action, ic = "check" } = {}) => {
    const t = document.getElementById("toast");
    t.innerHTML = `${icon(ic)}<span>${esc(msg)}</span>${undo ? `<button data-act="toast-undo">Undo</button>` : action ? `<button data-act="toast-action">${esc(action.label)}</button>` : ""}`;
    t._undo = undo; t._action = action && action.run;
    t.classList.add("is-open");
    refreshIcons();
    clearTimeout(tTimer);
    tTimer = setTimeout(() => t.classList.remove("is-open"), 6000);
  };
  const hideToast = () => document.getElementById("toast").classList.remove("is-open");

  /** Note editor: formatted text, 8 buttons. On a phone the bar sits above the keyboard. */
  const EDITOR_TOOLS = [["bold", "Bold", "bold"], ["italic", "Italic", "italic"], ["strikethrough", "Strikethrough", "strike"], ["link", "Link", "link"], ["list", "Bulleted list", "ul"], ["list-ordered", "Numbered list", "ol"], ["list-todo", "Checklist", "check"], ["heading", "Heading", "h"]];
  const noteEditor = ({ id, html, placeholder, dataId }) =>
    `<div class="editor"><div class="ed-bar" role="toolbar" aria-label="Formatting">${EDITOR_TOOLS.map(([ic, l, cmd]) => `<button type="button" class="ed-btn" data-ed="${cmd}" aria-label="${l}" title="${l}" aria-pressed="false">${icon(ic)}</button>`).join("")}</div><div class="ed" id="${esc(id)}" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Note" data-id="${esc(dataId)}" data-placeholder="${esc(placeholder)}">${html}</div></div>`;

  const refreshIcons = () => { if (window.lucide) window.lucide.createIcons(); };

  /* Extra explanations live behind an (i), never as sentences on screen.
     Tap (or hover on desktop) shows the text; tapping elsewhere hides it. */
  const infoTip = (text) =>
    `<span class="tip"><button type="button" class="tip-btn" aria-label="More info">${icon("info")}</button><span class="tip-pop" role="tooltip">${esc(text)}</span></span>`;

  return { openMenu, closeMenu, infoTip, typeIcon, favicon, noteEditor, esc, attrs, icon, button, iconButton, chip, tag, catLabel, catGlyph, thumb, status, toggle, segmented, searchField, sectionHead, empty, aiNote, openSheet, closeSheet, sheetBody, toast, hideToast, refreshIcons };
})();

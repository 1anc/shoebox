/* Empty-state illustrations: our own drawings, no outside library.
   Same 1.5px round line as the Lucide icons. Colours come from tokens.css
   through classes in components.css:
     line  = --ill-line   (default stroke)
     .f    = --ill-fill   (quiet fill on the main object)
     .s    = --ill-soft   (lighter secondary lines)
     .a    = --ill-accent (the one muted accent stroke)
     .af   = --ill-accent (accent fill, for dots)
   Use through U.empty({ ill: "inbox", ... }). */
window.ILL = (() => {
  const svg = (body) =>
    `<svg class="ill" viewBox="0 0 120 96" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  return {
    /* Empty Inbox: a clear tray, a tick above it */
    inbox: svg(`
      <path class="s" d="M24 84h72"/>
      <path class="f" d="M28 52l10-22h44l10 22v20a4 4 0 0 1-4 4H32a4 4 0 0 1-4-4z"/>
      <path d="M28 52h18l4 8h20l4-8h18"/>
      <circle class="a" cx="60" cy="16" r="9"/>
      <path class="a" d="M55.5 16l3 3 6-6"/>
      <circle class="af" cx="22" cy="30" r="1.5"/>
      <circle class="af" cx="99" cy="22" r="1.5"/>`),

    /* No search results: an empty page under a magnifier */
    search: svg(`
      <path class="s" d="M24 84h72"/>
      <rect class="f" x="28" y="12" width="46" height="62" rx="4"/>
      <path class="s" d="M36 26h26M36 36h20M36 46h14" stroke-dasharray="2 4"/>
      <circle class="bg" cx="76" cy="54" r="14"/>
      <path class="a" d="M86 64l10 10"/>
      <path class="s" d="M72 50l8 8M80 50l-8 8"/>`),

    /* Review all done: a stack of cards, the top one ticked */
    review: svg(`
      <path class="s" d="M24 84h72"/>
      <rect class="s" x="36" y="18" width="52" height="38" rx="4" transform="rotate(-6 62 37)"/>
      <rect class="f" x="30" y="30" width="60" height="44" rx="4"/>
      <path class="a" d="M47 52l7 7 15-15"/>`),

    /* Trash empty: a clean bin, lid lifted, a little shine */
    trash: svg(`
      <path class="s" d="M24 84h72"/>
      <path class="f" d="M40 42l3.5 35a4 4 0 0 0 4 3.5h25a4 4 0 0 0 4-3.5L80 42"/>
      <path class="s" d="M53 50v22M67 50v22"/>
      <g transform="rotate(-12 40 36)"><path d="M34 36h52"/><path d="M52 36v-4a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4"/></g>
      <path class="a" d="M90 34l6-3M92 42h7M88 26l3-5"/>`),

    /* Offline: a crossed-out cloud, saves waiting below */
    offline: svg(`
      <path class="s" d="M24 84h72"/>
      <path class="f" d="M42 64h38a14 14 0 0 0 0-28h-2a20 20 0 0 0-38 6 11 11 0 0 0 2 22z"/>
      <path d="M34 22l52 52"/>
      <circle class="af" cx="52" cy="76" r="1.5"/>
      <circle class="af" cx="60" cy="76" r="1.5"/>
      <circle class="af" cx="68" cy="76" r="1.5"/>`),
  };
})();

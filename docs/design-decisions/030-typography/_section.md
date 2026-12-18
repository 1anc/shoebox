### Typography (decided 2026-12-13)

- 2026-12-13: Text uses a small set of named text styles ("type roles") from `tokens.css`, and nothing else: display, page, heading, title, body, control, small, section, meta, label and reader. A screen never sets its own font size or line height. A weight token may follow a role to make one piece stronger.
- 2026-12-13: Font sizes are whole pixels only, on shadcn's scale (12, 13, 14, 15, 16, 18, 20, 24, 32). The smallest is 12px.
- 2026-12-13: Body text is 15px on phone and 14px on desktop (denser).
- 2026-12-13: Three font weights only: regular, medium and semibold. No bold.
- 2026-12-13: Section headings look the same everywhere (13px semibold), for example "Browse" in the sidebar and "Account" in Settings.
- 2026-12-13: Counts and other numbers that sit in a column use equal-width digits so they line up. Running text keeps normal digits.
- 2026-12-13: The Reader tab is set for long reading: 17px text with more line spacing and its own reader font (Aa still offers smaller and larger). The Reddit post text in Reader uses the same style.
- 2026-12-13: Big titles get slightly tighter letter spacing; the gap between page title (20px) and item titles (15/14px) is clear.
- Replaced (2026-12-13): see below. The UI should feel hand-made rather than generic. The owner is comparing a different main font (Geist, Instrument Sans, Schibsted Grotesk, Hanken Grotesk, Onest) and an optional second font for titles and the Reader (Newsreader, Literata, Instrument Serif) with a font switcher on the prototype's Design system page. Open: which fonts to keep. Until they pick, Geist stays.
- 2026-12-13: The UI should feel hand-made rather than generic. Fonts: **Hanken Grotesk** for the whole UI, and **Literata** (a serif) for page titles, headings and the Reader tab. Code stays in Geist Mono. The prototype's font switcher stays for now so other fonts can still be compared.
- 2026-12-13 (final): The owner confirmed Hanken Grotesk and Literata as the final fonts. The font switcher is removed from the prototype; the Design system page now just shows the two fonts. Both are free under the SIL Open Font License.
- 2026-12-13: Small motion: the save sheet's tick pops in and draws itself; a Rediscover card shows a "Keep" or "Archive" stamp while it's swiped, and the next card rises in. All motion stays off when the system's "reduce motion" setting is on.

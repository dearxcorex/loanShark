# 02 — Furrow theme + UI base

**What to build:** The app looks like the Hallmark **Furrow** theme (https://www.usehallmark.com/themes/furrow/, tokens at `.../themes/furrow/tokens.css`). Furrow's tokens are mapped into Tailwind + shadcn/ui theme variables so every shadcn component inherits them. Also includes the two app shells: an admin shell (sidebar/top bar, desktop-first) and a borrower shell (mobile-first). The Hallmark skill may be used to verify the result (sloplint), but this is an app UI built on shadcn, not a marketing page.

Furrow token values (from the theme's tokens.css):
```
--color-paper: oklch(96% 0.011 85); --color-paper-2: oklch(99.5% 0.005 85); --color-paper-3: oklch(92% 0.016 85);
--color-ink: oklch(18% 0.006 60); --color-ink-2: oklch(28% 0.008 60); --color-muted: oklch(44% 0.012 60); --color-rule: oklch(88% 0.013 85);
--color-accent: oklch(70% 0.19 40); --color-accent-ink: oklch(18% 0.006 60); --color-accent-soft: oklch(91% 0.05 50); --color-focus: oklch(60% 0.19 40);
--color-green: oklch(48% 0.11 150); --color-green-soft: oklch(92% 0.04 150);
--color-error: oklch(52% 0.19 27); --color-success: oklch(50% 0.12 150);
--font-display: "Red Hat Display" (600, tracking -0.035em); --font-body: "Red Hat Text" (400/500); --font-outlier: "Red Hat Mono" (400/500)
--radius-card: 10px; --radius-pill: 6px; --rule-hair: 1px;
--shadow-card: 0 1px 2px oklch(18% 0.006 60 / 0.08), 0 14px 28px -16px oklch(18% 0.006 60 / 0.28);
spacing 2/4/8/12/16/24/40/64/96/144px; text xs .8125 sm .875 md 1 lg 1.25 xl 1.5625 2xl 1.953 3xl 2.441rem
ease-out cubic-bezier(0.16,1,0.3,1); durations 120/220/420ms
```

Decisions:
- **Thai text:** Red Hat has no Thai letters, so **IBM Plex Sans Thai** is the Thai fallback in every font stack.
- **Colour meanings:** tangerine accent is for buttons and highlights only. Overdue and rejected use `--color-error`. Paid and approved use green/success.
- **Numbers:** amounts use tabular numerals. Reference numbers and amounts may use Red Hat Mono.

**Blocked by:** 01 — Walking skeleton

**Status:** ready-for-agent

- [ ] Furrow tokens are defined once and consumed by Tailwind + shadcn variables; no literal colours in components
- [ ] Fonts load (Red Hat Display/Text/Mono + IBM Plex Sans Thai) and Thai text renders in Plex Thai
- [ ] shadcn base components installed (button, input, form, table, dialog, badge, card, toast, select, date picker) and they look like Furrow (radius, rules, shadow, 48px buttons)
- [ ] Status badge component with variants: paid/approved (green), partial, pending, overdue/rejected (error red)
- [ ] Money formatting helper in shared: satang → "฿1,234.50" in Thai locale, with tests
- [ ] Admin shell and borrower mobile shell render with placeholder pages; `:focus-visible` styles and reduced-motion fallbacks are present
- [ ] Thai UI copy lives in one strings module (ready for English later)

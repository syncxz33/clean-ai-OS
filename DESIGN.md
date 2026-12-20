# Your Personal OS design system

Glass over a live wallpaper, the way visionOS / Liquid Glass and Raycast do it: content floats on tinted frosted panes,
depth comes from **shadow + blur + a specular top rim**, not from heavier borders. Chrome (sidebar, titlebar) recedes;
content leads (Linear). One accent, used sparingly. Everything lives in `renderer/css/os.css`; app CSS only does layout.

Never: paint an opaque full-window background, change `--blur` / `--glass-a` / `--tint` defaults, or touch the wallpaper files.

## Rules
1. **Surfaces:** use `.section`, `.card`, `.stat`, `.toolbar` or `.glass`. Do not hand-roll `background` + `backdrop-filter`.
   Never stack glass on glass more than two levels deep (legibility drops). Inside a card, use `.well` or `--glass-soft`.
2. **Borders are quiet:** the rim (`::after`) draws the edge. For dividers use `1px var(--stroke-soft)` and only when grouping is not obvious from spacing.
3. **Concentric radii:** inner radius = outer radius - padding. Section 18 / padding 20 -> inner tiles 9-12.
4. **Accent once per view:** one primary button, the active nav pill, focus rings, selected chips. Brand colours are for AI identity only.
5. **Text is white on glass:** `--text` for content, `--muted` for secondary, `--faint` for captions. Never below `--faint`. Text over raw
   wallpaper (headings outside a card) gets the `.app h1/h2` text-shadow automatically.
6. **Spacing on a 4px grid:** use `--s1..--s8`; card padding 16, section padding 20, gap between cards 12-16, page gutter 14.
7. **Icons:** 16-18px stroke icons from `ICONS` in `shell.js` (`currentColor`, stroke 1.7). Fewer icons, only where they aid recognition.

## Tokens
| Kind | Tokens |
|---|---|
| Surfaces | `--glass` (panel), `--glass-strong` (popovers, pill, sticky headers), `--glass-soft` / `--glass-hover` / `--glass-press` (fills inside glass) |
| Edges | `--stroke-soft` .08, `--stroke` .15, `--stroke-strong` .28, `--highlight` (inset top light), `--rim` (specular gradient) |
| Text | `--text`, `--muted` (.84), `--faint` (.68) |
| Accent | `--accent` (user setting), `--accent-soft`, `--accent-line`, `--accent-text`, `--accent-glow` |
| Status | `--ok` #5fd6a0, `--warn` #f4c46c, `--err` #ff7d88, `--info` #7fb4ff |
| AI brands | `--claude` #d97757, `--codex` #10a37f (accent) + `--codex-mark` #e8e8e8 (surface), `--agy` #4f8cff |
| Fonts | `--font` (Segoe UI Variable Text), `--font-display` (headings, numbers), `--mono` (Cascadia Code) |

### Type scale
| Token | px | Weight | Use |
|---|---|---|---|
| `--fs-display` | 32 | 300-600 display | hero number, clock |
| `--fs-title` | 24 | 650, -0.02em | page title (`.page-head h1`) |
| `--fs-h2` | 17 | 600 | section title |
| `--fs-h3` | 13.5 | 600 | card title |
| `--fs-body` | 13 | 400/500 | body, list rows |
| `--fs-small` | 12 | 400/500 | secondary, labels |
| `--fs-micro` | 11 | 650 caps .08em | `.eyebrow`, captions |
Numbers: `.tnum` or `font-variant-numeric: tabular-nums`.

### Spacing, radii, elevation, motion
- Spacing: `--s1` 4, `--s2` 8, `--s3` 12, `--s4` 16, `--s5` 20, `--s6` 24, `--s7` 32, `--s8` 40.
- Radii: `--radius-xs` 6 (kbd, tiny), `--radius-sm` 9 (buttons, inputs, rows), `--radius` 14 (cards, stat, toolbar),
  `--radius-lg` 18 (sections), `--radius-xl` 24 (sidebar, big panes), `--radius-pill` (pills, chips, talk bar).
- Elevation: `--elev-1` resting tiles / toolbars, `--elev-2` (= `--shadow`) cards and sections, `--elev-3` (= `--shadow-lg`) hover lift,
  popovers, the talk pill, toasts, modals. Always pair with `var(--highlight)`.
- Motion: `--fast` .14s (hover, colour), `--med` .26s (lift, toggles), `--slow` .42s (app enter, panels).
  `--ease` for everything; `--ease-spring` only for small playful things (avatars, send button). Respect reduced motion (global rule).
  Hover lift = `translateY(-2px)` + `--elev-3`; press = `scale(.96-.995)`.

## Components (copy these)
**Page header** - top of every app.
```html
<header class="page-head"><div><div class="eyebrow">Know</div><h1>Brain</h1><p>Shared memory every AI reads.</p></div>
  <span class="spacer"></span><button class="btn">Import</button><button class="btn primary">New memory</button></header>
```
`.app-head` is the legacy name and renders the same.

**Section card** - a titled block of related content.
```html
<section class="section"><header class="section-head"><h2>Rooms</h2><span class="spacer"></span><button class="btn sm ghost">All</button></header>...</section>
```
Use `.card` (padding 16, radius 14) for smaller tiles inside grids; `.card.hoverable` / `.section.hoverable` when the whole thing is clickable.
`.card-head` + `h3` titles a card.

**Stat tile** - one number with label; put several in `.stats` (auto-fit grid, min 160px).
```html
<div class="stats"><div class="stat" data-tone="claude"><span class="stat-label">Claude today</span><b class="stat-value">1.2M</b><span class="stat-sub">tokens</span></div></div>
```
`data-tone` = claude | codex | agy tints the number; omit for neutral.

**List row** - `.list` > `.list-item` with `.ico` or `.avatar`, `.meta` (`b` title + `small` subtitle), optional `.trail` (time, chips).
Add `.active` / `aria-selected="true"` for the selected row. Row height ~44px, radius 9.

**Chip / pill** - `.chip` (+ `.accent` `.ok` `.warn` `.err` `.claude` `.codex` `.agy`). Status, tags, counts. A `<button class="chip">`
is a filter toggle; `.on` / `aria-pressed="true"` selects it. `.badge` for numeric counters on nav.

**Segmented control** - `.seg` > `button` (`.on` or `aria-pressed`). 2-5 mutually exclusive views (ranges, layouts).

**Buttons** - `.btn` default glass; `.btn.primary` (one per view, accent fill); `.btn.accent` (soft accent); `.btn.ghost` (toolbar icons);
`.btn.danger`; sizes `.sm` 26 / default 32 / `.lg` 40; `.btn.icon` square. `.btn-group` joins buttons.

**Input** - plain `<input>`, `<select>`, `<textarea>` are already styled (32px, dark well, accent focus ring).
`.field` > `label` + input + `.hint` for forms. `.search` wraps an input with a leading `ICONS.search`. `.switch` for booleans.

**Empty state** - every list/pane needs one.
```html
<div class="empty"><div class="empty-ico">${ICONS.hub}</div><h3>No rooms yet</h3><p>Start a room and invite Claude, Codex and Antigravity.</p><button class="btn primary">New room</button></div>
```

**AI avatar** - the identity of each AI everywhere (Hub messages, Terminal pane headers, Agents, Workflows teams, Brain sources).
```js
import { avatar, AI_TOOLS, ICONS } from '../shell.js';
avatar('claude')        // <span class="avatar claude">...</span>  30px
avatar('codex', 'sm')   // 22px; 'lg' = 40px; 'round' = circle
```
claude = terracotta tile + white spark; codex = light #e8e8e8 tile + dark glyph (green `--codex` for its meters/dots);
agy = blue tile + white "A"; shell = graphite; `.avatar.user` = accent (for the human). Add `<i class="dot live"></i>`
inside an avatar for a presence badge. `.avatars` overlaps a group (room participants). `AI_TOOLS[tool].name/.long` give labels.

**Status dot** - `.dot` + `.ok` (ready) `.live` (running, pulses) `.busy` (thinking, amber pulse) `.warn` `.err` `.idle`;
brand dots `.dot.claude/.codex/.agy` for legends.

**Toolbar** - `.toolbar` is a slim glass strip (44px) above a list or the terminal pane grid: search, `.seg`, chips, then
`.spacer`, then actions. `.toolbar .sep` is a vertical divider.

**Meter** - `.meter` > `i[style="--v:42%"]`, tones `.claude .codex .agy .warn .err`.

**Tabs** - `.tabs` > `.tab.active` (underline in accent). Prefer `.seg` for view switches; tabs for documents/panes.

**Other shared bits** - `.eyebrow`, `.well`, `.divider`, `kbd`, `.table`, `.tiles` (auto-fill 220px grid), `.row` / `.col` / `.spacer`,
`.ellipsis`, `.muted` / `.faint`, `.selectable`.

## Shell
Sidebar groups: **AI** (`build`: Home, Hub, Terminal, Canvas, Workflows), **Know** (`operate`: Brain, Agents, Usage, Workspaces),
**System**. Then **Launch** (one-click Claude / Codex / Agy / Shell terminals), Workspaces, usage meters.
Talk pill (Ctrl+K): modes Claude (terminal), Hub (`openApp('hub', { prefill, cwd })`), Team (Workflows). Hidden on Terminal, Canvas, Workflows, Hub.

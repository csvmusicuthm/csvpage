# DESIGN_TOKENS.md — CSV Music Club Store

Source of truth for values: `prototype/styles.css` (`:root`). Approved: palette option 1, font pairing A.
Status tags: **APPROVED** (from approved mockups) · **PROPOSED** (added by designer to cover contract states; needs sign-off).

## Colour
| Token | Value | Use |
|---|---|---|
| --bg | #F4F6F7 | page background |
| --ink | #16181A | text, primary outline, footer bg, pickup bar |
| --accent | #1D6E8C | primary buttons, sale banner, links (white on it ≈ 5.7:1) |
| --accent-text | #145268 | accent-coloured text on light/tint |
| --accent-tint | rgba(29,110,140,.12) | selected slot, info notice, status chip |
| --card | #fff | cards, inputs |
| --border | #DDE1E3 | card borders, dividers |
| --muted | #5B5852 | secondary text on light surfaces |
| --ink-muted | #B3B9BC | muted text on ink; input/chip borders |
| --ink-border | #3A3F43 | borders on ink |
| Semantic (PROPOSED) | ok #1F6B45 / #E6F4EC · warn #8A5A00 / #FFF4D6 · err #A12B2B / #FDECEC | notices; always paired with text, never colour alone |

### Collection rooms (APPROVED; colours are placeholders until real art arrives)
- 时光: band #F6EFE2, tile #FFF8EC, tile border #E7DCC6, green #1F4D36 (banner bg, text #FAF7F2), art oranges #E26A1B #E8923F #D9772A.
- 共鸣: band #1C1C1E, banner #000 in prototype (mockup used #1C1C1E), tile #2A2A2D (contour pattern #4A4A4F), tile border #3A3A3E, orange #FF6A2B (heading, low-stock tag), muted #C9C9CE.
- Rule: festival colours appear only inside their own room. The shell stays ink/white/blue.

## Glass (only 3 surfaces)
- Header + sticky cart bar: rgba(244,246,247,.72), blur(24px) saturate(1.4).
- Product/cart sheets: rgba(244,246,247,.78), blur(30px), top radius 28px, scrim rgba(0,0,0,.35).
- Everything else opaque. Fallback to solid --bg under `prefers-reduced-transparency` and when `backdrop-filter` unsupported (implemented in styles.css).
- No dark mode (decided).

## Typography
| Role | Family | Weight | Size / line |
|---|---|---|---|
| Headings, brand, amounts | Fredoka, then Noto Sans SC | 500/600 | h1 34, h2 24, h3 18; amount 44; pickup code 56 |
| English body | DM Sans | 400/500/700 | 15 / 1.45 |
| Chinese | Noto Sans SC (400/500/700) | | same sizes |
| Small | | | 13 (12 for footer meta) |
- Banner titles are pre-rendered artwork (images), not live text. Provide alt text.
- **Self-hosting (decided):** Fredoka 500/600 and DM Sans 400/500/700 as woff2 from `@fontsource/*`, `font-display:swap`. Chinese: use the device font stack (`"Noto Sans SC","PingFang SC","Microsoft YaHei",system-ui`) or a self-hosted Noto Sans SC subset. No Google Fonts, no third-party font requests on any page.
- Not verified in this environment: font files were not downloadable here, so screenshots use fallback fonts.

## Spacing, radius, size
- Side gutter 16 (desktop container 1200 + 32 padding). Stack gaps 12; grid gap 14/12 mobile, 20/16 desktop.
- Radius: cards 18–22 · tiles 18 · sheets 28 top · buttons pill (24) · inputs 14 · chips 22 · notices 16.
- Touch targets ≥44; buttons 48 high; size buttons 48×min 64; chips 44; inputs 48.
- Tiles 4:5. Shop grid 2 columns mobile, 4 desktop. Carousel slide 322×216 mobile, 640×340 desktop; peek next slide; dots + pause (pause button: NOT yet in prototype).

## Components
- **Primary button**: bg accent, white bold text, pill, 48h. **Secondary**: transparent, 1.5px ink border.
- **Chip** (filter/tab): 44h, unselected white + #B3B9BC border, selected ink fill.
- **Slot button**: full-width, 56 min, selected = accent border + tint; disabled 50% opacity.
- **Notice**: err / warn / ok / info variants (PROPOSED), icon + text, `role=alert` for errors, `role=status` otherwise.
- **Status chip**: accent tint pill, text = order display state.
- **Focus**: 3px accent outline, 2px offset, on every interactive element.
- **Skeleton**: #E3E7E9 blocks with same radii as the real content.
- **Money**: always `RM 25.00` (two decimals, integer sen in data).

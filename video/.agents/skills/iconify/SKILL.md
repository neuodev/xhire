---
name: iconify
description: Find, save and animate icons, brand logos, flags and emoji from Iconify for Remotion videos. Use whenever a video needs an icon or a logo.
---

# Iconify

Iconify has 200,000+ open source icons in 220+ sets: UI icons, brand logos, flags, emoji and weather. Browse every set at https://icon-sets.iconify.design.

## Workflow
1. Check `src/shared/icons/index.ts`, once it exists, and reuse an icon when one fits.
2. Search with the Iconify MCP, or the API below. Try synonyms (money, wallet, payment) and preview before choosing: search returns names only.
3. Use one set per video, two at most (for example a UI set plus logos), so stroke and style match.
4. Check the set's license (`get_icon_set`, `info.license.spdx`). Use only MIT, ISC, Apache-2.0, CC0-1.0, OFL-1.1, BSD or Unlicense. Skip CC BY, CC BY-SA, GPL, MPL and anything else.
5. Get the icon data and add one line to `src/shared/icons/index.ts` under its set's comment (add the comment for a new set). The first icon creates the file, importing `createIcon` from `@/shared/icons/icon`:
   `export const LucideWallet = createIcon({ width: 24, height: 24, body: '<body>' });`
   Name it set + icon in PascalCase. Width and height come from the icon or, when missing, the response root (default 16).
6. Look at the icon in Remotion Studio.

## Tools
MCP: `search_icons(query, limit, prefix)`, `get_icon(set, icon)`, `get_icon_set(set)`, `get_all_icon_sets()`.

The HTTP API returns the same data and handles batches:
- Search: `https://api.iconify.design/search?query=wallet&prefix=lucide&limit=64` (`prefixes=lucide,tabler` for several, limit 32 to 999)
- Icon data: `https://api.iconify.design/lucide.json?icons=wallet,bell`
- All names in a set: `https://api.iconify.design/collection?prefix=lucide&info=true`
- Preview: `https://api.iconify.design/lucide/wallet.svg` or `https://icon-sets.iconify.design/lucide/wallet/`

## Strong Sets (No Credit Needed)
| Need | Prefix (license) |
| --- | --- |
| Outline UI | `lucide` (ISC), `tabler` (MIT), `hugeicons` (MIT) |
| UI with weights or duotone | `ph` Phosphor (MIT), `fluent` (MIT) |
| Filled UI | `material-symbols` (Apache-2.0), `mingcute` (Apache-2.0) |
| Brand logos | `logos` full color (CC0), `simple-icons` one color, 3,400+ brands (CC0) |
| Flags | `circle-flags` round (MIT), `flag` rectangular (MIT) |
| Emoji | `fluent-emoji-flat` (MIT), `noto` (Apache-2.0) |
| Crypto | `cryptocurrency-color` (CC0) |

Popular sets that need credit, so skip them: `solar`, `fa6-*` Font Awesome, `twemoji`, `openmoji`, `streamline`, `game-icons`.

## Using Icons
```tsx
<LucideWallet size={96} color="#2563eb" /> // size is the height in px; width follows the icon's shape
<LucideWallet size={96} draw={progress} /> // outline icons: draws the strokes from 0 to 1
```
- Move, scale and fade icons with `interpolate()` and `spring()` like any element.
- Skip animated icons (sets like `line-md`, `svg-spinners`, `meteocons`, or any body with `<animate>`, `<style>` or `@keyframes`): their animations run on the browser clock, not the video's frames.
- `color` sets one-color icons only. Multicolor sets (logos, flags, emoji) keep their own colors.

# Brand

The Converge mark: two chevrons meeting in the middle, the role and the candidate. Each is a
13-unit stroke bent at 112°, rounded to match the UI: its ends by 0.3 of the stroke, its bend by
1.6 outside and 0.6 inside.

Each folder holds one colour: `black` (#171717, for light backgrounds) and `white` (#ffffff,
for dark ones).

- `mark.svg`: the mark alone.
- `horizontal.svg`: "Xhire", the English logo: the mark as its capital X, beside "hire" in
  Rubik.
- `arabic.svg`: the mark beside "إكس هاير" in Rubik, on the right.
- `avatar.png`: 1024px square for WhatsApp and social profiles, safe for a circle crop.

`preview/` holds the 1200×630 link previews, `ar.png` and `en.png`: that language's white
lockup on the dark canvas (#0a0a0a), 571px wide for Arabic (292px for English, the same letter
height), centred so a square crop keeps it whole.

`banner.png` heads the repository's README: 2560×800 (1280×400 at 2×), "ATS is dead." centred
in Rubik 600 at 260px, in DESIGN.md's warning colour (`lch(80 90 85)`), on #0a0a0a.

The SVGs are outlined, so none needs a font. Both lockups draw their tallest letters (the h,
the alef) 100 units tall, which every size below and `Logo` rely on. The web app's icons live
in `web/src/app` (`icon.svg`, `favicon.ico`, `apple-icon.png`) and the mark as a component in
`web/src/components/logo.tsx`.

Emails cannot show SVG, so the `xhire-assets` bucket holds each lockup as a PNG in `logo/`, a
folder per colour as here, named by language: `black/ar.png` and `black/en.png` (270 and 138
wide, on the emails' white card at half that) and `white/ar.png` and `white/en.png` (390 and 200
wide, for a dark background).

The PNGs here and in the bucket are rendered from these SVGs at the sizes above, on demand: ask
Claude to rebuild one when an SVG changes.

## Rules

- Keep clear space around the logo of at least half the mark's height.
- Do not use the mark below 12px.
- Never mirror, rotate or recolour the mark. Keep the gap between its chevrons, except in
  `horizontal.svg`, where they nearly touch to read as a capital X.

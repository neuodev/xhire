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
- `trace.svg`: the mark drawing itself on a 4s loop, for the coming-soon page; the still
  mark under reduced motion.
- `avatar.png`: 1024px square for WhatsApp and social profiles, safe for a circle crop.

`preview/` holds the 1200×630 link previews, `ar.png` and `en.png`: that language's white
lockup on the dark canvas (#0a0a0a), 571px wide for Arabic (292px for English, the same letter
height), centred so a square crop keeps it whole. Rebuilt from `brand/` (macOS, `brew install
librsvg`) with, for English, `en`, `horizontal` and `292`:

```sh
rsvg-convert -b '#0a0a0a' -w 571 white/arabic.svg -o /tmp/ar.png
sips -p 630 1200 --padColor 0A0A0A /tmp/ar.png --out preview/ar.png
```

The SVGs are outlined, so none needs a font. Both lockups draw their tallest letters (the h,
the alef) 100 units tall, which every size below and `Logo` rely on. The web app's icons live
in `web/src/app` (`icon.svg`, `favicon.ico`, `apple-icon.png`) and the mark as a component in
`web/src/components/logo.tsx`.

Emails show the logo on a dark band and cannot show SVG, so they load white PNGs from the
`xhire-assets` bucket: `logo/white/ar.png` and `logo/white/en.png`, at twice their shown size.
Rebuilt from the repository root with:

```sh
rsvg-convert -w 390 brand/white/arabic.svg -o /tmp/ar.png
rsvg-convert -w 200 brand/white/horizontal.svg -o /tmp/en.png
for l in ar en; do pnpm -C web exec wrangler r2 object put xhire-assets/logo/white/$l.png --file /tmp/$l.png --content-type image/png --remote; done
```

## Rules

- Keep clear space around the logo of at least half the mark's height.
- Do not use the mark below 12px.
- Never mirror, rotate or recolour the mark. Keep the gap between its chevrons, except in
  `horizontal.svg`, where they nearly touch to read as a capital X.

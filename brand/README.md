# Brand

The Converge mark: two chevrons meeting in the middle, the role and the candidate.

Each folder holds one colour: `black` (#171717, for light backgrounds) and `white` (#ffffff,
for dark ones).

- `mark.svg`: the mark alone.
- `horizontal.svg`: the mark beside "xhire", the default logo.
- `stacked.svg`: the mark above "xhire", for square spaces.
- `wordmark.svg`: "xhire" alone, where the mark already appears nearby.
- `arabic.svg`: the mark beside "إكس هاير", on the right.
- `trace.svg`: the mark drawing itself on a 4s loop, for the coming-soon page; the still
  mark under reduced motion.
- `speaking.svg`: the agent's voice as in our video, 7 bars rising and falling on a loop.
- `listening.svg`: the same bars, still.
- `avatar.png`: 1024px square for WhatsApp and social profiles, safe for a circle crop.

`preview/` holds the 1200×630 link previews, `ar.png` and `en.png`: that language's white
lockup on the dark canvas (#0a0a0a), 560px wide for Arabic (380px for English, the same mark
height), centred so a square crop keeps it whole. Rebuilt from `brand/` (macOS, `brew install
librsvg`) with, for English, `en`, `horizontal` and `380`:

```sh
rsvg-convert -b '#0a0a0a' -w 560 white/arabic.svg -o /tmp/ar.png
sips -p 630 1200 --padColor 0A0A0A /tmp/ar.png --out preview/ar.png
```

The SVGs are outlined, so none needs a font. The web app's icons live in `web/src/app`
(`icon.svg`, `favicon.ico`, `apple-icon.png`) and the mark as a component in
`web/src/components/logo.tsx`.

## Rules

- Keep clear space around the logo of at least half the mark's height.
- Do not use the mark below 12px.
- Never mirror, rotate, recolour or close the gap between the chevrons.

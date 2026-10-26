# Video

Videos made with Remotion and React. These rules add to the root [AGENTS.md](../AGENTS.md)
and apply to every project here.

## Layout

```text
src/
|-- index.ts       # Registers the root
|-- Root.tsx       # Registers every composition (Studio needs this exact name)
|-- shared/        # Code shared by projects
|   |-- tokens.yaml # The videos' tokens: colours, type, radii, spacing
|   |-- theme.ts   # Reads tokens.yaml, sized for a 1920x1080 frame
|   |-- fonts.ts   # Local Rubik (English and Arabic) and Geist Mono
|   \-- icons/     # SVG components from Iconify
\-- projects/      # One folder per video
public/
|-- shared/        # Files shared by projects (fonts, audio, Lottie)
\-- <project>/     # Files for one project
.agents/skills/    # Agent skills: Remotion and Iconify
```

## Commands

- Studio: `pnpm video dev`, then open the URL it prints (the first free port from 3000).
- Check: `pnpm video typecheck`.
- After adding a package (`pnpm --filter @xhire/video add <package>`), restart Studio.

## Questions

- If a requirement is ambiguous, ask before you start.
- If it is clear, do not ask. Only ask questions whose answer changes the result.

## Text

- Write minimal, concise, clear text that is easy to read and remember.
- Use sentence case in headings, labels, captions and on-screen text. Capitalize only the first
  word, proper nouns and standard acronyms. Keep official brand names and code identifiers.
- Use plain text. Bold only when a little emphasis is essential to comprehension.
- Never write an em dash or a middle dot. Use a hyphen, colon or semicolon instead.

## Design

- Videos keep the style the explainer was made in, DESIGN.md's before its move to the
  Linear-style system, until they are migrated. Its tokens live in `src/shared/tokens.yaml`.
- Use them through `src/shared/theme.ts` by name: `color("ink")`, `space("lg")`,
  `radius("md")`, `text("display-xl")` and `border`. Never ad-hoc values. Sizes come out
  doubled for 1920x1080. To change a token, change tokens.yaml.
- Fonts are local and load with `src/shared/fonts.ts`, which `text()` imports; Remotion holds
  each frame until they are ready. Do not add fonts from the internet or CSS-only.
- Text is Rubik in both languages, code Geist Mono. Arabic text sets `direction: "rtl"`.
- When the brief sets nothing else, work at 1920x1080 and 30 fps.

## Project layout

- Each video lives in `src/projects/<name>/`: `index.tsx` (the film), `components/` and
  `assets/`. File names follow the root rule: one lower-case word (`components/scene.tsx`).
- Register every composition in `src/Root.tsx` inside `<Folder name="<name>">`, with kebab-case
  ids.
- Expose only useful customization as props, with a strict zod schema passed as the
  composition's `schema` so Studio can edit them. zod here is pinned to the version Remotion
  requires (4.5.4 for 4.0.533; `npx remotion add zod` tells), not the repo's; upgrade both
  together.
- Animate only with `useCurrentFrame()`, `interpolate()` and `spring()`. CSS transitions and
  animations do not render.
- Follow the `remotion-best-practices` skill in `.agents/skills/`.

## Timeline

- Time by frames.
- Never add captions by default. Add them only when asked; when a video has narration and
  captions may help, ask first. Keep them simple: one short line at a time in plain text, no
  word-by-word highlighting. Follow the captions guide in `remotion-best-practices`.
- Give each substantial scene its own component. Put exactly one instance inside its parent
  sequence and register that same component as its standalone preview.
- Group a scene's headline, UI and overlays inside that scene, not in extra top-level sequences.
- Keep scene intervals consecutive and non-overlapping, with literal start frames and durations
  (or `Series` with literal durations). Overlap only for deliberate transitions or clearly named
  shared tracks such as music.
- Put each sequence's timing props on their own lines (Biome does this here): Studio's code
  analysis can misread single-line JSX and reset clip timing.
- Preview the actual scene component, never the whole film in a negative-offset sequence. Check
  that each scene preview matches the corresponding film frames.

## Assets

- Shared by every project: code and icons in `src/shared/`; fonts, audio and Lottie in
  `public/shared/`.
- Used by one project only: `src/projects/<name>/assets/` and `public/<name>/`.
- When a second project needs an asset, move it to shared; never copy it.
- Reuse what the rest of the repo already has instead of duplicating it. Code comes only from
  workspace packages, as a dependency (`"@xhire/common": "workspace:*"`). Data files (JSON,
  Markdown, SVG) come through `@repo/`, e.g. `import ar from "@repo/web/messages/ar.json"`;
  never import TypeScript through it, as another workspace's `@/` imports would resolve to
  this one. Components from `web` cannot be imported (they need Next.js, Tailwind and
  next-intl); rebuild them here with the theme tokens.
- Save every asset into the repo. Never load one from the internet while rendering.
- Prefer SVG icons. Reuse `src/shared/icons/`; fetch only the icons you need through the Iconify
  MCP, following `.agents/skills/iconify/SKILL.md`. Lucide by default, one style per role.

## Avoid AI slop

None of these is banned; use each only when it clearly serves the content.

- Alignment is always a bug, so check it first: one grid with consistent margins; icons
  optically centered with their text; repeated items with identical sizes and baselines;
  nothing overlapping, clipping or touching the frame edge at any frame, mid-transition
  included.
- Color follows a clear role (about 60-30-10). Gradients only where DESIGN.md puts them.
- Pills and badges only when they carry information the viewer needs; skip labels that cannot
  be false, such as "Active".
- Pulsing, glowing or bouncing only when the motion means something. No emoji, glassmorphism,
  blur or neon unless the brief asks.
- No hype words (elevate, seamless, next-generation, supercharge, unleash, empower), no text about
  how the video was made, no filler subtitle under every heading. Keep text on screen long
  enough to read twice.
- Match each entrance to its role, leave moments of stillness, and avoid aimless floating,
  drifting or wobbling.

## Check before you finish

Never report a video as done before you have looked at it.

1. Run `pnpm video typecheck` and fix every error.
2. In Studio, inspect the first and last frames, the middle of each scene and transition, and at
   least 5 random frames, for alignment, clipping, overlap and readability.
3. Fix what you find and recheck the same frames.
4. Tell the user which frames you checked and what you fixed.

Keep previews in Studio and never render or export a video; the user renders from Studio.

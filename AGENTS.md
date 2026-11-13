# Working agreements

> **Design migration in progress.** The UI is moving from the old design to [DESIGN.md](DESIGN.md),
> the design we are heading toward. Much of the UI still uses the old one. Whenever your work
> touches a UI component that still uses it, migrate that component to DESIGN.md in the same
> change, without being asked. Never build new UI in the old design.

## Workspaces

A pnpm + turbo monorepo, linted and formatted by Biome. Each workspace name is also its commit scope.

- `engine`: the backbone of the product, in TypeScript. The long-running work (screening,
  assessments, interviews, ranking, WhatsApp notifications) runs here as Temporal workflows and
  activities, shipped as a Cloudflare container image.
- `web`: Next.js on Cloudflare via OpenNext. The landing page and the dashboard, with its own server-side
  logic (auth, CRUD on D1, validation), starting engine workflows and reading their results.
- `agents`: our real-time LiveKit agents (`agents-js`), one folder each under `src/`: the
  job-creation agent first, the interviewer later. A Cloudflare container `containers` starts.
- `containers`: Cloudflare Worker (`xhire-containers`) that starts our containers on demand: the
  engine's when Temporal's Worker Controller asks, an interview's LiveKit Egress when our agent
  does (in local Docker during development), and our voice agent's, three calls each, when web seats one.
- `r2dev`: the local stack's R2 over the S3 API, a Docker image that stores into web's local bucket files,
  so Egress's recordings and Temporal's archive land in the one `xhire` bucket web and the engine read.
- `temporal`: Go build of the Temporal server, carrying our auto-scaled-workers fork (the
  `cloudflare-container` compute provider).
- `infra`: the VPS (Redis, Temporal, LiveKit) in Terraform: a DigitalOcean droplet, its data
  volume, firewall and DNS, every setting from our vault, through `pnpm infra plan|apply`.
- `scripts`: Node tooling, e.g. the Temporal token signer.
- `video`: our videos, made with Remotion in the DESIGN.md style, one folder each under
  `src/projects/`. Previewed in Remotion Studio (`pnpm video dev`); its own rules are in
  [video/VIDEO.md](video/VIDEO.md); read it before working there.
- `email`: the emails we send, as React Email templates in `src/emails/`, previewed with `pnpm email
  dev`. Styled with its own Tailwind theme (`src/tailwind.ts`), with copy in `src/messages/`. It
  only renders them (subject, HTML, text); the caller sends the result, e.g. with `sendEmail` (`api`).
- `common` (`packages/common`): utilities shared by the TypeScript workspaces.
- `api` (`packages/api`): clients for the third-party APIs any workspace calls, Cloudflare Email
  Service first. They take their secrets as parameters and never read the environment.
- `workflows` (`packages/workflows`): the layer between our backend and Temporal: the contract web
  and the engine share for each workflow (names, ids, arguments, events), and the client web reaches
  workflows with. Workflows are finite state machines, reached from outside only through signalWithStart.

Run any workspace script from the root as `pnpm <workspace> <script>`, e.g. `pnpm web dev` or
`pnpm engine test`. It goes through turbo, so the workspaces it depends on are rebuilt first.
Arguments for the script go after `--`: `pnpm scripts temporal-token -- galal`. Every workspace
script must therefore be declared as a task in `turbo.json`, and a new workspace needs its own
entry in the root `package.json` scripts.

## Code style

- Write clean, readable, maintainable code. Document it so that someone new to the codebase can
  understand what it does and decide what to change. Include examples for every edge case and
  calculation.
- Document with JSDoc (`/** … */`), so an editor shows it on hover: every function, class, method,
  type, constant and field gets its comment as JSDoc directly above it, and a file's overview is a
  JSDoc block at its top.
- Document inside bodies the same way: each group of lines that computes or decides something gets
  a JSDoc block directly above it, saying what it is, with an example in real values for every
  calculation (`4 steps → (1200 − 2 × 80 − 3 × 60) / 4 = 215 px`). A body too long to document this
  way is split into small named functions. `//` is only for a one-line aside (a tool directive, a
  pointer elsewhere).
- We are mid-migration: much of the code predates these rules, so it can mislead as a reference. Use
  `engine/scripts/plan.ts` for now. A change that touches a file brings its whole documentation up to
  them (docs, examples, bodies documented group by group) in the same change, ahead of the change itself.
- Tests come in three types, each in its own folder mirroring the source tree file for file:
  `src/models/jobs.ts` is tested in `test/unit/models/jobs.test.ts`,
  `test/integration/models/jobs.test.ts` and `test/e2e/models/jobs.test.ts`. Helpers shared by tests
  sit in `test/`, named for what they make (`test/db.ts`).
- 100% test coverage per test type, whatever it costs: unit, integration and e2e tests each cover
  all of `src/` on their own, and each writes its own coverage report that fails the run below 100%
  (`thresholds: { 100: true }`): three reports per workspace. A new workspace ships with all three.
  The engine's Temporal workflows run in a sandbox V8 coverage cannot see, so their e2e coverage is
  reported with Temporal's `@temporalio/nyc-test-coverage`.
- Test the code as it is: writing tests never changes `src/`, neither a test-only setting nor a type
  reshaped for a test's sake. A branch the rules above leave out of reach is raised with the person
  asking, not worked around in the source.
- Never mock a local module: our own code always runs in tests. Any third-party module may be faked,
  paid APIs included, in every test type.
- Never write Arabic in code: sources, tests and comments are in English. Arabic copy lives in
  `web/messages/ar.json`.
- Prefer declarative code to imperative code.
- Logic over arrays and objects is written declaratively with [remeda](https://remedajs.com)'s utils
  (`pipe`, `filter`, `pickBy`, `firstBy`, `times`…): never a loop, `reduce` or helper of our own that
  one of them already is. `containers/src/pool.ts` shows the style.
- No magic numbers. A number that means something (a threshold, a limit, a unit) is a named constant
  whose name or comment gives its unit: `if (gap > MAX_GAP_MONTHS)`, never `if (gap > 6)`. Plain
  arithmetic needs no name (`i + 1`, halving for a median).
- Enum values are lower kebab-case everywhere: TypeScript unions, Go constants' string values, SQL
  `CHECK`s, JSON payloads and API parameters (`full-time`, `awaiting-approval`, `in-progress`; never
  `full_time` or `InProgress`).
- File names are a single lower-case word; the folder carries the context (`auth/appearance.ts`, not
  `clerk-appearance.ts`). When one word can't say what the file is, nest it under folders that do:
  `docs/interview/technical/plan.md`, not `docs/technical.md`. The only exceptions are names a
  framework or tool fixes: `not-found.tsx`, `next.config.ts`, `[[...sign-in]]`, Go's `_test.go`.
- A function's name says clearly what it does: `askSonnet`, `writeJson`; never `attempt`, `keep`.
- Fields, parameters and tool inputs are named with one word when one says it; the type or object
  carries the context: an edit is `{ old, new, all: true }`, not `{ oldText, newText, replaceAll: true }`.
  When one word can't say it, nest the fields that share a word under it:
  `{ instructions: { md, html } }`, not `{ instructionsMd, instructionsHtml }`.
- A map (a `Record` or `Map`, field, parameter, variable or constant) is named for its value and its
  key, `<value>By<key>`, the value singular, ahead of the one-word rule above: `phaseByApplication`,
  `capByStage`, `PRICE_BY_STAGE`; never `phases`, `caps`, `STAGE_PRICES`.

## Backend

- **Addresses are code:** services' URLs and our Cloudflare account, D1 and bucket live in
  `packages/common/src/hosts.ts`, per environment (`hosts()`, by `env()`: localhost in development,
  `*.xhire.net` in production). Environment variables hold only secrets.
- **Temporal:** minimise workflow queries. A query is answered by a workflow worker, which replays
  the run's history when it is not cached: its cost grows with the run, and it takes the worker slots
  that move workflows forward. Read state where it is written instead: D1, which activities update,
  or the run's history, read directly (`handle.fetchHistory()`).
- **Database:** a value's rules live in zod, not in the SQL schema: no new `CHECK`, and a migration
  touching a table moves that table's existing `CHECK`s into the zod schema every write to it parses
  through, rebuilding it. `UNIQUE` indexes and foreign keys stay in SQL, as zod cannot hold them
  against concurrent writers.
- **Models:** every request to a model (Claude, Clef) keeps what it sends in R2, in a folder of its
  own in the `prompts/` of the part of the application it is about, before it is sent, so a request
  that fails or is refused is kept as well as one that answers: they are what we debug from. For
  Clef, the text (`prompt.txt`), the questions (`questions.json`) and its answer (`answer.json`); for
  Claude, the text, its schema (`schema.json`) and the whole request as sent, one per attempt or
  turn. Every key is named in `packages/common/src/storage.ts`. A new call to a model does the same.

## Tools

- Author files with the Write and Edit tools, never Bash heredocs, `sed -i` or `echo >`. Bash is for
  running things: builds, tests, git, searches. Never `npx`: run a workspace's binary with
  `pnpm exec` from inside it (`cd containers && pnpm exec wrangler …`).
- Never start a dev server (`pnpm dev`, `pnpm web dev`, `next dev`, `wrangler dev`) or the local
  stack. The user runs them; verify with typecheck, tests and lint, and hand them the command for
  anything that needs the app running.
- Run anything that takes a while (tests, typechecking, linting, builds) in the background, and keep
  working on the tasks left, or take the user's next message, while it runs. Never sit waiting on
  it; read its result once it finishes.
- Look at pages (a Storybook build, a screenshot) in headless Chrome, never a window on the user's
  screen, and close the browser the moment you are done looking (Playwright's `browser_close`).
  Stop any static server you started for it at the same time.

## Docs and tickets

- A doc (any Markdown file we write) never exceeds 250 lines, whatever it costs. When an addition
  would push it past, tighten or cut what is there, or split a topic into its own file next to it.
  Vendored docs (`video/.agents/skills/`) are exempt.
- Keep only what a reader needs to understand and decide: the rules, the reasons behind them, and an
  example for every calculation. No filler, no repetition, and nothing the code or git history
  already says.
- A ticket's description stays under 100 lines, whatever it costs. Keep it very concise and direct:
  the goal, and only what the person asking has decided. Anything they have not decided is a
  question to ask them, not a detail to fill in.
- Draft a ticket first as a Markdown file in a temp directory (`./tmp/tickets/<short-kebab-summary>.md`)
  and show it to the user. Revise that file with them until they approve it. Only then create it.

## TypeScript

- Import local modules through `@/` with no extension: `@/config`, not `./config.js`.
- A single-statement `if` goes on one line, without braces:
  `if (!value) throw new Error("TEMPORAL_API_KEY must be set");`
- A condition never does the work it tests. A call that changes something or is awaited goes into a
  `const` named for what it answers, and the `if` or ternary reads that name:
  `const applied = state.apply(signal, payload); if (!applied) log.info(…);`, never
  `if (!state.apply(signal, payload))` or `if (!(await models.dev.isScreeningDone(id)))`. A check
  that only reads a value (`isIdle(phase)`, `result.errored()`) may stay inline.
- No placeholder fallbacks (`?? ""`, `|| 0`) to paper over a missing value. Handle the missing case
  explicitly, or return `null` and let the caller decide.
- Use `safe` from `@xhire/common` instead of ad-hoc `try`/`catch`. One call that already returns a
  promise is `safe(save(row))`, never `safe(() => save(row))`; a function is for a block of several
  statements, one handed in as a value, or trying again with a policy: `safe(() => save(row), policy)`.
- Never cast (`as T`). Parse unknown data with a strict zod schema (`z.strictObject`) and derive the
  type from it (`z.infer<typeof Schema>`), not the other way round.
- An id is never a plain `string`: each kind has a branded schema in `packages/common/src/ids.ts`
  (`InterviewIdSchema`, `InterviewId`), parsed where the string enters: a request, a row, a signal.
  `interviewId: InterviewId`, `Record<ApplicationId, Phase>`; only Kysely's table types stay `string`.
- Never read an array or tuple by position with brackets: no `items[0]`, `items[i]`, or `entry[1]`
  on an `Object.entries` pair, not even when the type says it is there. Use `.at(i)` and handle the
  `undefined` it can return, or destructure (`const [key, value] = entry`). Brackets are for
  records' keys only (`answers[id]`).
- Minimise destructuring. Read an object's field where it is used (`interview.id`), never unpack it
  into locals first (`const { id, chargeId } = interview`). Destructure only a tuple's items (above)
  and a function's object parameter.
- More than three parameters, or two or more with a boolean or number among them, become one object
  parameter: `saveDraft({ orgId, createdBy, id, draft })`.
- A ternary is only for a simple expression that fits on one line. Anything longer (nested,
  multi-line, JSX branches, an `await` inside) becomes a small function or component with early returns.

## React

- Compose declaratively: a component reads as its parts (`<Header />`, `<Messages />`,
  `<Composer />`), and each part decides itself whether to render.
- No `&&` or ternaries in JSX; branch with flat early-return `if`s.
- A `.map` renders one component per item: `items.map((item) => <Item key={…} item={item} />)`,
  never inline markup.
- Shared UI (e.g. `Assistant`) takes what varies as props and embeds anywhere.
- Classes that vary by a prop or state are `cva` variants: `className={gap({ edge })}`, never a
  record of class strings (`GAPS[edge]`), a ternary or a template string to pick them; a type naming
  the variants derives from it (`VariantProps<typeof gap>["edge"]`).
- Loading is a skeleton (`components/common/skeleton.tsx`) in the shape of the content on its way,
  never a spinner or "Loading…" text; keep that text for screen readers only (`sr-only`).
- A page's tabs are a `?tab=` on its one route, never a route each. It reads only the open tab, in
  `<Suspense key={tab} fallback={<Skeleton />}>`, awaiting nothing above it but the address, as
  `loading.tsx` does not fire on a query change: `app/admin/companies/[id]/page.tsx`.
- No `{/* … */}` comments in JSX. Explain markup in a comment above the component, or move the
  commented part into a small component whose name says it.
- Every UI component has a Storybook story beside it (`call/orb.tsx` → `call/orb.stories.tsx`)
  covering every state it can be in: each variant and size (small, large…), empty, loading, error,
  long content, each its own story or a control. A change that touches a component with no story
  adds one; languages and themes come from the toolbar.

## Design and web

- All UI must follow [DESIGN.md](DESIGN.md): its colours, typography, radii, spacing and components,
  and its do's and don'ts. Use its tokens instead of ad-hoc values, and read it before building or
  changing any screen.
- The logo lives in [brand/](brand/README.md). In the web app, use `Logo` and `Mark` from
  `web/src/components/logo.tsx`, never a hand-drawn copy.
- Users never join from a phone or tablet: we expect professional knowledge workers on a computer.
- Every user-facing string exists in both `web/messages/ar.json` and `web/messages/en.json`. Arabic
  is the default locale.
- All copy follows [VOICE.md](VOICE.md): our positioning, the 80/20 Arabic rule and its word list.
  Read it before writing or changing any string.
- The locale never appears in the URL. It lives in the `locale` cookie, falling back to
  `Accept-Language`, then Arabic (`web/src/i18n`).
- Arabic is right-to-left: use logical Tailwind utilities (`ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`,
  `end-*`, `text-start`), never `ml-*`, `mr-*`, `left-*`, `right-*`, `text-left`.
- Cookie names are lower kebab-case (`locale`, `onboarding-step`).
- A placeholder is a sample of what goes in the field, in its format (an email field shows an email,
  a URL field a URL), never a prefixed example or an instruction.
- Every number shown to the user is formatted with Western digits, placeholders included: `20,000`,
  never `20000`. Number inputs format as they are typed, with `react-number-format`.
- Every feature ships with its analytics: a `data-track` id on each new button and link, and an
  event in `web/src/analytics/client.ts` for anything else worth measuring.
- Other apps write the blog's posts over Micropub, a contract they rely on:
  [docs/micropub.md](docs/micropub.md). A change to how posts are written or read there updates it.

## Dependencies and commits

- Pin exact versions (`"zod": "4.6.5"`, never `^` or `~`), so every upgrade is a deliberate manifest
  change. `savePrefix: ""` makes `pnpm add` do this; hand edits must too.
- Depend on other workspace packages with `"workspace:*"`.
- [Conventional Commits](https://www.conventionalcommits.org/): `<type>(<scope>): <summary>`, e.g.
  `feat(engine): score candidates after each interview`. Types: `feat`, `fix`, `docs`, `refactor`,
  `perf`, `test`, `build`, `ci`, `chore`.
- Scope a change to its workspace when it stays inside one; omit the scope when it spans several.
- Summary in the imperative mood, lower case, no trailing period.
- Mark breaking changes with `!` after the type/scope and a `BREAKING CHANGE:` footer.
- Never commit to `main`. Before the first commit of a change, create a branch for it off `main`
  (`git switch -c feat/waitlist-onboarding`), named `<type>/<short-kebab-summary>` after the
  change's commit type, and commit there.
- Never push; pushing is the user's call. Changes reach `main` only through a merged pull request.
- Build a larger feature in stages, laid out up front. Finish one stage, verify it (typecheck, tests,
  lint), and stop for the user's review. Commit it alone once they approve, then start the next, so
  a reviewer can follow the change commit by commit. Work from a later stage stays out of the
  current commit.

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->

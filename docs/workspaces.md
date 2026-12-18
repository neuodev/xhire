# Workspaces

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
  [video/VIDEO.md](../video/VIDEO.md); read it before working there.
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

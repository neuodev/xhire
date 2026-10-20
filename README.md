# Xhire

> Working name, until we secure a proper domain.

AI-native hiring for recruiters in the MENA region. A recruiter posts a job; Xhire screens
every applicant, sends an assessment, runs a live AI interview in Arabic or English, and
keeps the shortlist ranked, so the recruiter always knows who the best candidate they could
hire *right now* is.

All of this is done by **one agent**: the same hiring agent helps the recruiter write the job,
screens and assesses candidates, interviews them, and answers the recruiter on WhatsApp and
over MCP. It is likely to carry the company's name. How it is built internally is a separate
matter.

- **Who it is for (ICP):** we start with tech recruiters, in-house and agency, hiring in
  Egypt and the Gulf, then expand to other roles and industries.
- **Languages:** Arabic (default) and English, across the product, the interviews and the
  notifications.
- **Channels:** the web dashboard, WhatsApp (our only notification channel, and a chat
  surface for our agent), and MCP, so recruiters can ask Claude, ChatGPT or any MCP client
  what is happening in their pipeline.

## Interview lifecycle

```mermaid
flowchart LR
    A[Recruiter creates job<br/>by chatting with our agent] --> B[Unique public job link<br/>posted on LinkedIn, Wuzzuf, Indeed]
    B --> C[Candidate signs up<br/>phone number, no org]
    C --> D[Application form]
    D --> E{Screening<br/>GitHub, Behance,<br/>LinkedIn, URLs}
    E -->|rejected| X[Rejected]
    E -->|needs a human| W[Waiting for<br/>recruiter approval]
    W -->|approved| F
    W -->|declined| X
    E -->|continue| F[Assessment]
    F --> G{Assessment review}
    G -->|rejected| X
    G -->|continue| H[Live AI interview<br/>recorded]
    H --> I[Recording, transcript<br/>and report]
    I --> R[(Ranked shortlist)]
    E -.-> R
    G -.-> R
```

1. **Job creation.** The recruiter opens Xhire and creates a job. Instead of a long form,
   they chat with our agent, which drafts the description, requirements, seniority,
   assessment focus and interview rubric with them.
2. **Job link.** Each job gets a unique public link. The recruiter posts it wherever they
   source (LinkedIn, Wuzzuf, Indeed, communities). The job description is public.
3. **Candidate account.** To apply, a candidate creates an account with their phone number
   (Clerk, org-less; phone is the only sign-in method for everyone), then fills the
   application form: CV, GitHub (or Behance, Dribbble...), LinkedIn and any other links.
4. **Screening.** Submitting starts a Temporal workflow that analyses the candidate's
   GitHub (or equivalent), LinkedIn and shared URLs against the job, with one of three
   outcomes:
   - **rejected**,
   - **continue** to the next stage,
   - **waiting for approval** from the recruiter, when the signal is ambiguous.
5. **Assessment.** Approved candidates receive an assessment tailored to the job (technical
   for the tech roles we start with), solve it in their own time and submit it.
6. **Assessment review.** We analyse the submission and decide whether the candidate moves
   on.
7. **Live AI interview.** The final stage: a real-time voice interview with our agent over
   LiveKit, mixing role-specific and personal questions driven by the job's rubric. It is
   recorded; the recording, transcript and a structured report are available afterwards.
8. **Ranking.** After every stage, and especially after each interview, candidates are
   re-ranked so the recruiter always sees the best candidate they can hire now.

All of this runs in parallel for every candidate on every job. The recruiter has full
visibility at all times: in the dashboard, over WhatsApp (notifications and a chat with our
agent about their jobs), and through our MCP server.

## Architecture

```mermaid
flowchart TB
    subgraph CF[Cloudflare]
        WEB[web<br/>Next.js on OpenNext]
        CON[containers<br/>Worker]
        ENG[engine containers<br/>TypeScript, Temporal worker]
        EGR[Egress containers<br/>one per interview]
        MCP[MCP server<br/>Worker]
        D1[(D1<br/>primary DB)]
        R2[(R2<br/>CVs, recordings,<br/>archives)]
        KV[(Workers KV)]
    end
    subgraph VPS[Hostinger VPS]
        T[Temporal + UI]
        WAHA[WAHA<br/>WhatsApp]
        LK[LiveKit]
        AG[Interview agent]
    end
    WEB -->|start workflows| T
    MCP --> T
    T -->|Worker Controller wake| CON --> ENG
    ENG -->|poll tasks| T
    ENG --> D1 & R2 & KV
    ENG -->|notify| WAHA
    ENG -->|rooms, dispatch| LK
    AG <--> LK
    AG -->|wake Egress| CON --> EGR
    EGR -->|records rooms| LK
    EGR -->|recordings| R2
```

| Component | Where | Notes |
| --- | --- | --- |
| `web` | Cloudflare Workers (OpenNext) | Landing page and dashboard, Arabic and English, RTL. Its own server-side logic (auth, D1, validation); starts engine workflows and reads their results. |
| `engine` | Cloudflare Containers | Our TypeScript backend. Every workflow and activity. Woken on demand, so idle costs nothing. |
| `containers` | Cloudflare Worker | Starts our containers on demand: the engine's when Temporal's Worker Controller sees a backlog, an interview's Egress when the agent records it. |
| `temporal` | VPS | Temporal server built with our fork of auto-scaled-workers (the `cloudflare-container` compute provider). |
| Data | D1, R2, Workers KV | D1 is the primary database. R2 holds CVs, recordings and Temporal archives. |
| WhatsApp | VPS ([WAHA](https://github.com/devlikeapro/waha)) | Our only notification channel, and a chat surface for our agent. |
| Real-time | VPS ([LiveKit](https://livekit.io)) | Interview rooms; recorded by Egress, on Cloudflare Containers, to R2. |
| Auth | Clerk | Phone number only. Candidates are org-less. |

**TypeScript throughout.** The engine was first written in Go for its small images and fast
container starts. It moved to TypeScript so the whole product is one language, with the
web app and the agent sharing types and packages; a larger image (Node and the Temporal
SDK's native core) and slower cold starts are the accepted cost.

**How engines wake.** Temporal's Worker Controller watches the task queue. On a backlog it
POSTs to the `containers` Worker, which starts an engine container for the matching Worker
Deployment Version. The container runs until Cloudflare stops it (the engine class's
`sleepAfter`, 15 minutes), then the engine drains in-flight tasks and exits, so idle containers
stop costing money. Workflows are pinned to the build that started them (`engine/build.json`);
see `containers/wrangler.jsonc` for releasing a new version.

Research behind these choices (meeting agents, Arabic models and their cost, VPS sizing,
Cloudflare Containers) is in [docs/research.md](docs/research.md).

## AI and token cost

Two rules that constrain every AI feature:

1. **Quality first, especially in Arabic.** Most interviews will be in Arabic (Egyptian,
   Gulf and MSA). We use models that are fluent in it and never settle for weak ones to save
   money. Model choices are gated by an in-house evaluation on real dialect transcripts.
2. **Then drive the cost down**, without adding latency:
   - route by task: a small model for extraction and screening, a strong one for live
     interviews, the strongest only for final judgement;
   - prompt caching: the job, rubric and CV form a stable, cached prefix;
   - batch APIs (50% off) for anything not real-time: reports, re-ranking, re-scoring;
   - structured outputs instead of free text that needs a second pass;
   - rolling summaries instead of ever-growing interview transcripts in context.

Target: about **$0.04 per interview minute** all-in (speech-to-text, LLM, text-to-speech),
roughly **$1–1.5 per 30-minute interview**. See [docs/research.md](docs/research.md).

## Roadmap

Dates are targets, set on 2026-09-30. Ramadan 2027 is expected around 8 February to 9 March,
when hiring in the region slows, so the private beta runs through it and the public launch
follows Eid.

| Phase | Dates | Scope |
| --- | --- | --- |
| **0. Foundations** | 1 Oct – 16 Oct 2026 | Monorepo, CI. VPS provisioned: Temporal, Temporal UI, WAHA, LiveKit behind TLS. The containers Worker (then named invoker) deployed; first engine version woken by the Worker Controller. D1 schema v0. Clerk phone sign-in. Arabic/English shell. |
| **1. Jobs and applications** | 19 Oct – 13 Nov 2026 | Create a job by chatting with our agent. Public job pages and links. Candidate sign-up and application form, CV upload to R2. Recruiter dashboard v0. **MCP server v0** (read-only: jobs, candidates, stages). |
| **2. Screening and WhatsApp** | 16 Nov – 4 Dec 2026 | Screening workflow over GitHub, Behance, LinkedIn and other URLs; the three outcomes; recruiter approval queue. WhatsApp notifications for every stage change. |
| **3. Assessment** | 7 Dec – 24 Dec 2026 | Assessment generated per job (technical first), candidate submission, automated review and decision. |
| **Arabic evaluation** | 4 Jan – 15 Jan 2027 | Evaluate speech-to-text, LLM and text-to-speech on ~50 Egyptian and Gulf interview recordings; lock the interview stack. |
| **4. Live AI interview** | 4 Jan – 5 Feb 2027 | LiveKit rooms, our agent interviewing by voice, recording to R2, transcript and report. |
| **5. Ranking and WhatsApp chat** | 8 Feb – 26 Feb 2027 | Continuous ranking and re-ranking. Chat with our agent over WhatsApp about your jobs. MCP write tools (approve, reject, advance). |
| **Private beta** | 8 Feb – 26 Mar 2027 | 5–10 design-partner recruiters in Egypt and the Gulf, on real jobs. |
| **Public launch** | 5 Apr 2027 | Pricing, self-serve onboarding, the final name and domain. |

### Open decisions

- **Temporal persistence on the VPS.** The local stack uses SQLite, as our reference setup
  did. Temporal supports SQLite for development only; production on the VPS should use
  Postgres. Decide in phase 0.
- **The agent's language** is decided: Node, on LiveKit's agent framework (`agents-js`), on
  the VPS. It starts with job creation and grows into the interviewer in phase 4.
- **WhatsApp through WAHA** is an unofficial client, and numbers can be banned for
  unsolicited outbound messages. Message only opted-in users, and plan a move to the
  official WhatsApp Cloud API for outbound invitations.
- **The domain** is decided: Xhire (after the X-Team), at [xhire.net](https://xhire.net).

## Development

Requirements: Node 24 (`.nvmrc`), pnpm 11, Docker, and Go 1.27 for the `temporal` server
build.

```sh
./start.sh        # the whole stack: Docker services, local D1, every dev task
```

A fresh checkout needs one thing: a token for the local environment, made in our vault
([xhire.net/admin/vault](https://xhire.net/admin/vault)), in the root `.env` as `VAULT_TOKEN`
(`./start.sh` makes `.env` on its first run; add the token and run it again). Each env file then
takes every setting from one of three places:

- **its example** (`engine/.env.example`, …), version-controlled: the local stack's URLs and dev
  keys;
- **the vault**: only the keys to outside services (Clerk, Anthropic, Cloudflare, …), for the
  file's folder's workspace (`engine/.env`: engine's), else the ones for every workspace;
- **this machine**: secrets `./start.sh` makes on the first run (Temporal's API key,
  `EGRESS_TOKEN`, `VAULT_KEY`, `AGENT_TOKEN_SECRET`, `WAHA_API_KEY`) and copies to every
  workspace that shares them.

A value a file already holds is yours and stays; the vault fills only missing or empty settings
(`pnpm -s --filter @xhire/scripts vault --skip-overrides` replaces them too), and never touches
one it lacks. `./start.sh` warns about each outside service's key still empty.

```sh
pnpm install
pnpm dev          # every workspace's dev task, through turbo
pnpm typecheck    # tsc for TypeScript, go vet for the temporal build
pnpm test
pnpm lint         # Biome; `pnpm format` to fix

# One workspace: pnpm <workspace> <script> [-- args]. Dependencies are rebuilt first.
pnpm web dev
pnpm engine test
pnpm web cf-typegen
```

Local Temporal (server, UI at http://localhost:8080), r2dev standing in for R2's S3 API over
web's local bucket, and LiveKit (ws://localhost:7880), which `./start.sh` also starts with
`docker compose up -d`. Temporal checks API keys against `.temporal/jwks.json`, this machine's
key pair (`scripts/src/temporal-token.ts`); deleting `.temporal/` and running `./start.sh` again
rotates the pair and the key.

Running the engine against it: see [engine/README.md](engine/README.md).

Working agreements (commits, code style, i18n, dependencies) are in [AGENTS.md](AGENTS.md).

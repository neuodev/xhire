# Cost model

What each hiring stage costs us per candidate, and what we charge for it, in EGP. We charge
companies per candidate per stage.

The pricing simulator shows it: run `pnpm web dev` and open `/dev/pricing`. The page exists
only in development (`next dev`); everywhere else it is a 404. Edit an assumption here and
the page reloads with it; the page's own controls (price per stage, applicants,
interviewers, our share of the market) only try out prices, they change nothing here.

## Files

| File | Holds | Edit it when |
| --- | --- | --- |
| `rates.ts` | Vendor prices (USD) and the exchange rate, each with its source and date. Speech-to-text and text-to-speech are priced per model id in `@xhire/common` (`voice.ts`, shared with the agent), so a model added there fails the typecheck until it is priced here. The speech-to-speech models (`speechRateByModel`) are priced here alone, with their sources, until the agent records their cost | A vendor changes prices, the pound moves, or a voice model is added |
| `analysis.ts` | Stage 1: LinkedIn through Apify, then Clef on the LinkedIn, the CV and, with a GitHub, the repos picked, pull requests and each repo; sized from a real application's requests. Then each source's summary | The engine's analysis changes |
| `call.ts` | Stage 2: the screening call on the candidate's experience (15 minutes as planned), held by the interview's agent; only those who pass it are assessed | Our screening call design changes |
| `assessment.ts` | Stage 3: the take-home judged by one Clef request on the archived repository; sized from a real application's request. Then its summary | The engine's assessment review changes |
| `summary.ts` | A stage's summary for the recruiter: one batched Claude request reading what Clef read and found, writing English and Arabic, on Haiku unless the simulator picks Sonnet. Estimated, as no summary has run on a real application yet; every stage adds one per subject (CV, LinkedIn, GitHub, submission, each call) | Summaries run for real: re-measure from `model_usage`, task `summary` |
| `interview.ts` | Stage 4: the one-hour Arabic voice interview, and `buildCallStage()`, which builds any voice call on the voice models given (talk time, pace, turns, Arabic tokens, plan, and Clef's evaluation of the transcript) | Our interview design, vendors or assumptions change |
| `job.ts` | A whole job: applicants per job (100–250), its four stages and the share who reach each, and the gross margins the simulator offers as presets (30%, 50%, 70%) | Our funnel assumptions change, or a stage is added |
| `savings.ts` | What a company saves per job: its people's salaries, and the hiring work we take over (minutes, who, for which candidates) | Our view of the company's process or salaries changes |
| `market.ts` | Jobs posted per month on each board (LinkedIn, Wuzzuf), and our goal share of them (25%) | Our market assumptions change |
| `calc.ts` | The formulas: a Claude call, a Clef request, a per-use fee, EGP conversion, price | Rarely: only when a new kind of spend appears |
| `scenario.ts` | A simulator scenario's zod schema, apart from the model so the browser can keep one between visits without loading it | The simulator gets a new control |
| `simulate.ts` | One scenario run end to end: the job at its prices, the company's saving, the month | The simulator shows a new number |
| `components/dev/pricing/` | The simulator at `/dev/pricing`, with its own README | A new control or number to show |

## How a number is built

1. A stage lists **line items**, one per thing we pay for (a Claude call, a Clef request,
   a LinkedIn lookup). Each is worth the **USD it costs per candidate**,
   counting how many times it runs (once per repository, say).
2. Each kind of item has its formula written above its helper in `calc.ts`:
   - `buildClaudeItem()`: a Claude call, billed by token type (cached, fresh, output).
   - `buildConversationItem()`: a live Claude conversation, request by request (an answer or a
     tool call). Every request reads the conversation so far from the cache, so its cost grows with
     the square of the requests. Its pace is measured from a real interview (`interview.ts`, `agent`).
   - `buildSpeechConversationItem()`: a live conversation with a speech-to-speech model, billed in
     audio tokens, resending the session so far each turn.
   - `buildClefItem()`: a Clef request, billed on input tokens only.
   - `buildFeeItem()`: a price per unit: a profile, a minute of audio, 1,000 characters spoken.
3. Each line item says who bills it (`vendor`), every vendor paid directly: Clef through
   Cloudflare's Workers AI, Claude to Anthropic.
   The stage total converts to EGP at `rate`, a parameter: today's rate
   (`currency.rate` in `rates.ts`) or whatever rate the simulator assumes
   ($2.50 at 60 EGP → 150 EGP).
4. A stage's price is set in the simulator, and its gross margin is `(price − cost) ÷ price`,
   the cost at today's rate (220 EGP on a cost of 80.41 → 63%). Priced at a margin instead (the
   simulator's presets, and its columns at each of `grossMargins` in `job.ts`: 30%, 50%, 70%),
   the price is `cost ÷ (1 − margin)`, the cost at the higher rate we price against
   (`currency.pricing`), rounded up to a multiple of the stage's `step` EGP; at today's rate it
   then keeps more ($1 at 50% against 60 → 120 EGP, keeping (120 − 54) ÷ 120 = 55% at 54).
5. A job multiplies each stage's cost and price by the candidates who reach it
   (`applicants × share`) and subtracts cost from revenue for profit; our fixed monthly
   bills and our own infrastructure (servers, containers, storage) are left out: only what
   vendors bill per candidate counts. See `tallyJob()` in `calc.ts`.
6. A company's saving per job is the hours its recruiters and seniors would spend on that
   work, at their hourly cost, minus our price. See `estimateSavings()` in `calc.ts`.
7. A month is a job's numbers times the jobs we run: the jobs posted on LinkedIn and
   Wuzzuf, added up, times our goal share. A year is twelve such months.

## Reading tokens

A token is ~0.75 of an English word, so 1,000 tokens is about 750 words, or 1½ pages.
Arabic needs 1.5–2.5× the tokens for the same text. Thinking tokens (the model reasoning
before it answers) are billed as output.

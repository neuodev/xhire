# Cost model

What each hiring stage costs us per candidate, and what we charge for it, in EGP. We charge
companies per candidate per stage.

The pricing simulator shows it: run `pnpm web dev` and open `/dev/pricing`. The page exists
only in development (`next dev`); everywhere else it is a 404. Edit an assumption here and
the page reloads with it; the page's own controls (gross margin per stage, applicants,
interviewers, our share of the market) only try out prices, they change nothing here.

## Files

| File | Holds | Edit it when |
| --- | --- | --- |
| `rates.ts` | Vendor prices (USD), fixed monthly bills and the exchange rate, each with its source and date. Speech-to-text and text-to-speech are priced per model id in `voice.ts`, so a model added there fails the typecheck until it is priced here | A vendor changes prices, the pound moves, or a voice model is added |
| `voice.ts` | The voice models a call can run on (speech-to-text, the live Claude, text-to-speech), only those the agent can run, and the agent's defaults | The agent gains or drops a model |
| `screening.ts` | Stage 1: every assumption about a screened candidate (pages, tokens, repos and files read, rubric questions, models), then its line items | Our screening design or our assumptions change |
| `call.ts` | Stage 2: the 15–30 minute screening call on the candidate's experience, held by the interview's agent; only those who pass it are assessed | Our screening call design changes |
| `assessment.ts` | Stage 3: the take-home task, the packed repository, the one-call review and the rubric, then its line items | Our assessment design or our assumptions change |
| `interview.ts` | Stage 4: the one-hour Arabic voice interview, and `voiceCall()`, which builds any voice call on the voice models given (talk time, pace, turns, Arabic tokens, recording, servers, plan and report) | Our interview design, vendors or assumptions change |
| `job.ts` | A whole job: applicants per job (100–250), its four stages and the share who reach each, and the gross margins the simulator offers as presets (30%, 50%, 70%) | Our funnel assumptions change, or a stage is added |
| `savings.ts` | What a company saves per job: its people's salaries, and the hiring work we take over (minutes, who, for which candidates) | Our view of the company's process or salaries changes |
| `market.ts` | Jobs posted per month on each board (LinkedIn, Wuzzuf), our goal share of them (25%), and the share that are tech | Our market assumptions change |
| `calc.ts` | The formulas: a Claude call, a Clef request, a per-use fee, container time, EGP conversion, price | Rarely: only when a new kind of spend appears |
| `components/dev/pricing/` | The simulator at `/dev/pricing`, with its own README | A new control or number to show |

## How a number is built

1. A stage lists **line items**, one per thing we pay for (a Claude call, a Clef request,
   a LinkedIn lookup, container time). Each is worth the **USD it costs per candidate**,
   counting how many times it runs (once per repository, say).
2. Each kind of item has its formula written above its helper in `calc.ts`:
   - `llm()`: a Claude call, billed by token type (cached, fresh, output).
   - `conversation()`: a live Claude conversation. Every turn re-sends the conversation so
     far, so its cost grows with the square of the number of turns.
   - `decide()`: a Clef request, billed on input tokens only.
   - `fee()`: a price per unit: a profile, a minute of audio, 1,000 characters spoken.
3. The stage total converts to EGP at `usdToEgp × (1 + cardFxFee)`.
4. The price is `cost ÷ (1 − grossMargin)`, rounded up to `roundUpToEgp`. The simulator
   compares every stage at each of `grossMargins` in `job.ts` (30%, 50%, 70%) side by
   side, next to the margins set on its sliders.
5. A job multiplies each stage's cost and price by the candidates who reach it
   (`applicants × share`), adds its slice of the fixed monthly bills, and subtracts cost
   from revenue for profit. See `jobEconomics()` in `calc.ts`.
6. A company's saving per job is the hours its recruiters and seniors would spend on that
   work, at their hourly cost, minus our price. See `companySavings()` in `calc.ts`.
7. A month is a job's numbers times the jobs we run: the jobs posted on LinkedIn and
   Wuzzuf, added up, times our goal share. A year is twelve such months.

## Reading tokens

A token is ~0.75 of an English word, so 1,000 tokens is about 750 words, or 1½ pages.
Arabic needs 1.5–2.5× the tokens for the same text. Thinking tokens (the model reasoning
before it answers) are billed as output.

# Cost model

What each hiring stage costs us per candidate, and what we charge for it, in EGP. We charge
companies per candidate per stage.

```bash
pnpm scripts cost --log-prefix=none
```

(`--log-prefix=none` drops turbo's `@xhire/scripts:cost:` in front of every line.)

## Files

| File | Holds | Edit it when |
| --- | --- | --- |
| `rates.ts` | Vendor prices (USD), fixed monthly bills and the exchange rate, each with its source and date | A vendor changes prices or the pound moves |
| `screening.ts` | Stage 1: every assumption about a screened candidate (pages, tokens, repos and files read, rubric questions, models), then its line items | Our screening design or our assumptions change |
| `assessment.ts` | Stage 2: the take-home task, the packed repository, the one-call review and the rubric, then its line items | Our assessment design or our assumptions change |
| `job.ts` | A whole job: applicants per job (100–250) and the share who reach each stage | Our funnel assumptions change, or a stage is added |
| `market.ts` | The market across all sectors (TAM → SAM → SOM), which sets our jobs per month, and the share of jobs that are tech | Our market assumptions change |
| `calc.ts` | The formulas: a Claude call, a Clef request, a per-use fee, container time, EGP conversion, price | Rarely: only when a new kind of spend appears |
| `../cost.ts` | Prints the report | A new stage is added to the list |

The interview stage is coming, in its own file.

## How a number is built

1. A stage lists **line items**, one per thing we pay for (a Claude call, a Clef request,
   a LinkedIn lookup, container time). Each is worth the **USD it costs per candidate**,
   counting how many times it runs (once per repository, say).
2. Each kind of item has its formula written above its helper in `calc.ts`:
   - `llm()`: a Claude call, billed by token type (cached, fresh, output).
   - `decide()`: a Clef request, billed on input tokens only.
3. The stage total converts to EGP at `usdToEgp × (1 + cardFxFee)`.
4. The price is `cost ÷ (1 − grossMargin)`, rounded up to `roundUpToEgp`.
5. A job multiplies each stage's cost and price by the candidates who reach it
   (`applicants × share`), adds its slice of the fixed monthly bills, and subtracts cost
   from revenue for profit. See `jobEconomics()` in `calc.ts`.
6. A month is a job's numbers times the jobs we run: the jobs posted in Egypt (TAM),
   narrowed to those posted on online boards (SAM), times the share we win (SOM).

## Reading tokens

A token is ~0.75 of an English word, so 1,000 tokens is about 750 words, or 1½ pages.
Arabic needs 1.5–2.5× the tokens for the same text. Thinking tokens (the model reasoning
before it answers) are billed as output.

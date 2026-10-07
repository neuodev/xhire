# Cost model

What each hiring stage costs us per candidate, and what we charge for it, in EGP. We charge
companies per candidate per stage.

```bash
pnpm scripts cost
```

## Files

| File | Holds | Edit it when |
| --- | --- | --- |
| `rates.ts` | Vendor prices (USD) and the exchange rate, each with its source and date | A vendor changes prices or the pound moves |
| `screening.ts` | Stage 1: every assumption about a screened candidate (pages, tokens, agent turns, rubric questions, models), then its line items | Our screening design or our assumptions change |
| `assessment.ts` | Stage 2: the take-home task, the sandbox that runs the candidate's code, the reviewing agent and the rubric, then its line items | Our assessment design or our assumptions change |
| `calc.ts` | The formulas: a Claude call, a Claude agent's tool loop, a Clef request, a per-use fee, container time, EGP conversion, price | Rarely: only when a new kind of spend appears |
| `../cost.ts` | Prints the report | A new stage is added to the list |

The interview stage is coming, in its own file.

## How a number is built

1. A stage lists **line items**, one per thing we pay for (a Claude agent, a Clef request,
   a LinkedIn lookup, container time). Each is worth the **USD it costs per candidate**.
2. Each kind of item has its formula written above its helper in `calc.ts`:
   - `llm()`: one Claude call, billed by token type (cached, fresh, output).
   - `agent()`: a Claude tool loop. Every turn re-sends the conversation so far, so the
     cost grows with the square of the number of turns.
   - `decide()`: one Clef request, billed on input tokens only.
3. The stage total converts to EGP at `usdToEgp × (1 + cardFxFee)`.
4. The price is `cost ÷ (1 − grossMargin)`, rounded up to `roundUpToEgp`.

## Reading tokens

A token is ~0.75 of an English word, so 1,000 tokens is about 750 words, or 1½ pages.
Arabic needs 1.5–2.5× the tokens for the same text. Thinking tokens (the model reasoning
before it answers) are billed as output.

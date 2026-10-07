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
| `screening.ts` | Stage 1: every assumption about a screened candidate (pages, tokens, shares, models), then its line items | Our screening design or our assumptions change |
| `calc.ts` | The formulas: a Claude call, a per-use fee, container time, EGP conversion, price | Rarely: only when a new kind of spend appears |
| `../cost.ts` | Prints the report | A new stage is added to the list |

Assessment and interview stages are coming, one file each.

## How a number is built

1. A stage lists **line items**, one per thing we pay for (a Claude call, a LinkedIn lookup,
   container time).
2. Each item is worth the **expected USD per candidate**: its cost each time it runs, times
   `share`, the fraction of candidates it runs for (0.6 when 60% have a GitHub).
3. Claude calls are billed by token type. See the formula above `llm()` in `calc.ts`.
4. The stage total converts to EGP at `usdToEgp × (1 + cardFxFee)`.
5. The price is `cost ÷ (1 − grossMargin)`, rounded up to `roundUpToEgp`.

## Reading tokens

A token is ~0.75 of an English word, so 1,000 tokens is about 750 words, or 1½ pages.
Arabic needs 1.5–2.5× the tokens for the same text. Thinking tokens (the model reasoning
before it answers) are billed as output.

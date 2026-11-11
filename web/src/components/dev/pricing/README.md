# Pricing simulator

The page at `/dev/pricing`, in development only (`pnpm web dev`; a 404 in any other build).
It tries prices against the cost model in [`src/cost`](../../../cost/README.md): set two EGP
per USD, today's that every cost is at (it opens on `currency.rate`; the prices hold as it
moves, so margins follow costs) and a higher one the margin presets price against (it opens on
`currency.pricing`, never under today's: $1 at 50% against 60 → 120 EGP, keeping 55% at 54), a
price per candidate per stage (it opens on the landing's; or every stage at one gross margin),
the applicants per job, a screening call, the voice models both
calls run on, the Claude writing the summaries (Haiku or Sonnet; it opens on Haiku), how many go
on to each stage and our share of the market, and read what a job
costs, earns and saves the company.

## How it works

1. The page holds one **scenario**: every value the controls set (`Scenario`, in
   `cost/simulate.ts`).
2. On every change it runs **`simulate(scenario)`**, which prices the job with the cost
   model and returns the **outcome**: the job stage by stage, the company's saving, the
   month at our market share.
3. The sections below the controls only read the outcome. Nothing on the page computes a
   cost or a price itself; the model does.

A control never edits the scenario by hand: it calls a function from `scenario.ts`, which
holds every rule for changing it (no stage holds more candidates than the one before it;
turning the screening call on calls at least everyone already assessed).

## Files

| File | Holds |
| --- | --- |
| `simulator.tsx` | The page, laid out as a Linear project: an inset panel, its header, the numbers, and the controls in a properties column |
| `scenario.ts` | The starting scenario, the fields' limits, and every rule for changing a scenario. No React |
| `saved.ts` | The scenario kept in the browser's localStorage between visits, and the header's Reset, which forgets it |
| `controls.tsx` | The properties column: one card per group of controls, each given the scenario, the outcome and `onChange` |
| `summary.tsx` | The four headline numbers for one job |
| `comparison.tsx` | The scenario beside every stage at 30%, 50% and 70% |
| `breakdown.tsx` | One job, stage by stage |
| `savings.tsx` | What the company would spend on its own people instead, and our share of it |
| `costs.tsx` | Each stage's cost per candidate, item by item |
| `parts.tsx` | Small pieces shared by the rest: a card of controls, segmented pills, a number typed in place, a bar, a titled section. Tables are the shared `common/table.tsx` |
| `prices.ts` | The picked voice or summary model's prices, as rows under its select, from the same price lists the costs use |
| `format.ts` | How numbers are written: `1,234 EGP`, `2.13 EGP`, `70%` |

## Changing it

- A new assumption or stage: change the model in `src/cost`; the page follows.
- A new control: add its rule to `scenario.ts`, then a group to `controls.tsx`.
- A new number to show: read it from the outcome in the section it belongs to.

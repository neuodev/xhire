# Pricing simulator

The page at `/dev/pricing`, in development only (`pnpm web dev`; a 404 in any other build).
It tries prices against the cost model in [`src/cost`](../../../cost/README.md): set a gross
margin per stage, the applicants per job, a screening call, the voice models both calls run
on, how many go on to each stage and our share of the market, and read what a job costs,
earns and saves the company.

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
| `simulator.tsx` | The page: the scenario, the model run on it, the layout |
| `scenario.ts` | The starting scenario, the sliders' limits, and every rule for changing a scenario. No React |
| `controls.tsx` | The side panel: one group per control, each given the scenario, the outcome and `onChange` |
| `summary.tsx` | The four headline numbers for one job |
| `comparison.tsx` | The scenario beside every stage at 30%, 50% and 70% |
| `breakdown.tsx` | One job, stage by stage |
| `savings.tsx` | What the company would spend on its own people instead, and our share of it |
| `costs.tsx` | Each stage's cost per candidate, item by item |
| `parts.tsx` | Small pieces shared by the rest: a control group, a toggle, a labelled slider, a bar, table cells |
| `format.ts` | How numbers are written: `1,234 EGP`, `2.13 EGP`, `70%` |

## Changing it

- A new assumption or stage: change the model in `src/cost`; the page follows.
- A new control: add its rule to `scenario.ts`, then a group to `controls.tsx`.
- A new number to show: read it from the outcome in the section it belongs to.

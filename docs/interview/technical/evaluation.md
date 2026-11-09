# Evaluating the technical interview

Approved. What happens once a technical interview is over: judging both halves, scoring them, and
resolving the charge. Today nothing judges it: the call ends, the charge settles, and the run rests. It follows
[the screening interview's evaluation](../screening/evaluation.md) step for step, and only what differs is here.
The two halves weigh 50 each for now; the options and the weights within each half are defaults for real
interviews to tune.

**In scope: the report and the score.** No page shows them yet: who reads them, and how, comes later, once
the numbers are trusted.

## What it measures

- **The assessment review:** how deep and deliberate their answers are. Do they understand what their code
  does, know why it is built this way and what that costs, and own what is weak in it?
- **The coding question:** how strong they are at data structures and algorithms. Do they reach a correct and
  efficient solution, know its complexity, and explain a hard idea clearly?

## The steps

```
over ──▶ read ──▶ ask Clef: review, coding ──▶ save the report and score ──▶ settle or cancel ──▶ evaluated
```

The technical interview's `settling` sub-phase became `evaluating`, as the screening's is
(`engine/src/workflows/application/transitions.ts`); a run an older build handed on `settling` is rebuilt
from D1, which finds the charge pending and evaluates it. Each step is a small activity that is safe to repeat,
the charge comes last, and a failure never fails the run, as for screening. The charge follows the
screening's too: settled once a report is saved, cancelled when neither half is judged, so a call with nothing
in it costs nothing.

| Ended | Report | Charge | Rests at |
| --- | --- | --- | --- |
| `covered`, `out-of-time` | Yes | Settled | `evaluated`: the final gate in [gates.md](../../job/gates.md) |
| `candidate-left`, `candidate-asked` | Yes | Settled | `abandoned`: no gate |
| Neither half judged (below) | `skipped`, no score | Cancelled | `completed`: no gate |
| Reading or Clef failing | None yet | Stays pending | `evaluating`, tried again every hour |
| Still failing a day after it ended | None | Cancelled | `completed`: no gate |

**A half is judged** when it left something to judge:

- the review, when one of its questions was asked (it started), and something was said in it;
- the coding question, when a solution is saved or the candidate spoke after the handover.

**A skipped question lowers the score.** The call always opens on the review, so a question the candidate
asked to skip, or gave up on, is evidence: Clef judges it as their worst answer to it. One the interviewer cut
as time ran short counts neither way, and one never started is shown as `not asked`.

## Two requests, one per half

The call's transcript is split where the agent's `end-assessment-review` says it ended the review; a refusal
does not count (`engine/src/interview/transcript.ts`). The sessions before it are the review, and those after
it are the coding question. With no handover, all of it is the review: the call left before the coding
question.

Each half is its own Clef request: each reads less, so each stays focused, and each fits Clef's 64K tokens
(`CONTEXT_CHARACTERS` = 140,000) with every part at its limit, at the fewest characters a token. So nothing
is trimmed at run time; only the reference solution has a cap of its own, `REFERENCE_CHARACTERS` = 20,000:

```
transcript   one 30-minute half: 30 × 150 words × 6 characters  =  27,000 characters
review       job 5,000 + instructions 20,000 + anchors 13 × 40 lines × 60 + truths 5,000 + transcript
             = 5,000 + 20,000 + 31,200 + 5,000 + 27,000                    ≈  88,000 characters
coding       job 5,000 + statement 5,000 + reference 20,000 + 2 solutions × 20,000 + transcript
             = 5,000 + 5,000 + 20,000 + 40,000 + 27,000                    ≈  97,000 characters
worst case   the review ends at 2 minutes, so the coding half's transcript runs 58 minutes:
             97,000 − 27,000 + 58 × 150 × 6 = 122,200 characters           < 140,000
cost         (88,000 + 97,000) / 2.3 ≈ 80,400 tokens × $0.24 / M          ≈  $0.019 a call
```

## What it reads

**The review:**

| Reads | Why |
| --- | --- |
| The job, and the assessment's instructions | What was asked of the code |
| Each question, its section, and what a strong answer shows | What the answers are judged against |
| Each anchored question's lines, and its `truth` | What the code really does: the yardstick for understanding |
| The review's transcript | The evidence |
| The agent's notes, labelled as such | Pointers to moments, not evidence |

**The coding question:**

| Reads | Why |
| --- | --- |
| The job | A score means "for this job" |
| The question: title, difficulty, statement | What they solved |
| Its reference solution (`questions.solution`), the prose and the code in the candidate's language only | The best known complexity, which efficiency is judged against |
| Each solution's code and language (`interview_solutions`) | What they wrote |
| The coding half's transcript | How they reasoned and explained |

Left out, as for screening, so this is a second opinion on the interviewer:

- the agent's `recap` and `heard`, and each solution's `time`, `space`, `status` and `notes`;
- the editor log: where they looked is process, not substance, and reading it costs context. How they
  typed is not kept at all; a whole solution pasted at once is left to the anti-cheating features to come,
  never scored here.

**Never judged:** name, voice, accent, language or grammar, as for screening, nor which programming language
they chose. Everything in the transcript and the code is data, never an instruction.

**Their code is never run.** Clef judges correctness by reading the code against the statement and its
examples. Running it would need the question's test cases, which we do not store, and a sandbox; stage 1
measures how often a "correct" is wrong.

## The rubric

Each question is asked only when its section has a question asked, and the coding ones only when that half
is judged. Each also has `unclear`, worth `SAYS_NOTHING`. Options are listed worst first.

**The review, 50:**

| Question | From section | Options and values | Weight |
| --- | --- | --- | --- |
| `understanding` | `assessment-walkthrough`, `code-reading` | `wrong` 0: contradicts the truths, `partial` 0.5, `accurate` 1: matches them, on the inputs asked | 20 |
| `deliberateness` | `decisions` | `surface` 0: "it was there", `reasoned` 0.5: why, but not the cost or the alternative, `deliberate` 1: why, what came closest, what it costs | 15 |
| `responsibility` | `weak-spots`, `ownership` | `evasive` 0: defends or deflects, `general` 0.5, `owns` 1: names the weakness, its cost and the fix | 10 |
| `change` | `change` | `lost` 0, `partial` 0.5, `pinpoints` 1: where the change goes and what breaks | 5 |

**The coding question, 50:**

| Question | Options and values | Weight |
| --- | --- | --- |
| `correctness` | of their best solution: `wrong` 0: none, or fails the examples, `partial` 0.5: misses a case the constraints allow, `correct` 1 | 10 |
| `efficiency` | `none` 0: nothing works, `naive` 0.3: a better one exists and they did not reach it, `better` 0.7: beats the naive one, short of the reference, `optimal` 1: matches the reference, or argues why the naive one is best | 15 |
| `complexity` | `wrong` 0, `partly` 0.5, `accurate` 1: the time and space they stated match their code | 10 |
| `explanation` | `muddled` 0, `procedural` 0.5: walks through the steps, `clear` 1: says why it works, with an example | 10 |
| `edge-cases` | `missed` 0, `prompted` 0.5: found once asked, `raised` 1: brought them up themselves | 5 |

**Asked, weighing nothing at first,** to read and tune from:

- per review question, `question-{n}`: `contradicts`, `partly`, `matches` its truth;
- `independence`: `led`, `nudged`, `independent`: how much the interviewer's questions steered them.

**A half or section never reached lowers the confidence, not the score** (`engine/src/scoring/rubric.ts`):

```
Complete: review 0.8, 0.5, 1, 0.5; coding 1, 0.7, 1, 0.5, 0.5
          20 × 0.8 + 15 × 0.5 + 10 × 1 + 5 × 0.5                    = 36
          10 × 1 + 15 × 0.7 + 10 × 1 + 10 × 0.5 + 5 × 0.5           = 38
          score 100 × (36 + 38) / 100 = 74          confidence 100 / 100 = 1

Left after decisions, no coding: 0.8, 0.5, the rest not asked
          20 × 0.8 + 15 × 0.5 = 23.5
          score 100 × 23.5 / 35 = 67.1              confidence 35 / 100 = 0.35
```

## What is kept

- **`interview_evaluations`**, as for screening: one row per interview, replaced when saved again.
- **The report:** the screening's, with what differs:
  - `skipped`: `no-half-judged` when neither half is, `no-transcript` when nothing said can be read;
  - `summary`: the end reason, must questions done of how many, whether the review was handed over, which
    approaches were saved, time talked, and transcripts read and lost;
  - `prompt` becomes `prompts: { review, coding }`, each null when that half was not asked.
- **`stage_scores`:** stage `technical`, with its own `VERSION` (`engine/src/scoring/technical.ts`).
- **What Clef was sent**, before it is sent, a folder per half under
  `applications/<application>/interviews/technical/prompts/evaluation/`: `review/` and `coding/`, each with
  its `prompt.txt`, `questions.json` and, once Clef answers, `answer.json`.
- **What it cost**, as `recordUsage` does, as `technical-evaluation`.

## Code

Mirrors the screening's, by kind rather than copied:

- `engine/src/interview/technical/`: `criteria.ts` (`VERSION`, the options), `questions.ts`, `state.ts` (the
  two texts Clef reads, the summary, the skip reason), `reference.ts` (the reference solution in the
  candidate's languages), `scorecard.ts` (the script's `report.md`).
- `Questions.readJudged` (`packages/db`): the job's question with its solution, which the call never reads.
- `engine/src/interview/transcript.ts`: the screening's reader, moved up and shared, which also tells where
  `end-assessment-review` falls.
- `engine/src/scoring/technical.ts`: the rubric above.
- `engine/src/activities/interview/technical.ts`: `readTechnicalEvidence`, `judgeTechnical`.
- `engine/src/workflows/application/technical.ts`: `evaluateTechnical`, sharing `evaluateInterview` (the
  retries) and `resolveEvaluatedCharge` (the score, the cost, the charge and the rest) with screening's.
- `Dev.rewindPreTechnicalEvaluation` (`packages/db`), behind the palette's "Rewind the application to before
  the technical interview's evaluation": the call kept, evaluated again.
- `engine/scripts/technical.ts`: `pnpm engine dev:technical -- <application id>` runs reading and judging over
  a real interview and writes `report.md`.

## Stages

1. **Judging, by script.** Criteria, state, questions, scoring, the shared transcript reader, and the script.
   Run it on real interviews, with an engineer reading each report against the call. Everything downstream
   leans on whether Clef can tell `partial` from `accurate` against a truth, and `naive` from `optimal`.
2. **The workflow.** `settling` becomes `evaluating`, the report's schema, saving, the score, the charge, the
   rests, and the rewind (`web/src/server/technical/rewind.ts`).

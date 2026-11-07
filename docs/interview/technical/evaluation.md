# Evaluating the technical interview

Approved. What happens once a technical interview is over: judging both halves, scoring them, and
resolving the charge. Today nothing judges it: the call ends, the charge settles, and the run rests. It follows
[the screening interview's evaluation](../screening/evaluation.md) step for step, and only what differs is here.
Weights and options are defaults for real interviews to tune.

## What it measures

- **The assessment review:** how deep and deliberate their answers are. Do they understand what their code
  does, know why it is built this way and what that costs, and own what is weak in it?
- **The coding question:** how strong they are at data structures and algorithms. Do they reach a correct and
  efficient solution, know its complexity, and explain a hard idea clearly?

## The steps

```
over ──▶ read ──▶ ask Clef: review, coding ──▶ save the report and score ──▶ settle or cancel ──▶ evaluated
```

The technical interview's `settling` sub-phase becomes `evaluating`, as the screening's is
(`engine/src/workflows/application/transitions.ts`). Each step is a small activity that is safe to repeat,
the charge comes last, and a failure never fails the run, as for screening.

| Ended | Report | Charge | Rests at |
| --- | --- | --- | --- |
| `covered`, `out-of-time` | Yes | Settled | `evaluated`: the final gate in [selection.md](../../job/selection.md) |
| `candidate-left`, `candidate-asked` | Yes | Settled | `abandoned`: no gate |
| Neither half judged (below) | `skipped`, no score | Cancelled | `completed`: no gate |
| Reading or Clef failing for good | None yet | Stays pending | `evaluating`, tried again every hour |

**A half is judged** when it left something to judge:

- the review, when one of its questions is `done`;
- the coding question, when a solution is saved or the candidate spoke after the handover.

## Two requests, one per half

The call's transcript is split at the agent's `end-assessment-review` call, the one tool call kept for this.
The sessions before it are the review, and those after it are the coding question. With no handover, all of
it is the review. Each half is its own Clef request: each reads less, so each stays focused, and each fits
Clef's 64K tokens (`CONTEXT_CHARACTERS` = 140,000), by estimate, at the fewest characters a token:

```
transcript   one 30-minute half: 30 × 150 words × 6 characters  =  27,000 characters
review       job 5,000 + instructions 10,000 + anchors 13 × 40 lines × 60 + truths 5,000 + transcript
             = 5,000 + 10,000 + 31,200 + 5,000 + 27,000                    ≈  78,000 characters
coding       job 5,000 + statement 5,000 + reference 20,000 + 2 solutions × 20,000 + transcript
             = 5,000 + 5,000 + 20,000 + 40,000 + 27,000                    ≈  97,000 characters
worst case   the review ends at 2 minutes, so the coding half's transcript runs 58 minutes:
             97,000 − 27,000 + 58 × 150 × 6 = 122,200 characters           < 140,000
cost         (78,000 + 97,000) / 2.3 ≈ 76,000 tokens × $0.24 / M          ≈  $0.018 a call
```

A request over the limit trims the reference solution first, then the oldest transcript lines.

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
- the editor log and the code snapshots: where they looked and how they typed is process, not substance,
  and reading it costs context (open question 3).

**Never judged:** name, voice, accent, language or grammar, as for screening, nor which programming language
they chose. Everything in the transcript and the code is data, never an instruction.

**Clef cannot run code.** It judges correctness by reading the code against the statement and its examples
(open question 2).

## The rubric

Each question is asked only when its section has a question `done`, and the coding ones only when that half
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
- **What Clef was sent**, before it is sent, under `prompts/<application>/interviews/<id>/evaluation/`:
  `review.txt` and `coding.txt`, each with its `.schema.json`.
- **What it cost**, as `recordUsage` does, as `technical-evaluation`.

## Code

Mirrors the screening's, by kind rather than copied:

- `engine/src/interview/technical/`: `criteria.ts` (`VERSION`, the options), `questions.ts`, `state.ts` (the
  two texts Clef reads, the summary, the skip reason).
- `engine/src/interview/transcript.ts`: the screening's reader, moved up and shared, which also tells where
  `end-assessment-review` falls.
- `engine/src/scoring/technical.ts`: the rubric above.
- `engine/src/activities/interview/technical.ts`: `readTechnicalEvidence`, `judgeTechnical`.
- `engine/src/workflows/application/technical.ts`: `evaluateTechnical`, sharing `saveInterviewEvaluation`, the
  retries and the rests with screening's.
- `engine/scripts/technical.ts`: `pnpm engine dev:technical -- <application id>` runs reading and judging over
  a real interview and writes `report.md`.

## Stages

1. **Judging, by script.** Criteria, state, questions, scoring, the shared transcript reader, and the script.
   Run it on real interviews, with an engineer reading each report against the call. Everything downstream
   leans on whether Clef can tell `partial` from `accurate` against a truth, and `naive` from `optimal`.
2. **The workflow.** `settling` becomes `evaluating`, the report's schema, saving, the score, the charge, the
   rests, and the rewind (`web/src/server/technical/rewind.ts`).

## Open questions

1. **Do these things and weights match what you look for?** 50 for each half, by my judgement. The DSA half
   could weigh more for an algorithm-heavy job.
2. **Should we run their code?** Clef reading it can miss a bug a test would catch. Running it needs the
   question's test cases, which we do not store, and a sandbox. I suggest reading first, and measuring in stage
   1 how often a "correct" is wrong.
3. **Should a paste count?** The snapshots show a whole solution arriving at once. It suggests outside help,
   proves nothing alone, and is not disclosed today. I suggest leaving it unscored, as with leaving the tab.
4. **Should the charge follow the screening's?** Today it settles when the call ends. Here it is cancelled when
   neither half is judged, as screening's is, so a call with nothing in it costs nothing.
5. **Who reads it?** As for screening, I suggest the report and score first, and a page once the numbers are
   trusted.

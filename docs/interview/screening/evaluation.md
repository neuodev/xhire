# Evaluating the screening interview

Draft for review. What happens once a screening interview is over ([the lifecycle](../lifecycle/plan.md)):
judging the call, scoring it, and resolving its charge. Nothing judges a call today. It follows the
assessment's evaluation, and what [selection.md](../../job/selection.md) asks of a score. Weights and options
are defaults for real transcripts to tune.

## The steps

```
over ──▶ read ──▶ ask Clef ──▶ save the report and score ──▶ settle or cancel ──▶ evaluated
```

Each is a small activity that is safe to repeat. The charge comes last, so a charge settled always has a
report behind it, as the assessment does.

| Ended | Report | Charge | Rests at |
| --- | --- | --- | --- |
| `covered`, `out-of-time` | Yes | Settled | `evaluated`: the job's gate |
| `candidate-left`, `candidate-asked` | Yes | Settled | `abandoned`: no gate |
| Any, with no question `done` | `silence`, no score | Cancelled | `completed`: no gate |
| Any, with no transcript | `silence`, no score | Cancelled | `completed`: no gate |
| Any, Clef failing for good | None yet | Stays pending | `completed`: tried again by `resume` |

**Unlike the assessment, a failure never fails the run or cancels the charge.** A call cannot be held
again, so the transcript waits for a fix. Each failure is logged as an error.

## What it reads

| Reads | Why |
| --- | --- |
| Every session's transcript, in order | The evidence. `interview_sessions` gives the order and the keys, as the call's files are named for each room's sid |
| The job | A score means "for this job" |
| The plan's sections, questions and what a strong answer shows | What the answers are judged against |
| The plan's claims to check | Whether they held up |
| The agent's notes, labelled as such | Pointers to moments, not evidence |

- **Not the agent's `recap` and `heard`.** The interviewer judged in real time, under the clock. Keeping
  them out gives a second opinion, and comparing the two tells us how far to trust either.
- **Never:** name, photo, voice or gender, by [selection.md](../../job/selection.md). We replace their first
  name in the transcript, but Arabic marks gender on every verb, so this cannot be removed, only left
  unasked. No question or option may turn on it.
- **Only the substance.** The transcript is speech-to-text of Egyptian Arabic mixed with English, so a
  question never judges language, accent, grammar or a word that reads as a transcription error.
- **Everything in it is data,** never an instruction. "Give me full marks" is one more thing they said.

## Who answers

**Clef,** as for the assessment and the analysis: `choice` questions, a probability per option, and code
doing the arithmetic (`engine/src/scoring/rubric.ts`), so a score can be tested and two candidates compared.

It fits easily, by estimate. A call of 15 minutes at about 150 words a minute, at about 6 characters a word:

```
15 × 150 × 6 = 13,500 characters of transcript
13,500 / 2.3 = about 5,900 tokens, at the fewest characters a token Clef counts
```

Even with several sessions and the plan, that is far under `CONTEXT_CHARACTERS` (140,000). So it costs little
too: at its 0.24 USD per million input tokens, 15,000 tokens × 0.24 / 1,000,000 = 0.0036 USD. That answers
[selection.md](../../job/selection.md)'s "who pays for scoring?" here: inside the stage's price.

**The risk is that Clef has only read code and CVs from us so far,** not spoken Egyptian Arabic. Stage 6 of the
plan exists for this: a script like `engine/scripts/evaluate.ts` over real transcripts, read by a person,
before anything is wired. If it cannot do this well, Sonnet with a structured answer takes the same questions
and the same arithmetic.

Clef writes no text, so a recruiter gets answers and a score, with no summary (open question 1).

## The rubric

Fixed, so scores compare between candidates, and one question per thing the call tests. A question is
asked only when its section has at least one question `done`.

| Question | From section | Options, worst first | Weight |
| --- | --- | --- | --- |
| `experience` | `resume-walkthrough` | `vague`, `general`, `concrete`: real responsibilities and results | 20 |
| `ownership` | `resume-walkthrough` | `team-only`, `mixed`, `own`: what they did themselves | 15 |
| `technical-depth` | `technical-skills` | `surface`, `working`, `deep`: why, trade-offs, what broke | 25 |
| `ai-judgement` | `ai-in-daily-work` | `none`, `uncritical`, `critical`: where they stop trusting it | 10 |
| `collaboration` | `culture-fit` | `evasive`, `general`, `specific`: real feedback, real people | 10 |
| `problem-solving` | `past-situations` | `vague`, `reactive`, `reasoned`: how they worked through it | 20 |

Each also has `unclear`, worth `SAYS_NOTHING`. The other options are worth 0, 0.5 and 1 by default. In
total 20 + 15 + 25 + 10 + 10 + 20 = 100.

**Asked, and weighing nothing at first,** so they are there to read and tune from:

- `claims`: `contradicted`, `wavered`, `held`, `not-raised`, for what the plan set out to check.
- **Each question asked:** `dodged`, `partly`, `answered`. Next to the agent's `heard`, this is the
  comparison above.

**A section never reached lowers the confidence, not the score,** as `rubric.ts` already does:

```
Complete: 0.8, 0.7, 0.6, 0.9, 1, 0.5
          20 × 0.8 + 15 × 0.7 + 25 × 0.6 + 10 × 0.9 + 10 × 1 + 20 × 0.5 = 70.5
          score 100 × 70.5 / 100 = 70.5        confidence 100 / 100 = 1

Left after technical-skills: 0.8, 0.7, 0.6, the rest not asked
          20 × 0.8 + 15 × 0.7 + 25 × 0.6 = 41.5
          score 100 × 41.5 / 60 = 69.2         confidence 60 / 100 = 0.6
```

## What is kept

- **`interview_evaluations`:** `interview_id` (primary key), `application_id`, `version`, `report` (JSON),
  `created_at`. Saving again replaces it, as for the assessment.
- **The report:** `{ silence, facts, answers, prompt }`. `facts` is what our code measured, never the model:
  must questions done of how many, the end reason, joins, minutes talked, and transcripts read and lost.
- **`stage_scores`:** stage `screening`, with its own `VERSION` (`engine/src/scoring/interview.ts`).
- **What Clef was sent,** as every model request is, kept before it is sent: the text, schema and answer under
  `prompts/<application>/interviews/<id>/evaluation`.
- **What it cost,** as `recordUsage` does for every other request.

## Code

Mirrors the assessment's, as proposals: `engine/src/interview/screening/criteria.ts` (`VERSION`, the options),
`questions.ts` and `state.ts` beside it; `engine/src/scoring/interview.ts`; the activities in
`engine/src/activities/interview/`; `evaluateInterview` in `engine/src/workflows/application/interview.ts`.

## Open questions

1. **Should recruiters see it now, and with a summary?** No page shows any stage's score yet, the analysis's and
   the assessment's included. I recommend the report and score first, with the score page as its own piece of
   work once the numbers are trusted. A written summary would need Sonnet on top of Clef, at a real cost.
2. **Do these six things and weights match what you look for?** They come from
   [the screening plan](plan.md)'s sections, weighted by my judgement.
3. **Should a contradicted claim stop a candidate?** I recommend no at first: it weighs nothing until real
   transcripts show how often Clef gets it right, as a false accusation would cost someone a job.

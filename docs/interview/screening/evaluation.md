# Evaluating the screening interview

Approved. What happens once a screening interview is over ([the lifecycle](../lifecycle/plan.md)):
judging the call, scoring it, and resolving its charge. Nothing judges a call today. It follows the
assessment's evaluation, and what [gates.md](../../job/gates.md) asks of a score. Weights and options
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
| Any, with no question `done` | `skipped`, no score | Cancelled | `completed`: no gate |
| Any, with no transcript | `skipped`, no score | Cancelled | `completed`: no gate |
| Any, reading or Clef failing | None yet | Stays pending | Stays `evaluating`, and tries again every hour |
| Any, still failing a day after it ended | None | Cancelled | `completed`: no gate |

**Unlike the assessment, a failure never fails the run.** A call cannot be held again, so the transcript waits
a day for a fix, tried every hour, before its charge is cancelled. Each failure is logged as an error. While it
tries, nothing moves the candidate on, and the run stays on its build, so a deployed fix reaches it only through a
fresh run.

## What it reads

| Reads | Why |
| --- | --- |
| Every session's transcript, in order | The evidence. `interview_sessions` gives the order and the keys, as the call's files are named for each room's sid |
| The job | A score means "for this job" |
| The CV, and what the analysis found about the CV, LinkedIn and GitHub | Whether they stand behind what they claim |
| The plan's sections, questions and what a strong answer shows | What the answers are judged against |
| The agent's notes, labelled as such | Pointers to moments, not evidence |

- **Not the agent's `recap` and `heard`.** The interviewer judged in real time, under the clock. Keeping
  them out gives a second opinion, and comparing the two tells us how far to trust either.
- **Never judged:** name, photo, voice or gender, by [gates.md](../../job/gates.md). The transcript
  stays as it was said, their name included, and Arabic marks gender on every verb anyway, so these are left
  unasked: no question or option may turn on them.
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

Even with several sessions, the plan and a CV at its limit of 40,000 characters, that is far under
`CONTEXT_CHARACTERS` (140,000). So it costs little too: at its 0.24 USD per million input tokens, 30,000 tokens
× 0.24 / 1,000,000 = 0.0072 USD, so scoring is paid for inside the stage's price.

**The risk is that Clef has only read code and CVs from us so far,** not spoken Egyptian Arabic. Stage 6 of the
plan exists for this: a script like `engine/scripts/evaluate.ts` over real transcripts, read by a person,
before anything is wired. If it cannot do this well, Sonnet with a structured answer takes the same questions
and the same arithmetic.

Clef writes no text, so a recruiter gets answers and a score, with no summary (open question 1).

## The rubric

Fixed, so scores compare between candidates, and one question per thing the call tests. A question is
asked only when its section has at least one question `done`, and `stands-behind-cv` always, as every
application has a CV. One whose text cannot be read reads as `(no readable CV)`, for Clef to answer `unclear`.

| Question | From section | Options, worst first | Weight |
| --- | --- | --- | --- |
| `experience` | `resume-walkthrough` | `vague`, `general`, `concrete`: real responsibilities and results | 15 |
| `ownership` | `resume-walkthrough` | `team-only`, `mixed`, `own`: what they did themselves | 10 |
| `technical-depth` | `technical-skills` | `surface`, `working`, `deep`: why, trade-offs, what broke | 20 |
| `ai-judgement` | `ai-in-daily-work` | `none`, `uncritical`, `critical`: where they stop trusting it | 10 |
| `collaboration` | `culture-fit` | `evasive`, `general`, `specific`: real feedback, real people | 10 |
| `problem-solving` | `past-situations` | `vague`, `reactive`, `reasoned`: how they worked through it | 15 |
| `stands-behind-cv` | Any | `contradicted`, `wavered`, `stands-behind`: what they said backs up the CV | 20 |

Each also has `unclear`, worth `SAYS_NOTHING`. The other options are worth 0, 0.5 and 1 by default. In
total 15 + 10 + 20 + 10 + 10 + 15 + 20 = 100.

**Asked, and weighing nothing at first,** so it is there to read and tune from: each question asked,
`dodged`, `partly`, `answered`. Next to the agent's `heard`, this is the comparison above.

**A section never reached lowers the confidence, not the score,** as `rubric.ts` already does:

```
Complete: 0.8, 0.7, 0.6, 0.9, 1, 0.5, and 0.75 for the CV
          15 × 0.8 + 10 × 0.7 + 20 × 0.6 + 10 × 0.9 + 10 × 1 + 15 × 0.5 + 20 × 0.75 = 72.5
          score 100 × 72.5 / 100 = 72.5        confidence 100 / 100 = 1

Left after technical-skills: 0.8, 0.7, 0.6, and 0.75 for the CV, the rest not asked
          15 × 0.8 + 10 × 0.7 + 20 × 0.6 + 20 × 0.75 = 46
          score 100 × 46 / 65 = 70.8           confidence 65 / 100 = 0.65
```

## What is kept

- **`interview_evaluations`:** `interview_id` (primary key), `version`, `report` (JSON), `created_at`. Saving
  again replaces it, as for the assessment.
- **The report:** `{ skipped, summary, answers, prompt }`. `summary` is how the interview went, as our code
  measured it, never the model: the end reason, must questions done of how many, time talked, and transcripts
  read and lost.
- **`stage_scores`:** stage `screening`, with its own `VERSION` (`engine/src/scoring/screening.ts`).
- **What Clef was sent,** as every model request is, kept before it is sent: `prompt.txt`, `questions.json`
  and `answer.json` in `applications/<application>/interviews/screening/prompts/evaluation/`.
- **What it cost,** as `recordUsage` does for every other request.

## Code

Mirrors the assessment's: `engine/src/interview/screening/criteria.ts` (`VERSION`, the options), `questions.ts`,
`state.ts` and `transcript.ts` beside it; `engine/src/scoring/screening.ts`; the reading and the request in
`engine/src/activities/interview/screening.ts`. `pnpm engine dev:screening -- <application id>` runs them over
real transcripts, and writes `report.md` to read them by. The workflow's `evaluateScreening` runs the same
steps in `engine/src/workflows/application/interview.ts`, and keeps the report in `interview_evaluations`.

## Open questions

1. **Should recruiters see it now, and with a summary?** No page shows any stage's score yet, the analysis's and
   the assessment's included. I recommend the report and score first, with the score page as its own piece of
   work once the numbers are trusted. A written summary would need Sonnet on top of Clef, at a real cost.
2. **Do these six things and weights match what you look for?** They come from
   [the screening plan](plan.md)'s sections, weighted by my judgement.
3. **Should a contradicted CV stop a candidate?** It costs them `stands-behind-cv`'s 20 points and no more, and
   Clef may be wrong: a false accusation could cost someone a job, so real transcripts should show how often it
   gets this right before it decides anything alone. The plan's `claimsToCheck` is only in its file in R2, not
   in D1, so this question judges the CV itself rather than those claims.

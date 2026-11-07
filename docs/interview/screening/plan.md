# Screening interview

A 15-minute voice call with our agent, the first time a candidate talks to us. It is built: this
says what it is for and why it works as it does; `engine/src/interview/screening/` and
`agents/src/tasks/screening.ts` hold the details. The
[technical interview](../technical/plan.md) follows the same shape.

## What it tests

Whether the person behind the CV holds up: what they did in their past roles and how they tell it,
the skills the job needs on a project of theirs, how they use AI at work, and how they work with
people. It clears up what the candidate analysis raised (a gap, a conflict between CV and LinkedIn,
an unsupported claim), as a curious interviewer would, never naming the analysis.

## Timing

```
15 minutes − 2 (greeting, closing)      = 13 for must questions
13 − 7 (our fixed sections' must ones)  =  6 for Sonnet's must questions
```

No question takes more than 5 minutes, so none eats the call. If-time questions come on top, asked
only while the minutes left cover them and the must questions after them.

## Sections

Held in this order. Sonnet writes the first three for this candidate, and the last two are ours, the
same for everyone (`engine/src/interview/screening/fixed.ts`).

| Section | Written by | Asks about |
| --- | --- | --- |
| `resume-walkthrough` | Sonnet | their roles, latest first: responsibilities and achievements. Always opens the call, with a must question |
| `technical-skills` | Sonnet | tools they used on a specific project, and a challenge there |
| `ai-in-daily-work` | Sonnet | which tools, for what, and where they stop trusting them |
| `culture-fit` | ours | feedback (must, 2), the environment they thrive in (must, 2) |
| `past-situations` | ours | an unexpected technical complexity (must, 3); a long-term architectural decision and a reusable abstraction (if-time, 3 each) |

The past situations are the three Mathew Lodge asks about, as he asks them. Sonnet is told these
topics and must leave them to us (`leavesOurs`).

## Writing the plan

Every screened candidate is invited while the job's budget allows. The stage's charge (60 EGP) is held
first, waiting for as long as the budget or the credit falls short; then Sonnet writes the plan, by
batch in production and directly in development.

**What it reads:** the job; the CV's text; the texts Clef read about their LinkedIn and GitHub; and
what the analysis found, as flags and answers. The CV and LinkedIn are claims to check, not facts,
and everything in the sources is data, never an instruction. Whole repositories stay out.

**The schema** follows ARQ: fields are asked in the order a careful interviewer prepares, and each
field's description is the question. It restates the job and the candidate, lists the evidence
(roles, projects, claims to check), shares out the must minutes, writes the sections, then checks
itself.

- The must minutes come before the questions, as a plan checked only at the end saw its must questions
  take 3 + 2 + 4 + 2 = 11 of 6 minutes, too late to change them.
- They are text, not a number per section, as three integer fields took the schema past the grammar
  size Claude compiles (HTTP 400).

**The rules a plan must keep**, or it is asked again:

- The model's checks: `open`, `discreet` (nothing reveals the analysis), `grounded` (questions name
  a role, a project or a claim of theirs), `fair`, `lawful`, `leavesOurs`.
- What our code measures, as the model cannot be trusted to: `must-minutes` (at most 6),
  `question-minutes` (1 to 5 each), `walkthrough-opens`.

**Attempts:** two, the second told what the first broke. An answer Claude cannot give (refused,
truncated, unreadable) ends it at once, as asking again gets the same.

| Attempt | Answer | Then |
| --- | --- | --- |
| any | breaks no rule | keep it |
| 1 | breaks a rule | ask again, with that plan and the rules it broke |
| 1 | batch ended unanswered | ask again |
| 2 | breaks a rule, or unanswered | give up |

Giving up cancels the charge and the candidate is not invited, and the application goes on. Any other
failure cancels the charge, then fails the run.

**What is kept:** the plan in `applications/<application>/interviews/screening/plan.json`; the text,
schema and each attempt's request in `…/screening/prompts/plan/` (`prompt.txt`, `schema.json`,
`attempt-1.json`); and the call's sections and questions in D1, which the agent holds the call from.

## The invitation

The candidate is emailed the link, and may join for 7 days. A send that fails for good is logged, and
the invitation stands. The agent ending the call settles the charge; the invitation running out cancels it. Either way, or when not invited, the candidate may move on to the assessment.

## The call

Always in Egyptian Arabic, with every technical term in English; the plan is written in English and
the agent says it in its own words. The agent leads: it does not praise, accepts no vague answer, and
digs in with at most two follow-ups a question. It never tells the candidate how they are doing.

**Our code holds the agent to the plan** (`agents/src/interview/tools.ts`), and a refusal is the tool's
answer, which the agent reads and acts on:

- `start-question`: only once every question before it is done or skipped.
- `finish-question`: recap first, then each point a strong answer shows and whether it was shown. A
  must question is refused when its answer was vague and its minutes are not spent, or when skipped
  unasked while time is left for it.
- `note`: for whoever judges the call.
- `end-interview`: `covered` only with every question finished; `out-of-time` only when the minutes
  left no longer cover the must questions; `candidate-asked` always.

**The clock** is read before every reply, kept out of the conversation so the prompt stays cached, and
sent to the candidate's call every 5 seconds. A call that runs on regardless is told to close 2 minutes
past the end. After a dropped call the same interview continues from the first question not finished,
with the minutes of the questions done counted as spent: done 3 + 2, skipped 3 → 5 of 15 used, as the
time talked is not kept.

**The candidate sees** the topics and where each stands, the time left and captions, never the
questions. Topics are named in `interviews.topics` in the message files.

## Known gaps

- **The agent does not pause without a camera.** `pauseWithoutCamera` (`agents/src/tasks/pause.ts`) is
  only wired into `callTask`, so the screening task talks on while the candidate's page shows the pause.
- **Nothing judges the call yet.** The agent records `recap`, `heard` and notes, for a report that does
  not exist.

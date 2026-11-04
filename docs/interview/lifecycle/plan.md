# The interview lifecycle

Draft for review. How an interview, screening or technical, gets from its invitation to its end
whatever goes wrong on the way. How the engine finds out is in [probe.md](probe.md), what it keeps in
[data.md](data.md), what can go wrong, case by case, in [scenarios.md](scenarios.md), and judging the call in
[../screening/evaluation.md](../screening/evaluation.md). Names are proposals, and numbers marked
"default" are starting points to tune.

## Why

An interview's end rests on one event today: the agent's `interview-ended`. Reading the code (none of
this was reproduced) shows what follows:

- **The agent says goodbye and never calls `end-interview`.** The row stays `invited`, and on day 7 the
  interview expires and its charge is cancelled: a whole call unpaid, and never reported to the job.
- **The agent ends it, and the signal is lost after its 5 tries (15 s).** D1 says `completed`, the run
  says `invited`, and the candidate waits until day 7, when `interview-unheard` finds it.
- **The invitation runs out during a call.** The row expires and the charge is cancelled while they talk.
  The agent's end then changes nothing, so the interview is lost.
- **The candidate leaves partway.** Nothing asks them back, and what they said is never used.
- **No reminders exist, and no screening invitation is sent.** The template is there, but nothing sends it.

## The rules

1. **D1 and LiveKit say what happened. A signal only says "look now".** It carries no facts, so losing
   one costs a delay and nothing else.
2. **Look before every action.** No reminder, follow-up or closing without a fresh probe, so nobody
   is reminded during their call and no live call is closed.
3. **Not knowing is not the same as gone.** A failed LiveKit read is retried, and if it still fails, the
   probe changes nothing and tries again later.
4. **Only the first question starts an interview.** Opening the page and connecting are facts of their
   own (`opened_at`, `joined_at`). `started_at` means the first question began, and nothing less.
5. **One pure function decides.** `decideInterview(evidence, now)` holds every rule below, so each is a
   row in a table test, with no Temporal, LiveKit or clock in it.
6. **A conditional write settles a race.** A candidate joining as the probe closes the interview cannot
   go wrong: either the close finds `expires_at` moved and changes nothing, or the join finds it closed.

## The lifecycle

```
invited
│  reminders on days 2, 4, 6
│  opens the page: opened_at
│  connects to the call: joined_at
│
├─ no question by day 7 ──▶ dormant
│
▼  first question begins: started_at
started
│  if they leave: follow-ups at +1 hour, +2 days
│
├─ never comes back ──▶ evaluated on what
│                       they said ──▶ abandoned
│
▼  finished
evaluating
│
▼
evaluated  ──▶ the job can move them on
```

Neither label is tied to a kind of interview. The technical interview has no evaluation yet, so it stops at
`completed` until it gets one, then goes on to `evaluated` as screening does. If no plan can be written, the
candidate is never invited (`uninvited`).

**Where the candidate stands.** These can last days, and each one is reported to the job:

| Sub-phase | Means | Next |
| --- | --- | --- |
| `invited` | No question yet | Reminders, then `started` or `dormant` |
| `started` | First question began, not over | Follow-ups if they left, then an ending |
| `evaluated` | Over, with a report | **The job can move them on** (replaces `completed` as the gate) |
| `completed` | Over, with no report: no evaluation exists for technical yet, or screening's had nothing to read or failed | No automatic move |
| `abandoned` | Cut short: they left or asked to stop | Only a recruiter can move them on |
| `dormant` | Never reached a question. Replaces `expired` | Only a recruiter can move them on |
| `uninvited` | No plan could be written, as today | Only a recruiter can move them on |

**What the engine is doing.** These last seconds to minutes, then lead to a row above:

| Sub-phase | Does |
| --- | --- |
| `inviting` | Holds the charge, writes the plan, emails the invitation |
| `probing` | Reads D1 and LiveKit, and decides what comes next |
| `reminding` | Emails the reminder or follow-up the probe asked for |
| `cancelling` | Going dormant: writes it to D1, then cancels the charge |
| `settling` | Technical, over: settles the charge, or cancels it with no question answered |
| `evaluating` | Screening, over: evaluates, then settles the charge, or cancels it with nothing to read |

## The timeline

Reminders use today's `REMINDER_INTERVAL_MS` and `MAX_REMINDERS`:

```
Never joins     day 0 invitation → days 2, 4, 6 reminders (2 × 1, 2 × 2, 2 × 3) → day 7 dormant
Joins, no       day 3 joins and leaves before the first question → still `invited`, so the reminders
question        on days 4 and 6 still go → day 7 dormant
```

Once the first question has begun, invitation reminders stop and follow-ups begin. Beginning it also
leaves at least `START_GRACE` (1 day) to finish, so someone starting near the deadline can still return:

```
expires_at = max(expires_at, started_at + START_GRACE)

Starts on day 1 at 10:00  → max(day 7, day 2) = day 7, unchanged
Starts on day 6.9         → max(day 7, day 7.9) = day 7.9

Leaves on day 1 at 10:00  → follow-ups: day 1 at 11:00 (+1 h), day 3 at 10:00 (+2 days)
Leaves on day 6.9         → follow-up at +1 h; +2 days falls past day 7.9, so it is never sent
Leaves, then rejoins      → left_at clears; leaving again starts the follow-ups over
```

The 1-hour delay lets a dropped call rejoin from the page, which already offers it, without an email.
A follow-up has one neutral wording ("your interview stopped before it finished; continue from where
it stopped"), as it cannot always tell whose fault it was, and should not accuse anyone.

## What it keeps

[data.md](data.md) holds the new columns, the `interview_sessions` table and how time is counted. An
interview has 15 minutes, or 60 for technical, across all its sessions, counted from the time talked,
and 2 more to close.

## The workflow

The run stays the FSM it is: the probe is one more work phase, and `state.deadline` becomes the probe's
next look. It keeps only what sets its next timer, and reads everything else from each probe:

```ts
{ status: "invited" | "started"; id; chargeId; reminders; followUps; nextProbeAt; due; unknownSince }
```

**A count is set from the clock, never added to**, so an engine asleep through two reminders sends one:

```
reminders due = min(3, floor((now − invited_at) / 2 days))
5 days in, 1 sent → 2 due → sends one, sets 2;   20 days in → 3
```

**Rebuilding gets simpler.** Any `invited` row with a pending charge starts at `probing`, and the probe
works out the rest. What it cannot say is accepted as today: a restart may skip a reminder, never repeat one.

| Row | Charge | Rebuilds to |
| --- | --- | --- |
| `invited` | pending | `probing` |
| `invited` | none | Left alone, as development's rewinds write it |
| `completed` | pending, screening | `evaluating` |
| `completed` | pending, technical | `settling` |
| `completed` | none | By its report and reason: `evaluated`, `abandoned` or `completed` |
| `dormant` | pending | `cancelling` |
| `dormant` | none | `dormant` |

Runs open at deployment continue as new on the newest build, as today. Their carried state fails the
strict parse, so they rebuild from D1 and probe. Development's rewinds keep working, once they write the
new columns.

**A step that fails never fails the run.** An activity out of attempts throws into the workflow, after
only 1 + 2 + 4 + 8 = 15 s of waits on `DATABASE`'s policy. That ends the run, and a failed run has no timer
left, so a short D1 outage would strand the candidate until something next signals them. Each step of this
lifecycle catches its failure, stays at its phase and looks again in 5 minutes. Today's interview steps
do not, so stage 3 changes them too.

## Stages

Each is one commit, verified and reviewed before the next.

1. **The screening invitation.** Send the template that exists. It needs nothing else.
2. **The evidence.** The migration, `join`, `interview_sessions`, timestamps in transcripts, the LiveKit
   read and the pure `decideInterview`. Nothing acts on them yet.
3. **The probe.** Wire it in, with `interview-changed` and the rebuild, removing `interview-ended`. This
   alone fixes the lost end, the missing end and the invitation running out during a call.
4. **Reminders, dormancy, follow-ups.** The email template in both languages per `VOICE.md`, with the
   candidate's pages.
5. **Time across sessions.** Every clock reads the time talked, the agent's code ends the call 2 minutes
   past the limit, and `connect` refuses once the time is used up.
6. **The evaluation, on its own.** Questions, score and a script over real transcripts. Not wired.
7. **The evaluation, wired.** `evaluating`, the charge after the report, and the job's gate moved.

## Not here

- **Evaluating the technical interview.** Its place is kept: `settling` becomes `evaluating` when it comes.
- **Duplicate emails.** `sent_emails` ([idempotency.md](../../job/idempotency.md)) stays its own work.
  Until then a timed-out send may repeat, as today.

## Open questions

1. **What does `dormant` close?** I recommend the same as `expired` today: the link closes and the charge
   is cancelled, freeing the budget's slot, and a recruiter can move them by hand. The assessment's dormant
   stays open, but it holds no charge until a submission, and an interview holds one from the invitation.
2. **Are 2 follow-ups, at +1 hour and +2 days, right?** Only the invitation's reminders and the day left
   after starting were decided, not these.
3. **What happens to an interview cut short?** I recommend: evaluated on what was answered, the charge
   settled if at least one question was, and not moved on automatically (`abandoned`). A recruiter still
   can. The alternative moves them on with a low confidence, which means little until scores choose.
4. **Does a session that failed on our side use up their time?** I count it: they did talk, their finished
   answers are kept, and a crash costs only the question in progress. Giving it back is fairer, at the cost
   of more calls we pay for.
5. **What happens to an open invitation when its job closes?** Nothing here changes it, and I would
   leave it to the job's plan, but it needs an owner.

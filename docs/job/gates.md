# Gates

Approved. How the job workflow decides who moves to the next stage, and how many (`engine/src/workflows/job/selection.ts`).
"Default" numbers are guesses to tune on real jobs.

## The idea

**The funnel is pulled from its end.** Each stage asks the one before it for only as many candidates as it can use.
When a later stage is busy or full, the earlier ones stop, so the budget is never poured into the cheap stages.

A **seat** is what the recruiter pays for, and a stage's cap counts seats. Everything before the seat is free, so we can
invite more candidates than there are seats.

| Stage | Free | Seat taken (charge held) | Settled | Cancelled |
| --- | --- | --- | --- | --- |
| Analysis | Applying: anyone can apply, whatever the budget | The job releases the application to be read, once there is budget | Reports and score saved | Anything fails |
| Screening | The invitation and the plan | The candidate shows up: they first connect | Evaluation and score saved | Anything fails from the join to the score, or they never reach a question |
| Assessment | The invitation, the submission and its archive | The job releases the submission to be evaluated, once the budget and the job's state allow | Evaluation and score saved | Anything fails, or nothing could be read |
| Technical | As screening | As screening | As screening | As screening |

## Who touches the money

The job decides who is invited, and which applications and submissions are released. It never touches the ledger. The
application workflow owns its candidate's charge.

| Step | Who |
| --- | --- |
| Choose who is invited, and release analysis and assessment evaluation | Job workflow |
| Hold, analysis and assessment | Application workflow, when the job releases it |
| Hold, interviews | The join request (`web/src/server/calls.ts`) |
| Settle or cancel, every stage | Application workflow |

**No seat, no charge.** A candidate who never responds holds nothing, so there is nothing to cancel, and they block
nobody.

**The charge settles last,** once the evaluation and score are saved, so a settled charge always has a score behind it.
An evaluation that keeps failing is tried for a day (default), then its charge is cancelled.

**A candidate who leaves mid-interview** is settled only when they clearly left or asked to end, and we have a report.
When we cannot tell, or the failure was ours, the charge is cancelled.

**Interviews hold at the join request** because the candidate is waiting for a yes or no there, and a workflow cannot
answer that. `Transactions.hold` gives back the existing charge when asked again, so the workflow finds that charge
when it settles or cancels. Today this hold happens at the invitation, which lets a silent candidate block a seat for
the 7 days the invitation lasts.

`Transactions.hold` stays the final check on the cap and the credit.

**When seats run out:**

- **Interview:** the join is refused before any work is done, and the page says the round has filled.
- **Open invitations:** once a stage has no seats left, the job withdraws those not yet started, with an email.
- **Assessment:** a submission with no seat is kept, with no evaluation and no charge. Later, the recruiter will be asked
  for permission to spend on it.
- **Analysis:** the application waits, unread and unpaid.
- **A stage that fills after the job released someone:** the hold is refused, and they go back to waiting, at the front
  of the queue for analysis.

## How many seats

A cap the recruiter set is that stage's seats. Any stage without one takes its seats from a healthy ratio, so an open
budget still has a shape:

```
default ratio    analysis 20 : screening 6 : assessment 3 : technical 1
one technical interview, with every seat it takes to reach it:
                 20 × 20 + 6 × 60 + 3 × 35 + 1 × 220 = 1,085 EGP
```

The number of technical interviews is as many as the credit affords, unless a cap implies fewer:

```
funds = available credit + what this job has already spent or holds

funds 5,000:  5,000 / 1,085 = 4 technical interviews → 80 / 24 / 12 / 4 seats = 4,340 EGP
funds 2,500:  2,500 / 1,085 = 2 technical interviews → 40 / 12 / 6 / 2 seats = 2,170 EGP
only assessment capped at 15:  15 / 3 = 5 technical interviews → 100 / 30 / 15 / 5, with the recruiter's 15 kept as it is
only technical capped at 20, funds 25,000:  20 technical interviews → 400 / 120 / 60 / 20 seats = 21,700 EGP
```

Funds include what the job has spent, so its seats do not shrink as it spends its own money. Another job spending the
same credit does shrink them. There is no fixed number of technical seats: we optimize for the result, so a job takes as
many as the money and the caps allow, in the ratio above.

## How many to invite

Not everyone invited shows up. Each stage has a **show rate**, and we allow for it by inviting more people than there
are seats. We also offer a stage's seats a part at a time, so the first strong candidates do not take them all and
later ones can still compete.

Each round, a stage works out **how many invitations it can still send**:

1. **Seats offered this round:** a third of the stage's seats, at least 5, and never more than the seats left.
2. **Invitations wanted out:** the seats offered ÷ the show rate, rounded up.
3. **Invitations it can still send:** that, minus those already open.

Analysis sends no invitations, so its reads in progress count as its open invitations.

An invitation stops being open when the candidate shows up or submits, or when we give up on them: an interview
invitation unused after 7 days, or an assessment whose 3 reminders, one every 2 days, went unanswered (about day 8). A
submission waiting to be evaluated counts as a seat spoken for, so it comes off the seats left.

Assessment with 5 seats and a show rate of 0.5, which fills as invitations close:

```
day 0   5 seats left: 5 / 0.5 = 10 wanted out, none open                  → send 10
day 3   3 submitted, 2 seats left: 2 / 0.5 = 4 wanted out, 7 still open   → send 0
day 10  we gave up on 5 of those 7, so 2 are open: 4 wanted out − 2       → send 2, to the best waiting
```

A big stage is offered in parts. Screening with 30 seats and a show rate of 0.7 offers 10 seats first, so it sends
10 / 0.7 = 15 invitations rather than 43, and the rest of its seats wait for the candidates still to come.

| Default | Show rate | Pass rate (of those who take it, clear the next gate) |
| --- | --- | --- |
| Analysis | 1 | 0.55 |
| Screening | 0.7 | 0.5 |
| Assessment | 0.5 | 0.6 |
| Technical | 0.8 | none: the last stage |

A job uses its own rates once a stage has 10 outcomes. The show rate is never taken below 0.5, so invitations never pass
twice the seats.

## Keeping the stages in balance

**Before inviting anyone to a stage, ask the next stage whether it needs more people. If it does not, invite nobody.**
Each round starts at technical, which has no stage after it, so only its seats limit it, and walks back to analysis.
Every other stage answers six questions. Here is screening:

1. **How many does the next stage want?** 2 for each invitation it can send (default), to have a choice. The assessment
   can send 10, so 20.
2. **How many are on their way?**
   - Waiting at its gate, above the floor: 6.
   - This stage's open invitations × show rate × pass rate: 10 × 0.7 × 0.5 = 3.5.
   - In this stage now, submissions waiting included, × pass rate: 5 × 0.5 = 2.5.
   - In all, 12.
3. **How many are we short?** 20 − 12 = 8, never below 0.
4. **How many invitations would produce them?** Each person invited gets through 0.7 × 0.5 = 35% of the time, so
   8 / 0.35 = 23.
5. **How many can this stage still send?** Its limit is 15 and 10 are open, so 5.
6. **It sends the smaller number:** 5.

If the next stage can send nobody, it wants nobody, so the stage before it stops, and so does the one before that.

A job with 100 / 30 / 15 / 5 seats on its first round, with nobody on their way yet:

| Stage | People wanted by the next stage | Invitations that would take | Can still send | Sends |
| --- | --- | --- | --- | --- |
| Technical | none, the last stage | none | 5 / 0.8 = 7 | 7 |
| Assessment | 2 × 7 = 14 | 14 / (0.5 × 0.6) = 47 | 5 / 0.5 = 10 | 10 |
| Screening | 2 × 10 = 20 | 20 / (0.7 × 0.5) = 58 | 10 / 0.7 = 15 | 15 |
| Analysis | 2 × 15 = 30 | 30 / 0.55 = 55 | 34 | 34 |

Analysis reads 34 applications. About 19 clear the floor, screening still wants 11 more, and 20 more are read. With 30
to choose from, the best 15 are invited. Screening has then reached its limit, so analysis stops at 54 of its 100 until
screening needs more. When technical is full, every earlier stage stops.

Anyone can apply, however far past the cap. Applicants beyond what analysis has been asked for wait, unread and unpaid,
in the order they applied.

## Who goes

**The score at a gate** is a weighted sum of the stages so far, leaning on the latest (default weights):

| Gate into | Analysis | Screening | Assessment |
| --- | --- | --- | --- |
| Screening | 1 | | |
| Assessment | 0.3 | 0.7 | |
| Technical | 0.15 | 0.25 | 0.6 |

```
assessment gate: analysis 80, screening 55 → 0.3 × 80 + 0.7 × 55 = 62.5
```

Then, at each gate:

1. **Flagged, or no score:** no gate, as today. A GitHub or LinkedIn that is empty or not given is a flag, and a hard stop.
2. **Latest stage's score under the floor** (default 40): waits, with the reason recorded, so a strong CV cannot cover
   a bad interview. Nobody is rejected yet: there is no rejected phase or email.
3. **Confidence under 0.4** (default): waits for the recruiter, and is never decided on missing evidence.
4. **Everyone else is ranked,** and the best are invited, as many as the stage can send. Ties go to who finished the
   stage first, then the application id, so the same input gives the same result.

The gate invites once it has 2 candidates waiting for each invitation it can send, or nothing more is on its way, or
someone has waited 5 days (default), so nobody is forgotten.

**Assessment submissions pass the same kind of gate before they are evaluated.** They are ranked on analysis and screening,
by the weights above, and the best are evaluated while the job is open, seats are left, and the technical gate lacks
candidates. With 5 seats and 7 submissions, the 5 ranked highest are evaluated and the other 2 wait.

Scores never read name, gender, age, religion, nationality or the photo.

## A round

A round runs when a candidate reports a phase, credit is added, or a waiting candidate's deadline passes. It is three
small activities, each safe to repeat:

1. **Decide:** read scores, caps, charges and credit from D1, run the pure function above, and return who moves.
2. **Release:** start the workflows of applicants selected for analysis, and signal the submissions selected for evaluation.
3. **Advance:** signal the candidates selected at each gate.

The rules are a pure function with no clock, database or randomness, so they can be tested alone. Their fractions are
never floating-point: rates, weights and scores are `Q` values (`packages/common/src/math.ts`), whole numbers with a
scale, so 70% is 70 units of `percent` and 62.5 points is 6,250 units of `points`. Those whole numbers, each with its own
type, are what the database and Temporal carry; `Q` appears only while calculating.

## Staying in step

A job's fresh run reads D1, which an application can be about to change. Three things keep them agreeing:

- **Versions.** Each report counts up in `application_sync`, and the job ignores one no newer than it knows.
- **Reserved moves.** A move is written before it is sent, so a restart still counts the candidate as moved; their next report clears it.
- **Reports again.** A fresh run signals those released, and any at rest tells it again where it stands.
- **Moves by hand.** They go through the job too (`advance-requested`), so they are reserved and counted like a round's.

## What changes in the code

- `selection.ts` holds the funnel, and `determinePhase` stops treating "someone is at a gate" as work, or a waiting
  candidate would spin the loop.
- `toSignal` is what a run still has to signal, and `queue` waits for analysis. A fresh run signals again everyone with an analysis charge.
- The interview's hold moves from `inviteToScreening` and its technical twin to the join.
- Applying is no longer refused at the analysis cap: `takesApplications` and `isFull` go, from `Applications.apply`
  and from `web/src/server/applications.ts` and `postings.ts`.
- A submission is emailed its receipt and archived, then rests in a new phase until the job releases it. The hold moves
  to that release, ahead of the evaluation.
- An interview evaluation stops retrying without end, and cancels its charge after a day (default). This changes the
  approved `docs/interview/screening/evaluation.md`, and its technical twin, in the same stage.
- `holdCharge` no longer waits without end on `BudgetReached`, as a full stage is now normal.
- `models.scores` gains a read of a whole job's scores.
- Credit added signals the org's open jobs.

## Stages

1. **The rules alone:** the weighted score, the seats, how many each stage can take, and who goes, in
   `engine/src/gates/`, with tests. Not wired to anything.
2. **Charges:** the interview's hold moves to the join, and a refused join shows that the round has filled. Applying
   stops being capped, submissions wait to be released, and an evaluation that keeps failing cancels its charge.
3. **The gates act:** rounds run, analysis is released in waves, and candidates advance or wait.
4. **What people see:** withdrawn invitations and their email, and why a candidate is waiting, for the recruiter.
5. **The workflow under test:** integration tests for the job workflow, with its coverage reported through
   `@temporalio/nyc-test-coverage`.

## Costs we accept

- **Slower to fill.** Holding earlier stages until later ones need candidates adds days, as an invitation can stay open
  for 7. Waiting is the price of not overspending.
- **Over-inviting sometimes overshoots.** With 10 invited for 5 seats at a show rate of 0.5, there is a 38% chance that more
  than 5 arrive.
- **A plan for every invitation.** Sonnet writes one per interview invitation, and a no-show pays for none of it, as today.
- **Late applicants wait in order.** A strong one who applies late is read only when analysis is asked for more.

# The probe

Draft for review. How the engine finds out where an interview stands, instead of trusting the agent to
say so: part of [the lifecycle](plan.md), whose rules it keeps. Numbers marked "default" are starting
points to tune.

Two activities, D1 first, each with its own retries. The room is only read when D1 does not already say
the interview is over, so a LiveKit outage can never hold up an interview that has ended:

| Source | What it gives | How |
| --- | --- | --- |
| D1 | Status, end reason, `joined_at`, `rejoined_at`, `started_at`, `left_at`, `expires_at`; must questions left; the interview's sessions | One read |
| LiveKit | The room: empty, occupied or unknown | `listRooms([id])`, then `listParticipants(id)`, counting `STANDARD` and `AGENT` kinds, so Egress is ignored |

**A LiveKit failure is retried like any other.** The read throws, and Temporal tries again, as for D1: 5
attempts, waiting 1 + 2 + 4 + 8 = 15 s. Only when those run out is the room `unknown` (row 3), and the next
look, 5 minutes later, retries from the start. So a short failure is never seen, and a long one keeps
being tried. A D1 read that runs out also looks again in 5 minutes, as the run stays alive (the plan's "A
step that fails").

The engine has no LiveKit access yet: it needs `livekit-server-sdk`, its config, and `LIVEKIT_*` passed in
`containers/src/container.ts`, whose Worker already holds them for Egress.

## What it decides

**The engine never touches a call.** It only reads the room: ending a call is the agent's alone. A room
still occupied at 22 minutes for screening (15 + 2 + 5) or 67 for technical (60 + 2 + 5), both default, logs
an error for a person, and the probe goes on looking. Those minutes are the longer of the time talked and the
time since the last connect, as an agent that died stops counting the first.

First match wins. "Time used up" is the limit: 15 or 60 minutes talked across all sessions.

| # | Evidence | Does | Then looks again |
| --- | --- | --- | --- |
| 1 | D1 says `completed` or `dormant` | Closes as D1 says, whatever the room says | Never |
| 2 | Room occupied, or connected under 2 minutes ago (default) | Nothing: never remind or close a live call | +5 min (default) |
| 3 | Room unknown, for under 6 hours (default) | Nothing | +5 min |
| 4 | Screening, `started_at` set, must questions all finished, room empty | Ends `covered`: the agent never said so | Never |
| 5 | `started_at` set, time used up, room empty | Ends `out-of-time` | Never |
| 6 | Past `expires_at`, `started_at` set, room empty | Ends `candidate-left` | Never |
| 7 | Past `expires_at`, `started_at` null, room empty | `cancelling`: dormant | Never |
| 8 | `started_at` set, room empty, `left_at` not set | Writes `left_at` | Next due |
| 9 | `started_at` set, room empty, follow-up due | Emails it, type `resume` | Next due |
| 10 | `started_at` null, room empty, reminder due | Emails it, type `start` | Next due |
| 11 | Otherwise | Nothing | Next due |

**Just connected counts as a call.** Web hints the engine as it hands out the token, so the look that
follows finds the room empty until the candidate gets there. Without row 2's 2 minutes, it would write
`left_at` for someone arriving, and start their follow-ups.

**Next due** is the earliest of the next reminder or follow-up, `expires_at`, and, while a join is recent,
the first look: the latest of `joined_at` and `rejoined_at`, + minutes + 2 + 3, so 20 for screening and
65 for technical. A call always gets looked at once, even if every hint is lost.

After 6 hours of not knowing, an empty room is assumed. LiveKit is the call, so with it out for that long
no call is going on, and a closing cannot wait for ever. Rows 3, 6 and 7 meet there.

**Finished means done or skipped, and only must questions count.** A candidate dropped during an
if-time question has nothing required left, so they get no follow-up. One dropped during their last must
question has it `in-progress`, so they do. Row 4 is the screening's alone: the technical interview's
coding question follows its review's questions with none of its own, so finishing them ends nothing.

## How often

The engine's container lives 15 minutes each time it wakes (`sleepAfter`), so a probe every minute
would keep one running through every call. These looks cost far less:

```
screening call, hints delivered:   join at 0 → wakes; agent ends at 14 → still awake → one wake
                                   agent ends at 17 → awake again → two wakes, 30 minutes at most
screening call, every hint lost:   the first look at 20 → one wake; found by minute 20 at the latest
never joins:                       days 2, 4, 6, 7 → four wakes in a week
```

Reminders and closings may land on the top of the hour, as [signals.md](../../job/signals.md) proposes.
Looks during a call may not, as an hour's delay would hold up the report and the job.

## The hint

`interview-ended` goes, along with `interview-unheard`. One signal replaces them, carrying no state:

```
interview-changed { interviewId }    → the probe runs now, if the run follows this interview
```

- **Web sends it at each join**, so the run learns of a join before the next reminder, days away.
  Sending it never fails the join: a call must not depend on Temporal.
- **The agent sends it** after `end-interview`, and when its session closes.

This changes one row of [signals.md](../../job/signals.md): the agent keeps writing its end to D1, so the
run is not the row's only writer, and this signal needs no `pending_signals` row, as a lost one is
already covered.

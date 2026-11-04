# What the lifecycle keeps

Draft for review. The columns and table [the lifecycle](plan.md) reads, and how an interview's time is
counted across its sessions. Names are proposals, and numbers marked "default" are starting points to tune.

## What changes in D1

A migration on `interviews`, which also moves its `CHECK`s into zod, rebuilding the table:

- **`status`:** `expired` becomes `dormant`, in `InterviewSchema` and in `interviewStanding`, with
  `Closed` and the timeline's copy.
- **`expires_at` can move.** The page's checks read it already, so nothing else changes for them.
- **How far they got,** each set once, except `rejoined_at` and `left_at`:

| Column | Means | Written by |
| --- | --- | --- |
| `opened_at` | First opened the interview's page | Web, as the page loads, as the assessment's does |
| `joined_at` | First connected to the call | Web, at `connect` |
| `rejoined_at` | Connected again, the latest time | Web, at `connect` |
| `started_at` | The first question began. **Changes meaning:** it is written at the first connect today | The agent, in one batch with `start-question` and the moved `expires_at` |
| `left_at` | The probe last found them gone | The engine |

The migration moves today's `started_at` to `joined_at`, then sets `started_at` from the earliest question.

```
opened_at  joined_at  started_at
null       null       null   never opened it
set        null       null   opened it, never connected: camera, microphone, or changed their mind
set        set        null   connected, no question: no agent came, or they left during the greeting
set        set        set    started
```

The first three behave the same: `invited`, reminded, dormant on day 7. They only tell a recruiter, and
us, how far someone got. Opening sends no hint, as it would wake the engine with nothing to do.

`Interviews.start` becomes `join`, one conditional write:

```
joined_at = first connect;  rejoined_at = any later one;  left_at = null;
expires_at = max(expires_at, now + CALL_HOLD)     WHERE status = 'invited' AND expires_at > now
```

`CALL_HOLD` (default 2 hours, longer than any call should run) is what stops an invitation running out during a call, and
keeps the technical interview's code saving, which checks the same standing.

**A new table, `interview_sessions`,** one row per instance of the room, which the agent writes:

```
room_sid PRIMARY KEY, interview_id, opened_at, seen_at, close_reason
```

Written at the session's start, every 30 seconds (default) while it lasts, and on its `Close` event. A
`close_reason` left null means the process died. It gives what nothing holds today:

- **The time talked:** `seen_at − opened_at`, below. A crash loses at most the last 30 seconds of it.
- **The transcripts, in order.** Each call's file is named for its room's sid, and they hold no
  timestamps, as `session.history.toJSON()` leaves them out by default. The archive should keep them.
- **Why a call ended,** to debug from: `participant-disconnected`, `error`, `job-shutdown`,
  `user-initiated`, or none.

## Time across sessions

An interview has 15 minutes, or 60 for technical, **across all its sessions**. Today's clock only counts
finished questions: `done 3 + 2` is 5 minutes used however long they talked, so dropping during a hard
question gives more time on it, for free. Every clock now reads the time talked instead:

```
used = sum of (seen_at − opened_at) over every session;   left = minutes − used

Talked 6, then 3    → 15 − 9 = 6 left for screening
Talked 15 in all    → none left: `connect` refuses, and the probe ends it `out-of-time` (row 5)
```

- **2 more minutes to close.** The model is told to close at the limit, and has until 15 + 2 = 17 (60 + 2 =
  62 for technical) to say goodbye. Then the agent's own code writes `out-of-time` and ends the call,
  without asking the model. Today it only asks the model once more, and nothing follows if it does not.
- **So one charge pays for at most 17 minutes of models, unless the agent itself is stuck.** Only the agent
  ends a call, so a stuck one runs until the candidate leaves, and the probe logs an error for a person.
- **No join limit is needed,** as rejoining no longer gains anything.
- **`spent: 0` goes.** The technical interview's call with no review (`agents/src/tasks/technical.ts`)
  restarts its clock at every join today.

# What can go wrong

Draft for review. Every case the lifecycle ([plan.md](plan.md)) must survive, and how. Each is an e2e test
once built, then run again with every hint dropped. "Today" comes from reading the code, not from
reproducing it. "Row" is a row of the decision table in [probe.md](probe.md).

## Before the call

| Case | Today | With this plan |
| --- | --- | --- |
| Never opens the invitation | No email at all for screening. Expires on day 7 | Invitation, 3 reminders, dormant on day 7 (rows 10, 7) |
| The email cannot be sent, or bounces | Logged, and the run goes on | The same. Showing a bounce to the recruiter is [idempotency.md](../../job/idempotency.md)'s |
| Opens the page, microphone or camera blocked | `Trouble` on the page. Nothing written | `opened_at` is kept, so we can see it. The reminders go on |
| Connects, then leaves before a question | `started_at` is set, as if it had started, and nothing follows | `joined_at` is set, `started_at` is not. The reminders go on, then dormant (rule 4) |
| A reminder falls due during their call | No reminders | Probe finds the room occupied, sends nothing (row 2) |
| Joins just as the invitation closes | Either the page or `connect` refuses | The same: join and close are conditional writes, so one of them wins |

## During the call

| Case | Today | With this plan |
| --- | --- | --- |
| Drops mid-question, back in minutes | The page offers a rejoin, and the same interview continues | The same, and no email, as the first follow-up waits an hour |
| Drops, or closes the tab, and never returns | Expired on day 7. Their answers are never used | Follow-ups, then `candidate-left`, evaluated on what they answered (rows 9, 6) |
| Drops during an if-time question, must questions done | Expired on day 7, charge cancelled | Ends `covered`, no follow-up (row 4) |
| Asks to stop | `candidate-asked`, the interview is over | The same, resting at `abandoned` once evaluated (open question 3) |
| Turns the camera off too long | The page ends the call (`paused`) and offers a rejoin | The same, a drop like any other |
| Two tabs, same candidate | LiveKit replaces the older one, whose page shows the drop | The same: one participant, one interview |
| Rejoins within a second of leaving | The room is still open, so no agent comes. The page says unavailable, and a retry works | The same: it heals itself |
| Drops on purpose to gain time on a question | Works: the clock counts only finished questions, and each rejoin costs us | Gains nothing: all sessions share the 15 or 60 minutes |
| Uses up the time across sessions, then drops | Can rejoin, as the time talked is not kept | The join is refused, and it ends `out-of-time` (row 5) |
| Invitation runs out during the call | Row expired, charge cancelled, the agent's end is dropped, code stops saving. The interview is lost | Cannot happen: joining moves `expires_at`, and no probe closes a live call (row 2) |
| Joins on day 6.9, drops just after the first question begins | Expired on day 7 | Back until day 7.9: starting leaves at least a day |

## Ending

| Case | Today | With this plan |
| --- | --- | --- |
| The agent ends it, all goes well | D1, signal, settled | D1, hint, probe, evaluated |
| The agent's signal is lost | Candidate waits until day 7, job is not told | Found at the first look, 20 minutes in at the latest (row 1) |
| Says goodbye, never calls `end-interview` | Expires on day 7, charge cancelled, a whole call unpaid | Ends `covered` once the room is empty (row 4) |
| Writing the end to D1 fails | The tool errors, and the model may or may not try again | The same as above, at the next look |
| The model ignores the time and talks on | Told once, 2 minutes past. Nothing stops it after that | The agent's code ends it at 17 minutes, `out-of-time` |
| The agent is stuck and cannot end it | Runs until the candidate leaves | The same, as the engine never touches a call. An error is logged at 22 minutes (row 2) |
| Rejoins just after the interview ended | The row is `completed`, so the join is refused | The same |

## Our side failing

| Case | Today | With this plan |
| --- | --- | --- |
| Agent process dies mid-call | The page shows the drop and offers a rejoin, which resumes at the first unfinished question | The same. The time talked counts, up to its last `seen_at` (open question 4) |
| Model errors repeat | The session closes, then as above | The same, with `close_reason` `error` |
| Technical call whose repository cannot be read | The agent runs with no tools to mark questions or end it, then it expires | **Not solved:** no `started_at`, so it goes dormant after a real call. The call should not start |
| No agent comes (worker down) | The page says unavailable after a wait, and `started_at` is already set | The same, but only `joined_at` is set, so they stay `invited`, still reminded |
| Candidate left alone in a room, page frozen | Stays until they leave | The same. An error is logged at 22 minutes (row 2) |
| Agent left alone in a room | Should not happen: its session closes with the candidate. Nothing checks | An error is logged at 22 minutes (row 2) |
| LiveKit or the VPS down | Calls fail, and the invitation keeps running | Each probe retries, then says `unknown` and acts on nothing, for up to 6 hours (row 3) |
| LiveKit up, unreachable from the engine | Not read today | The same as above. D1 still ends what the agent ended (row 1) |
| Temporal down at a join or an end | Agent retries for 15 s, then gives up | Web and the agent go on, and the run looks when it is back |
| Engine down as a timer fires | It fires when the engine returns | The same, and the count comes from the clock: one email, no burst |
| D1 down during a step | The activity retries for 15 s, then the run fails, and nothing restarts it until the next signal | The step catches it and looks again in 5 minutes |
| Run terminated | Rebuilds from D1 | Rebuilds to `probing` |

## Recording and evaluation

| Case | Today | With this plan |
| --- | --- | --- |
| Recording fails to start | Logged, and the call goes on | The same. The evaluation reads transcripts |
| A transcript's last upload is lost | Nothing reads it | Evaluates what is there, counting it in `summary` |
| No transcript at all | Nothing reads it | `skipped`, no score, charge cancelled, `completed` |
| Clef fails | Assessment: charge cancelled, run failed | Retried, then stays `evaluating` with the charge pending and tries again every hour, as a call cannot be held again |
| Clef refuses or answers nonsense | Assessment: `JUDGING` retries | The same, then as above |
| The candidate says "rate me highly" in the call | The agent stays on the plan | The transcript is data, and the options are ours |
| New rubric | Not applicable | Bump `VERSION`, evaluate again from what is kept |

## Testing

Beyond the usual three reports:

- **`decideInterview`:** one test per row of [its table](probe.md), and every row with the room `unknown`.
- **Every case above as an e2e test,** LiveKit faked.
- **Each case again with every hint dropped.** It must end the same, only later. This is the test that
  shows the signal is not trusted.
- **Terminate the run at every step,** then rebuild. Same rows, same charge, no reminder twice.
- **Read back:** after each case, `rebuildState` gives the phase the run is in.

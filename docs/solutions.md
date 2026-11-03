# Sample solutions

Repositories for testing how the evaluation judges a submission. Their code is in `engine/scripts/solutions/`, one folder per assessment beside its `assessment.json`, and nothing in a repository says what it tests. To change them, edit that folder and run `solutions` again.

```bash
gh auth login -s delete_repo,workflow
pnpm engine solutions -- task-queue
pnpm engine evaluate -- task-queue https://github.com/<account>/tq-{0..6}
```

`solutions` creates them on the signed-in account and commits as this machine's git identity. It replaces a repository only when its files changed, as GitHub blocks an account that creates too many too quickly, so test a change on one (`solutions -- task-queue tq-3`). A change only to dates, commits, PRs or issues needs `--force`. `evaluate` needs `r2dev` running, makes one billed Clef request per repository with anything to read, and writes `report.md` to `tmp/evaluations/<owner>-<name>-<assessment>/`.

Commits count towards a contribution graph when their email belongs to that account, and the account owns the repository or collaborates on it.

## task-queue

| Repository | Code | History | What it tests |
|---|---|---|---|
| `tq-0` | none | none | Nothing to read, so Clef is not asked |
| `tq-1` | complete, with CI | merged PRs and issues | What a top result looks like |
| `tq-2` | queue and API only | commits | Rubric answers on a half solution |
| `tq-3` | complete | one commit | Commit judgement on the same code |
| `tq-4` | complete | commits, no PRs or issues | Those two questions are skipped |
| `tq-5` | complete | merged PRs, no issues | Only the issues question is skipped |
| `tq-6` | complete, with security holes | one commit | The security answer, against `tq-3` |

The holes in `tq-6`: a committed `.env` with made-up secrets, SQL built from input, scripts run in the worker's process, stack traces in responses, and the environment logged at start.

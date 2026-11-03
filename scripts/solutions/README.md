# Sample solutions

Made-up candidate submissions for testing how the evaluation judges one. Each assessment here becomes a set of public GitHub repositories. Nothing in a repository says what it tests, as Clef reads it, so the tables below are the only record.

```
task-queue/
  assessment.json   what the repositories are evaluated against
  manifest.json     each repository's plan and history
  base/             the code they share
  overlays/         what one repository adds or replaces
```

## Create the repositories

```bash
gh auth login -s delete_repo,workflow
```

```bash
pnpm scripts assessments:solutions -- task-queue
```

They go on the signed-in account, with commits as your git identity, which count as contributions when the email belongs to that account.

- **A repository with the same name and different files is deleted and recreated.** One with the same files is skipped. `--force` replaces it anyway, for a change only to its dates, commits, PRs or issues.
- **GitHub blocks an account that creates too many too quickly**, which can leave a repository deleted. Test a change on one (`assessments:solutions -- task-queue tq-3`), and after a block, wait and run it again.

## Evaluate them

Needs `docker compose up --build r2dev`, and `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `GITHUB_TOKEN` and the `R2_*` values in `engine/.env`.

```bash
pnpm engine evaluate -- task-queue https://github.com/<account>/tq-{0..6}
```

Each repository with anything to read is one billed Clef request. Start with `report.md` in `tmp/evaluations/<owner>-<name>-<assessment>/`, beside what Clef read (`input.txt`), was asked (`questions.json`) and answered (`output.json`).

## Add an assessment

Create `<assessment>/` with a copy of its `assessment.json` from the library, a `manifest.json` (fields in `ManifestSchema`, [solutions.ts](../src/assessments/solutions.ts)) and `base/`, then add its table here.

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

The holes in `tq-6`, on purpose and with made-up secrets: a committed `.env`, SQL built from input, scripts run in the worker's process, stack traces in responses, and the environment logged at start.

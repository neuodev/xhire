# @xhire/db

Xhire's D1 database: the schema and the models that query it. Queries are built with
[Kysely](https://kysely.dev), a typed query builder, not an ORM. Every query lives in this
package, and the rest of the codebase works with the models it exports.

```
migrations/     the schema, as numbered SQL files; the only source of it
data/           open datasets the seed migrations are generated from (see data/README.md)
scripts/        the generators: `pnpm db egypt` (places), `pnpm db skills` (skills)
src/database.ts the database queries run on, plugged in by each entry point
src/dialect.ts  Kysely's SQLite dialect running on D1
src/db.ts       the tables' types, the Kysely instance (`db`) and batch()
src/models/     one module per model: its queries
src/schemas/    the rows' zod schemas and types (`@xhire/db/schemas`, safe in the browser)
src/worker/     `@xhire/db/worker`: the models, on a Worker's `DB` binding
src/node/       `@xhire/db/node`: the models, on D1's REST API or a local SQLite file
test/           tests against a real D1 database, mirroring src/
```

Each runtime imports its own entry point, which plugs in where queries run.

```ts
// In a Worker (web): the `DB` binding of the request running each query, so every Worker
// using this package binds its D1 database as `DB`.
import { models } from "@xhire/db/worker";

const draft = await models.jobs.create(orgId, userId);

// In Node (the engine): D1's REST API, or in development the web's local SQLite file.
import { models, remote, setDb } from "@xhire/db/node";

const database = remote({ accountId, databaseId, token });
setDb(() => database);
```

Columns are camelCase in TypeScript and snake_case in SQL; Kysely's `CamelCasePlugin` maps
between them. Rows are still parsed with each model's zod schema.

D1 cannot hold a transaction open across awaits, so `db.transaction()` throws. A write spanning
several statements goes through `batch()`, which runs them atomically; each statement carries
its own guard (`where exists (…)`) since nothing can be checked between them.

## Tests

`pnpm db test` runs every test inside workerd against Miniflare's D1 (real SQLite), built
from `migrations/`. Coverage must stay at 100%; the run fails below it.

## Migrations

`migrations/` is the single source of the schema. `web/wrangler.jsonc` points its
`migrations_dir` at it, so `wrangler d1 migrations apply` runs these exact files, and the
tests build their database from them too.

A migration is never edited once applied anywhere; change the schema with a new file
(`0002_….sql`).

## Conventions

- **STRICT tables.** SQLite rejects a value of the wrong type instead of storing it.
- **Timestamps** are `INTEGER` milliseconds since the epoch (`Date.now()`).
- **Enums** are kebab-case `TEXT`. Their values are `const` arrays in `src/`, the source of the
  TypeScript unions, which zod checks on every write; no new `CHECK`.
- **IDs** are random UUIDs, branded per kind in `@xhire/common` (`UserId`, `OrgId`, `JobId`…),
  which only `asUserId()` and its siblings produce from a string. That keeps validation in one
  place and stops a user ID from being passed where an organization ID belongs. The SQL columns
  are plain `TEXT`.
- **Users** live in `users` (`0070_auth.sql`); companies in `organizations`, with their
  `members` and `invitations` (`0071_organizations.sql`).

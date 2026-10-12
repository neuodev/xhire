import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";

import { setDb } from "@/database";

// Tests import the models directly rather than through an entry point, so they plug in the
// test database themselves, as `@xhire/db/worker` does.
setDb(() => env.DB);

// Setup files can run more than once; applyD1Migrations skips migrations already applied.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

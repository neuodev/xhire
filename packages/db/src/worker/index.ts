/**
 * `@xhire/db/worker`: every model, for code running in a Worker (web). Loading it plugs in
 * the `DB` binding of the request running each query. Node code (the engine) imports
 * `@xhire/db/node` instead.
 */
import { env } from "cloudflare:workers";

import { setDb } from "@/database";

setDb(() => env.DB);

export { hashPassword, TOKEN_PREFIX, vaultKey } from "@/cipher";
export * from "@/models";
export * from "@/schemas";

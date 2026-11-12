/**
 * Web's wrangler config and the local state `pnpm web dev` keeps its bindings in, which the scripts
 * reach the local database and bucket through, as web does.
 */
import path from "node:path";

import { ROOT } from "@/lib/root";

/** Web's wrangler config, which names its D1 and R2 bindings: web/wrangler.jsonc. */
export const WEB_CONFIG = path.join(ROOT, "web/wrangler.jsonc");

/** Where wrangler keeps web's local bindings, the local bucket among them, as r2dev does. */
export const LOCAL_STATE = path.join(ROOT, "web/.wrangler/state");

/** Where getPlatformProxy finds them in that state: wrangler's v3 layout, under it. */
export const LOCAL_BINDINGS = path.join(LOCAL_STATE, "v3");

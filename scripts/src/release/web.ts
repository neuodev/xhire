/**
 * Web in production, through its own release (web/scripts/deploy.ts), which owns its settings: what
 * it runs with, the vault's checks on them, the migrations, the build and the Worker's secrets. The
 * whole release only runs it: first with --check, so a missing setting stops everything before
 * anything is deployed, then for real, once the containers Worker it calls is up.
 */

import path from "node:path";

import { ROOT } from "@/lib/root";
import { runRequiredCommand } from "@/release/command";

/** Web's workspace, which its release runs from. */
const WEB = path.join(ROOT, "web");

/** Pulls and checks web's production settings, deploying nothing; stops on any problem. */
export function checkWebSettings(): void {
	runRequiredCommand({ command: ["node", "scripts/deploy.ts", "--check"], cwd: WEB });
}

/**
 * `pnpm web release`: its typecheck and tests first, which turbo has cached from the release's
 * checks, then the migrations, the build and the deploy.
 */
export function deployWeb(): void {
	runRequiredCommand({ command: ["pnpm", "web", "release"], cwd: ROOT });
}

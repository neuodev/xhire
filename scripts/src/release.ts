/**
 * Releases xhire to production from this machine: the containers Worker and the images it runs,
 * then web, then checks every service answers. The VPS (Temporal, LiveKit, Redis) is not deployed
 * here: `pnpm infra plan` and `pnpm infra apply` do that, apart, and first when it changes.
 *
 *   pnpm scripts release
 *
 *   1. Vault: pulls production's settings for the containers Worker (release/containers.ts) and
 *      for web (web's own release, with --check), and stops on any missing, empty or filed as the
 *      wrong kind, before anything is built or deployed. VAULT_TOKEN, the shell's or the root
 *      .env's, must pull production.
 *   2. Checks: lints the repository, then typechecks and tests every workspace.
 *   3. Images: builds and pushes each image containers/wrangler.jsonc runs that Cloudflare's
 *      registry lacks; a tag already there is never pushed again (release/images.ts).
 *   4. Containers: deploys the Worker with its secrets, and deletes those the vault no longer has.
 *   5. Web: `pnpm web release` (web/scripts/deploy.ts): migrations, build, deploy, secrets.
 *   6. Health: web, the containers Worker, Temporal, LiveKit and Redis each answer (release/health.ts).
 *
 * It stops at the first step that fails, saying why; what earlier steps deployed stays deployed.
 * Wrangler deploys as this machine's login (`wrangler login`), and Docker must be running when an
 * image is to be built.
 */

import { ROOT } from "@/lib/root";
import { printSection, runRequiredCommand } from "@/release/command";
import { deployContainers, pullContainersSettings } from "@/release/containers";
import { checkHealth } from "@/release/health";
import { pushMissingImages } from "@/release/images";
import { findVault } from "@/release/vault";
import { checkWebSettings, deployWeb } from "@/release/web";

printSection("Vault");
const containers = await pullContainersSettings(findVault());
checkWebSettings();

printSection("Checks");
runChecks();

printSection("Images");
pushMissingImages();

printSection("Containers");
deployContainers(containers);

printSection("Web");
deployWeb();

printSection("Health");
await checkHealth(containers);
console.log("\nreleased");

/**
 * Lints the repository, then typechecks and tests every workspace in one turbo run, so web's own
 * release finds its typecheck and tests cached.
 */
function runChecks(): void {
	runRequiredCommand({ command: ["pnpm", "lint"], cwd: ROOT });
	runRequiredCommand({ command: ["pnpm", "turbo", "run", "typecheck", "test"], cwd: ROOT });
}

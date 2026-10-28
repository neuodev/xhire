/**
 * Renders the placeholder email in Arabic and sends it through Cloudflare, to check rendering,
 * the client and our domain end to end. Sends from the account web's wrangler.jsonc names
 * (lib/cloudflare.ts), with CLOUDFLARE_API_TOKEN from scripts/.env.
 *
 * Usage: pnpm scripts email -- <to> <name>
 */

import { existsSync } from "node:fs";
import { CloudflareEmail } from "@xhire/api";
import { renderEmail } from "@xhire/email";
import { z } from "zod";

import { accountId } from "@/lib/cloudflare";

/** scripts/.env, loaded when there is one. */
const ENV_FILE = new URL("../.env", import.meta.url);
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

/** The token from scripts/.env and the recipient from the arguments; exits naming what is wrong. */
const settings = z
	.strictObject({
		token: z.string().min(1),
		to: z.email(),
		name: z.string().min(1),
	})
	.safeParse({
		token: process.env.CLOUDFLARE_API_TOKEN,
		to: process.argv.at(2),
		name: process.argv.at(3),
	});
if (!settings.success) {
	console.error(z.prettifyError(settings.error));
	console.error("fill in scripts/.env (see .env.example), then: pnpm scripts email -- <to> <name>");
	process.exit(1);
}
const { token, to, name } = settings.data;

/** The email, rendered and sent. */
const email = await renderEmail({ template: "hello", locale: "ar", name });
const id = await new CloudflareEmail({ accountId: accountId(), token }).send({ to, ...email });
console.log(`sent ${id} to ${to}`);

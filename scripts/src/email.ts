/**
 * Sends one test email through Cloudflare, to check the client and our domain end to end.
 *
 * Usage: pnpm scripts email -- <to>
 */

import { existsSync } from "node:fs";
import { CloudflareEmail } from "@xhire/api";
import { z } from "zod";

const ENV_FILE = new URL("../.env", import.meta.url);
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

/** The test email's body. */
const MESSAGE = "If you can read this, Xhire can send email.";

const settings = z
	.strictObject({ accountId: z.string().min(1), token: z.string().min(1), to: z.email() })
	.safeParse({
		accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
		token: process.env.CLOUDFLARE_API_TOKEN,
		to: process.argv.at(2),
	});
if (!settings.success) {
	console.error(z.prettifyError(settings.error));
	console.error("fill in scripts/.env (see .env.example), then: pnpm scripts email -- <to>");
	process.exit(1);
}

const { accountId, token, to } = settings.data;
const id = await new CloudflareEmail({ accountId, token }).send({
	to,
	subject: "Xhire test email",
	html: `<p>${MESSAGE}</p>`,
	text: MESSAGE,
});
console.log(`sent ${id} to ${to}`);

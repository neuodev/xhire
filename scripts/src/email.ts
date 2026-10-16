/**
 * Sends one test email through Resend, to check the client and our domain end to end. Reads
 * RESEND_API_KEY from scripts/.env (see .env.example).
 *
 * Usage: pnpm scripts email -- <to>
 */

import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { createResend } from "@xhire/api";
import { z } from "zod";

const ENV_FILE = new URL("../.env", import.meta.url);
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

const settings = z
	.strictObject({ RESEND_API_KEY: z.string().min(1), to: z.email() })
	.safeParse({ RESEND_API_KEY: process.env.RESEND_API_KEY, to: process.argv.at(2) });
if (!settings.success) {
	console.error(z.prettifyError(settings.error));
	console.error("set RESEND_API_KEY in scripts/.env, then: pnpm scripts email -- <to>");
	process.exit(1);
}
const { RESEND_API_KEY: apiKey, to } = settings.data;

const id = await createResend({ apiKey }).send({
	to,
	subject: "xhire test email",
	html: "<p>If you can read this, xhire can send email.</p>",
	text: "If you can read this, xhire can send email.",
	idempotencyKey: `test-email/${randomUUID()}`,
});
console.log(`sent ${id} to ${to}`);

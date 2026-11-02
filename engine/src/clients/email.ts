import { CloudflareEmail, type Email } from "@xhire/api";
import { once } from "@xhire/common";

import { config } from "@/config";

/** Cloudflare's email service, made once, the first time an email goes out, and reused after. */
const client = once(() => new CloudflareEmail(config.cloudflare()));

/**
 * Sends the email through the one client and returns its id. Cloudflare keeps no idempotency keys, so
 * a send retried after a timeout may arrive twice.
 */
export function sendEmail(email: Email): Promise<string> {
	return client().send(email);
}

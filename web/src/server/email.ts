import "server-only";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { RenderedEmail } from "@xhire/email";

/** Our sender, on xhire.net, which Email Service sends for. It takes no replies. */
const FROM = { email: "noreply@xhire.net", name: "Xhire" };

/**
 * Sends a rendered email to `to` through Cloudflare Email Service (the EMAIL binding), replies going
 * to `replyTo` when given (a contact message's sender). Under `next dev` it is only logged to the
 * console, unless SEND_EMAILS=true (next.config.ts).
 */
export async function sendEmail(
	email: RenderedEmail & { to: string; replyTo?: string },
): Promise<void> {
	await getCloudflareContext().env.EMAIL.send({ from: FROM, ...email });
}

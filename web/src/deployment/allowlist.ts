/**
 * Who may use the preview deployment (p.xhire.net): it shares production's Clerk, so anyone can
 * sign up there, but only the accounts with one of these emails get past the proxy (proxy.ts),
 * and only they get the command palette and its development tools (auth/preview.ts). The product,
 * xhire.net, is open to everyone as before. Adding someone is adding their email here, in lower
 * case.
 */

/** The emails allowed on preview, in lower case. */
export const PREVIEW_EMAILS: ReadonlySet<string> = new Set([
	"me@ahmedghait.com",
	"me@ahmedibrahim.dev",
	"galalqassas0@gmail.com",
]);

/**
 * Whether the email is allowed on preview, whatever its case, and only exactly: a `+` alias is
 * another address, and needs its own line.
 *   "Me@AhmedGhait.com"       → true
 *   "me+candidate@ahmedghait.com" → false
 *   "galal@example.com"       → false
 */
export function isPreviewEmail(email: string): boolean {
	return PREVIEW_EMAILS.has(email.toLowerCase());
}

import { safe } from "@xhire/common";
import { unstable_rethrow } from "next/navigation";

/**
 * Whether an error is Next's own way of navigating (a redirect, notFound), which unstable_rethrow
 * throws again, rather than a failure, which it lets pass. A server action that redirects, as
 * signing out does (auth/actions.ts), rejects its caller's promise with one while Next's router
 * follows it, so the caller treats it as success, not as a failure to tell.
 */
export function isNavigation(error: unknown): boolean {
	return safe(() => unstable_rethrow(error)).errored();
}

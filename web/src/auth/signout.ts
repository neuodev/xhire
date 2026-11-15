/**
 * Where a browser goes once it has signed out: sign-in, from every way out (the sidebar's account
 * menu, Settings' "This browser", the dev palette's Sign out).
 */
import { route } from "@xhire/common";

/**
 * Opens sign-in with a full load, after this browser signed out, so nothing of the account stays
 * in the page's memory: no cached page, no open menu, no client state.
 */
export function openSignIn(): void {
	window.location.assign(route("signIn"));
}

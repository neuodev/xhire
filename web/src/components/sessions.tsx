import { loadSessions, signOutOf, signOutOthers } from "@/auth/actions";
import { auth } from "@/auth/session";
import { PagedBrowserList } from "@/components/browsers";

/**
 * The settings' Sessions section, for whoever is signed in: the browsers they are signed in on,
 * a page at a time, each signed out from here (components/browsers.tsx). Nothing for a signed-out
 * visitor.
 */
export async function Sessions() {
	const signedIn = await auth();
	if (signedIn === null) return null;
	/** The first page of the user's sessions, the most recently used first. */
	const first = await loadSessions(null);
	return (
		<PagedBrowserList
			first={first}
			loadSessions={loadSessions}
			current={signedIn.session.id}
			signOutOf={signOutOf}
			signOutOthers={signOutOthers}
		/>
	);
}

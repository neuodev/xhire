import { models } from "@xhire/db/worker";

import { loadSessions, signOutOf, signOutOthers } from "@/auth/actions";
import { disconnectApp } from "@/auth/connect";
import { auth } from "@/auth/session";
import { AppList } from "@/components/apps";
import { PagedBrowserList } from "@/components/browsers";

/**
 * The settings' ways into the account, for whoever is signed in: the browsers they are signed in on,
 * a page at a time (components/browsers.tsx), then the apps they connected (components/apps.tsx),
 * each ended from here. Nothing for a signed-out visitor.
 */
export async function Sessions() {
	const signedIn = await auth();
	if (signedIn === null) return null;
	/** The first page of the user's sessions, the most recently used first, and their apps. */
	const [first, apps] = await Promise.all([
		loadSessions(null),
		models.connections.list(signedIn.user.id),
	]);
	return (
		<>
			<PagedBrowserList
				first={first}
				loadSessions={loadSessions}
				current={signedIn.session.id}
				signOutOf={signOutOf}
				signOutOthers={signOutOthers}
			/>
			<AppList apps={apps} disconnect={disconnectApp} />
		</>
	);
}

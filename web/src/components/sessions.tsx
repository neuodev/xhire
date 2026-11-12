import { models } from "@xhire/db/worker";

import { signOutOf, signOutOthers } from "@/auth/actions";
import { auth } from "@/auth/session";
import { BrowserList } from "@/components/browsers";

/**
 * The settings' Sessions section, for whoever is signed in: the browsers they are signed in on,
 * each signed out from here (components/browsers.tsx). Nothing for a signed-out visitor.
 */
export async function Sessions() {
	const session = await auth();
	if (session === null) return null;
	const sessions = await models.sessions.list(session.userId);
	return (
		<BrowserList
			sessions={sessions}
			current={session.id}
			signOutOf={signOutOf}
			signOutOthers={signOutOthers}
		/>
	);
}

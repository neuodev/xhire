import { type PlaygroundCallId, PlaygroundCallIdSchema } from "@xhire/common";

import { requireManagement } from "@/auth/management";
import { PlaygroundCalls } from "@/components/call/calls";
import {
	deletePlaygroundCall,
	loadPlaygroundCalls,
	readPlaygroundCall,
	startPlaygroundCall,
} from "@/server/playground";

/**
 * Our team's test calls of the voice agent, the latest first, loading more as the list scrolls,
 * each opening on its details in place and deletable, and "Start call" opening the dialog a new one
 * starts from (components/call/calls.tsx). ?call=<id> opens that call's row, as a call comes back
 * here once it ends; anything else there opens none. Only management reaches it.
 *   /admin/calls?call=5d1c… → the list, 5d1c…'s row open on its steps
 */
export default async function TestCallsPage({
	searchParams,
}: {
	searchParams: Promise<{ call?: string }>;
}) {
	await requireManagement();
	const opened = readOpened((await searchParams).call);
	const first = await loadPlaygroundCalls(null);
	return (
		<PlaygroundCalls
			first={first}
			load={loadPlaygroundCalls}
			read={readPlaygroundCall}
			start={startPlaygroundCall}
			remove={deletePlaygroundCall}
			open={opened}
		/>
	);
}

/**
 * The call whose row starts open: the one ?call= names, or none for nothing there or no call's id.
 *   "5d1c…" → "5d1c…";  undefined, "nope" → null
 */
function readOpened(call: string | undefined): PlaygroundCallId | null {
	const parsed = PlaygroundCallIdSchema.safeParse(call);
	if (!parsed.success) return null;
	return parsed.data;
}

import { headers } from "next/headers";
import { notFound } from "next/navigation";

import { requireManagement } from "@/auth/management";
import { PlaygroundCall } from "@/components/playground/call";
import { PlaygroundProgress } from "@/components/playground/progress";
import {
	connectPlaygroundCall,
	readPlaygroundCall,
	startPlaygroundCall,
} from "@/server/playground";

/**
 * The voice agent's playground: a member of our team makes a test call on any setup, to check the
 * system works end to end (components/playground/call.tsx); with ?call=<id>, one of their calls'
 * steps, followed to its video (components/playground/progress.tsx). A call that is not theirs, or
 * not one, is not found.
 *   /admin/playground/call            → the form, then the call
 *   /admin/playground/call?call=5d1c… → that call's steps, then its video
 */
export default async function PlaygroundCallPage({
	searchParams,
}: {
	searchParams: Promise<{ call?: string }>;
}) {
	await requireManagement();
	const callId = (await searchParams).call;
	if (callId === undefined)
		return (
			<PlaygroundCall
				start={startPlaygroundCall}
				connect={connectPlaygroundCall}
				userAgent={(await headers()).get("user-agent")}
			/>
		);
	const call = await readPlaygroundCall(callId);
	if (call === null) notFound();
	return <PlaygroundProgress call={call} read={readPlaygroundCall} />;
}

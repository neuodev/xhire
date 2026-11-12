import { headers } from "next/headers";
import { notFound } from "next/navigation";

import { requireManagement } from "@/auth/management";
import { PlaygroundRoom } from "@/components/playground/call";
import { connectPlaygroundCall, readPlaygroundCall } from "@/server/playground";

/**
 * One test call's lobby and call, over the whole page (components/playground/call.tsx), joining on
 * the setup it was made with; once it ends, its steps take its place. A call that is not the
 * member's own, or not one, is not found.
 *   /admin/playground/call/5d1c… → its lobby, then the call
 */
export default async function PlaygroundRoomPage({ params }: { params: Promise<{ id: string }> }) {
	await requireManagement();
	const call = await readPlaygroundCall((await params).id);
	if (call === null) notFound();
	return (
		<PlaygroundRoom
			id={call.id}
			connect={connectPlaygroundCall.bind(null, call.id)}
			userAgent={(await headers()).get("user-agent")}
		/>
	);
}

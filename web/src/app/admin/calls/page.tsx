import { requireManagement } from "@/auth/management";
import { PlaygroundStart } from "@/components/playground/call";
import { startPlaygroundCall } from "@/server/playground";

/**
 * The voice agent's test call: its form, whose start wakes the assistant, then opens the call's own
 * page (components/playground/call.tsx). Only management reaches it.
 */
export default async function PlaygroundCallPage() {
	await requireManagement();
	return <PlaygroundStart start={startPlaygroundCall} />;
}

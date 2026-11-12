import { notFound } from "next/navigation";

import { requireManagement } from "@/auth/management";
import { PlaygroundProgress } from "@/components/playground/progress";
import { readPlaygroundCall } from "@/server/playground";

/**
 * One test call's steps, followed to its video (components/playground/progress.tsx), where the
 * call goes once it ends. A call that is not the member's own, or not one, is not found.
 *   /admin/playground/call/5d1c…/steps → its steps, then its video
 */
export default async function PlaygroundStepsPage({ params }: { params: Promise<{ id: string }> }) {
	await requireManagement();
	const call = await readPlaygroundCall((await params).id);
	if (call === null) notFound();
	return <PlaygroundProgress call={call} read={readPlaygroundCall} />;
}

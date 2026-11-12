import { ApplicationIdSchema, interviewProgress, route } from "@xhire/common";
import type { Interview } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { getTranslations } from "next-intl/server";

import { readInterviewReach } from "@/applications/progress";
import { requireApplication } from "@/auth/candidate";
import { Closed } from "@/components/call/closed";
import { ScreeningCall } from "@/components/call/screening";
import { connectScreening, prepareVoiceAgent } from "@/server/calls";

export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("interviews");
	return { title: t("screening") };
}

/**
 * Records the candidate's first view of the interview's page, once the page has been served, as it
 * should not wait on this: it only tells how far they got, and wakes nothing. A write that fails is
 * logged by Next, and the next visit records it again.
 */
async function markOpened(interview: Interview): Promise<void> {
	if (interview.openedAt !== null) return;
	await models.interviews.markOpened({ id: interview.id, openedAt: Date.now() });
}

/**
 * The screening interview: a live video interview with our agent about one of the candidate's
 * applications, held while its invitation is open (server/calls.ts, connectScreening checks
 * again), showing its topics from where the interview stands, once its assistant is ready
 * (components/call/screening.tsx). Otherwise, why it cannot be held, and the way back to the
 * application.
 */
export default async function ScreeningPage({ params }: { params: Promise<{ id: string }> }) {
	// Not found before anything is read, as reading the interview throws on an id no uuid.
	const parsed = ApplicationIdSchema.safeParse((await params).id);
	if (!parsed.success) notFound();
	const id = parsed.data;
	// The interview is read while the candidate is checked, not after; nothing of it is shown
	// unless the check passes, as a failed check ends the page first.
	const [, interview] = await Promise.all([
		requireApplication(id),
		models.interviews.readByKind({ applicationId: id, kind: "screening" }),
	]);
	const t = await getTranslations("interviews");
	const call = readInterviewReach(interview, Date.now(), route("cScreeningInterview", { id }));
	const back = route("cApplication", { id });
	if (call.standing !== "open") return <Closed kind="screening" call={call} back={back} />;
	// An open call is an invitation, so its interview is there.
	if (interview === null) notFound();
	after(() => markOpened(interview));
	const progress = interviewProgress(await models.interviews.readSections(interview.id));
	return (
		<ScreeningCall
			prepare={prepareVoiceAgent.bind(null, id, "screening")}
			connect={connectScreening.bind(null, id)}
			title={t("screening")}
			progress={progress}
			back={back}
			userAgent={(await headers()).get("user-agent")}
		/>
	);
}

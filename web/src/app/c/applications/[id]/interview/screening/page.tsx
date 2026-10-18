import { interviewProgress, route } from "@xhire/common";
import { models } from "@xhire/db/worker";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { requireApplication } from "@/auth/candidate";
import { callProgress } from "@/components/applications/timeline";
import { Call } from "@/components/call/call";
import { Closed } from "@/components/call/closed";
import { connectScreening } from "@/server/calls";

export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("interviews");
	return { title: t("screening") };
}

/**
 * The screening interview: a voice call with our agent about one of the candidate's
 * applications, held while its invitation is open (server/calls.ts, connectScreening checks
 * again), showing its topics from where the interview stands. Otherwise, why it cannot be held,
 * and the way back to the application.
 */
export default async function ScreeningPage({ params }: { params: Promise<{ id: string }> }) {
	const { id } = await params;
	await requireApplication(id);
	const t = await getTranslations("interviews");
	const interview = await models.interviews.ofApplication({ applicationId: id, kind: "screening" });
	const call = callProgress(interview, Date.now(), route("cScreeningInterview", { id }));
	const back = route("cApplication", { id });
	if (call.standing !== "open") return <Closed title={t("screening")} call={call} back={back} />;
	// An open call is an invitation, so its interview is there.
	if (interview === null) notFound();
	const progress = interviewProgress(await models.interviews.sections(interview.id));
	return (
		<Call
			task="screening-interview"
			connect={connectScreening.bind(null, id)}
			title={t("screening")}
			progress={progress}
			back={back}
		/>
	);
}

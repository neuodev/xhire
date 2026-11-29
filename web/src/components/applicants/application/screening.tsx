/**
 * An application's Screening tab: the interview (application/interview.tsx), and what Clef found of
 * it as a whole.
 */

import { SCREENING_QUESTIONS, type StageStates } from "@xhire/db/schemas";
import { values } from "remeda";

import type { CallRecord } from "@/applications/interview";
import {
	AnswerGroup,
	AnswersSkeleton,
	SummarySkeleton,
} from "@/components/applicants/application/answers";
import { InterviewPanel, InterviewSkeleton } from "@/components/applicants/application/interview";

/** The interview, with what Clef found between its summary and its questions. */
export function ApplicationScreening({
	state,
	record,
	video,
}: {
	state: NonNullable<StageStates["screening"]>;
	/** What was read; null before the invitation. */
	record: CallRecord | null;
	/** Where its final video is played from. */
	video: string;
}) {
	return (
		<InterviewPanel stage="screening" state={state} record={record} video={video}>
			<Findings record={record} />
		</InterviewPanel>
	);
}

/** What Clef found of the interview as a whole; nothing before that is written. */
function Findings({ record }: { record: CallRecord | null }) {
	if (record === null || record.report === null) return null;
	return <AnswerGroup questions={values(SCREENING_QUESTIONS)} answers={record.report.answers} />;
}

/** The tab while it loads: the video, its summary and findings, beside the rail. */
export function ApplicationScreeningSkeleton() {
	return (
		<InterviewSkeleton>
			<SummarySkeleton />
			<AnswersSkeleton />
		</InterviewSkeleton>
	);
}

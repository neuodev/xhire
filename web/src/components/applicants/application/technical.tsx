/**
 * An application's Technical tab: the interview (application/interview.tsx), the coding question
 * with the solutions saved for it, and a link to the submission it reviewed.
 */

import type { StageStates } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";

import type { TechnicalRecord } from "@/applications/interview";
import { type ApplicationIds, addressHref } from "@/components/applicants/application/address";
import {
	InterviewGroup,
	InterviewPanel,
	InterviewSkeleton,
} from "@/components/applicants/application/interview";
import { AddressLink } from "@/components/applicants/application/open";
import { Solutions, SolutionsSkeleton } from "@/components/applicants/application/solutions";
import { DifficultyBars } from "@/components/common/difficulty";
import { Property } from "@/components/common/document";
import { StageIcon } from "@/components/common/stage";

/** The namespace of the tab's copy. */
const COPY = "applicants.application.technical";

/** The interview, with its coding question before its questions and its submission in the rail. */
export function ApplicationTechnical({
	state,
	record,
	video,
	ids,
	head,
	submitted,
}: {
	state: NonNullable<StageStates["technical"]>;
	/** What was read; null before the invitation. */
	record: TechnicalRecord | null;
	/** Where its final video is played from. */
	video: string;
	ids: ApplicationIds;
	/** Where the lines a question asked about are read from. */
	head: string;
	/** Whether an assessment was submitted, for the rail's link to it. */
	submitted: boolean;
}) {
	return (
		<InterviewPanel
			stage="technical"
			state={state}
			record={record}
			video={video}
			head={head}
			properties={<Submission ids={ids} submitted={submitted} />}
		>
			<CodingQuestion record={record} />
		</InterviewPanel>
	);
}

/**
 * The question and the solutions saved for it, as one card as wide as the video above; nothing for
 * an interview with no question.
 */
function CodingQuestion({ record }: { record: TechnicalRecord | null }) {
	const t = useTranslations(COPY);
	if (record === null || record.question === null) return null;
	return (
		<InterviewGroup title={t("coding")}>
			<Solutions
				heading={<QuestionName question={record.question} />}
				solutions={record.solutions}
			/>
		</InterviewGroup>
	);
}

/** The question's name and how hard it is. */
function QuestionName({ question }: { question: NonNullable<TechnicalRecord["question"]> }) {
	const difficulties = useTranslations("question.difficulties");
	return (
		<div className="flex min-w-0 items-center gap-2">
			<h3 className="min-w-0 truncate text-ui-label text-ink">{question.title}</h3>
			<DifficultyBars difficulty={question.difficulty} label={difficulties(question.difficulty)} />
		</div>
	);
}

/** A link to the code the interview reviewed, as a property; nothing before it was submitted. */
function Submission({ ids, submitted }: { ids: ApplicationIds; submitted: boolean }) {
	const t = useTranslations("applicants.application");
	if (!submitted) return null;
	return (
		<Property label={t("technical.submission")}>
			<AddressLink
				href={addressHref(ids, "assessment", "code")}
				data-track="application-submission"
				className="flex h-7 w-fit max-w-full items-center gap-2 rounded-pill px-2 text-body-md text-ink transition-colors hover:bg-ghost-hover"
			>
				<StageIcon stage="assessment" />
				{t("views.code")}
			</AddressLink>
		</Property>
	);
}

/** The tab while it loads: the video, the coding question and the questions, beside the rail. */
export function ApplicationTechnicalSkeleton() {
	const t = useTranslations(COPY);
	return (
		<InterviewSkeleton rail={[t("submission")]}>
			<InterviewGroup title={t("coding")}>
				<SolutionsSkeleton />
			</InterviewGroup>
		</InterviewSkeleton>
	);
}

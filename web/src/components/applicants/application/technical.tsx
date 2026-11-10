/**
 * An application's Technical tab: the interview (application/interview.tsx), the coding question
 * with the solutions saved for it, and a link to the submission it reviewed.
 */

import type { StageStates } from "@xhire/db/schemas";
import { CodeXml } from "lucide-react";
import { useTranslations } from "next-intl";

import type { TechnicalRecord } from "@/applications/interview";
import { type ApplicationIds, addressHref } from "@/components/applicants/application/address";
import { RowGroup } from "@/components/applicants/application/flags";
import { InterviewPanel, InterviewSkeleton } from "@/components/applicants/application/interview";
import { AddressLink } from "@/components/applicants/application/open";
import { Solutions } from "@/components/applicants/application/solutions";
import { DifficultyBars } from "@/components/common/difficulty";
import { Property } from "@/components/common/document";
import { Skeleton } from "@/components/common/skeleton";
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
 * The question and the solutions saved for it, in line with the names of the rows below it, 16 + 14
 * + 12 = 42px in; nothing for an interview with no question. Questions are written in English, so
 * its title starts at its own language's edge.
 */
function CodingQuestion({ record }: { record: TechnicalRecord | null }) {
	const t = useTranslations(COPY);
	const difficulties = useTranslations("question.difficulties");
	if (record === null || record.question === null) return null;
	return (
		<RowGroup icon={<CodeXml aria-hidden className="size-3.5 text-mute" />} title={t("coding")}>
			<li className="flex flex-col gap-3 ps-10.5 pe-4 py-2">
				<div className="flex items-center gap-2">
					<h3 dir="auto" className="min-w-0 text-body-md text-ink">
						{record.question.title}
					</h3>
					<DifficultyBars
						difficulty={record.question.difficulty}
						label={difficulties(record.question.difficulty)}
					/>
				</div>
				<Solutions solutions={record.solutions} />
			</li>
		</RowGroup>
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

/** The tab while it loads: the video and the coding question, beside the rail. */
export function ApplicationTechnicalSkeleton() {
	return (
		<InterviewSkeleton>
			<Skeleton className="h-48 w-full rounded-md" />
		</InterviewSkeleton>
	);
}

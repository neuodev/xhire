"use client";

import { route } from "@xhire/common";
import { useFormatter, useTranslations } from "next-intl";

import { readNextStep, readStageStatus } from "@/applications/progress";
import empty from "@/components/applications/drawings/empty.svg";
import {
	ApplicationLink,
	type GroupStage,
	type Placed,
	StandingIcon,
	StandingText,
	StepButton,
} from "@/components/applications/standing";
import { ButtonLink } from "@/components/common/button";
import { Empty } from "@/components/common/empty";
import { GroupHeader, ListRows, rowVariants } from "@/components/common/list";
import { Picture } from "@/components/common/picture";
import { StageIcon } from "@/components/common/stage";
import { RowBasics, RowTitle } from "@/components/jobs/row";

/** The stages the list groups by, the latest first, as what is furthest along matters most. */
const SECTIONS: readonly GroupStage[] = ["technical", "assessment", "screening", "analysis"];

/**
 * The candidate's applications as a Linear list grouped by status: a section per stage, the latest
 * stage first (SECTIONS), each headed by its name and how many it holds. Every stage has its
 * section, one holding none included, as its header alone, so the candidate sees the whole way
 * ahead; while filtering (`filtered`), only the stages holding a match do. Within a section, the
 * latest application first. Each row says where it stands in its stage and puts the candidate's
 * next step at hand (ApplicationRow).
 *
 *   Technical interview  0
 *   Assessment  0
 *   Screening interview  2
 *   ○ Senior Full Stack Engineer   Senior · Full-time · Hybrid   Open until 13 Nov  [Start the interview]
 *   ● Staff Software Engineer      Lead · Full-time · Remote                Finished 2 Nov
 */
export function ApplicationList({ placed, filtered }: { placed: Placed[]; filtered: boolean }) {
	return (
		<div className="flex flex-col">
			{SECTIONS.map((stage) => (
				<Section
					key={stage}
					stage={stage}
					placed={placed.filter((each) => each.stage === stage)}
					filtered={filtered}
				/>
			))}
		</div>
	);
}

/**
 * A stage's section: its header, then its applications' rows; nothing for one holding none while
 * filtering.
 */
function Section({
	stage,
	placed,
	filtered,
}: {
	stage: GroupStage;
	placed: Placed[];
	filtered: boolean;
}) {
	const t = useTranslations("application.stages");
	const format = useFormatter();
	if (filtered && placed.length === 0) return null;
	return (
		<section>
			<GroupHeader
				icon={<StageIcon stage={stage} />}
				title={t(`${stage}.title`)}
				count={format.number(placed.length, { numberingSystem: "latn" })}
			/>
			<Rows placed={placed} />
		</section>
	);
}

/** A section's rows; nothing for a stage holding none, whose header stands alone. */
function Rows({ placed }: { placed: Placed[] }) {
	if (placed.length === 0) return null;
	return (
		<ListRows>
			{placed.map((each) => (
				<ApplicationRow key={each.application.id} placed={each} />
			))}
		</ListRows>
	);
}

/**
 * One application's row: where it stands in its stage as an icon, its job's title and basics in
 * grey (jobs/row.tsx), where it stands in words at the end, with its day, and the candidate's next
 * step after it, only when one waits on them. The whole row opens the application (ApplicationLink).
 *
 *   ○ Senior Full Stack Engineer   Senior · Full-time · Hybrid      Open until 13 Nov  [Start the interview]
 *   ● Staff Software Engineer      Lead · Full-time · Remote                 Finished 2 Nov
 */
function ApplicationRow({ placed }: { placed: Placed }) {
	const application = placed.application;
	const status = readStageStatus(placed.journey);
	return (
		<li className={rowVariants({ className: "relative" })}>
			<ApplicationLink application={application} />
			<StandingIcon status={status} />
			<RowTitle role={application.job.role} />
			<RowBasics job={application.job} />
			<StandingText status={status} />
			<StepButton step={readNextStep(placed.journey)} view="list" />
		</li>
	);
}

/**
 * The page while the candidate has applied to nothing, as Linear introduces an empty page: their
 * applications, that there are none yet, and the way to the jobs open to them.
 */
export function NoApplications() {
	const t = useTranslations("applications");
	return (
		<Empty
			picture={<EmptyApplications />}
			title={t("title")}
			intro={t("empty")}
			action={
				<ButtonLink href={route("cJobs")} track="browse-jobs">
					{t("browse")}
				</ButtonLink>
			}
		/>
	);
}

/**
 * A job card, its title, two chips and its status ring, with a dashed card behind it for the
 * next (drawings/empty.svg). The view is cropped to the strokes (from 0.25), so the front card
 * lines up with the text under it, mirrored in right-to-left pages, where the text starts on the
 * right.
 */
function EmptyApplications() {
	return <Picture src={empty} className="rtl:-scale-x-100" />;
}

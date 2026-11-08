/**
 * The pictures of a job's applicants' empty states, in the isometric line art of Linear's empty
 * states (DESIGN.md §13), one .svg file each in drawings/: something lying on the floor, and over
 * it the thing that names the state, lying flat on the same axes as it, joined by a dashed line to
 * a small ring on the floor. Each is its outline and the one line naming it, its thickness shown
 * by a shade under it.
 *
 *   no one applied           applicant cards, the job's link (a chain), or a padlock once closed
 *   no one matches           applicant cards, a filter's three bars, as the filter button's
 *   Candidate analysis       a CV, a magnifier
 *   Screening interview      applicant cards, a scanner's frame
 *   Assessment               the code handed in, a clipboard of criteria ticked off
 *   Technical interview      a call beside code, a code tag (</>)
 *
 * The files are drawn light, at their size on the page: 1.25 px a unit on an empty page, within
 * Linear's 80–100px for its art, and 98 / 72 in an empty stage, the tallest at Linear's 98px for a
 * pane's art. Picture inverts them on a dark page.
 */

import type { Stage } from "@xhire/common";
import type { StaticImageData } from "next/image";
import { useTranslations } from "next-intl";

import analysis from "@/components/applicants/drawings/analysis.svg";
import assessment from "@/components/applicants/drawings/assessment.svg";
import closed from "@/components/applicants/drawings/closed.svg";
import open from "@/components/applicants/drawings/open.svg";
import screening from "@/components/applicants/drawings/screening.svg";
import technical from "@/components/applicants/drawings/technical.svg";
import unmatched from "@/components/applicants/drawings/unmatched.svg";
import { Picture } from "@/components/common/picture";

/** Each stage's picture while no one has reached it. */
const STAGES: Record<Stage, StaticImageData> = { analysis, screening, assessment, technical };

/** The picture while no one has applied: the job's link, or a padlock once it closed. */
export function EmptyApplicants({ closed: isClosed }: { closed: boolean }) {
	return <Picture src={isClosed ? closed : open} />;
}

/** The picture while no one matches the filters or the name searched. */
export function NoMatches() {
	return <Picture src={unmatched} />;
}

/**
 * A stage no one is at, as Linear's empty pane: its picture over a caption in grey, right under
 * the stage's header, in the list as on the board; a block centred in its width, aligned to its
 * start as an empty page's is (common/empty.tsx).
 */
export function EmptyStage({ stage }: { stage: Stage }) {
	const t = useTranslations("applicants");
	return (
		<div className="mx-auto flex w-fit max-w-full flex-col items-start gap-3 px-6 py-10">
			<StagePicture stage={stage} />
			<p className="text-ui-label text-mute">{t("emptyStage")}</p>
		</div>
	);
}

/** A stage's picture. */
export function StagePicture({ stage }: { stage: Stage }) {
	return <Picture src={STAGES[stage]} />;
}

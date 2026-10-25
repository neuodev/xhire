import { route } from "@xhire/common";
import {
	CURATED_STATUSES,
	type CuratedFilters,
	type CuratedList,
	type CuratedStatus,
	type CuratedSummary,
} from "@xhire/db/schemas";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { useAmount } from "@/components/applications/salary";
import { listHref } from "@/components/assessments/curated/address";
import { AssessmentNarrowing } from "@/components/assessments/curated/filters";
import { labelOf, useLabels } from "@/components/assessments/labels";
import { type Difficulty, DifficultyBars } from "@/components/common/difficulty";
import {
	ChipLink,
	ListBar,
	ListHeader,
	ListNone,
	ListRows,
	RowDate,
	RowStatus,
	RowText,
	rowVariants,
} from "@/components/common/list";
import { Tooltip } from "@/components/common/tooltip";

/**
 * Our assessments in /admin/assessments, as a Linear list across the page: chips filtering them by
 * status, how many each holds on hover, and the category and level at the bar's end; a group row
 * saying how many match and in what order; then one dense row per assessment, opening its editor.
 *
 *   (All) (Drafts) (Published)                        Any category ⌄  Any level ⌄
 *   281 assessments   The last changed first.
 *   ◌  Webhook delivery service   Deliver webhooks with…   Backend   ▂▄░        Oct 24
 *   ✓  Payments ledger API        Record transfers in…     Backend   ▂▄▆  4/5   Oct 21
 */
export function AssessmentList({ list, filters }: { list: CuratedList; filters: CuratedFilters }) {
	const t = useTranslations("admin.assessments");
	const amount = useAmount();
	const { assessments, counts } = list;
	return (
		<section className="flex flex-col">
			<ListBar>
				<StatusChip status={null} count={counts.draft + counts.published} filters={filters} />
				{CURATED_STATUSES.map((status) => (
					<StatusChip key={status} status={status} count={counts[status]} filters={filters} />
				))}
				<AssessmentNarrowing filters={filters} />
			</ListBar>
			<ListHeader
				count={t("count", { count: assessments.length, shown: amount(assessments.length) })}
				detail={t("order")}
			/>
			<Rows assessments={assessments} />
		</section>
	);
}

/**
 * A status's chip, null for all of them, keeping the other filters; how many it holds on hover:
 *   draft, 2 → "Drafts", "2 assessments" on hover
 */
function StatusChip({
	status,
	count,
	filters,
}: {
	status: CuratedStatus | null;
	count: number;
	filters: CuratedFilters;
}) {
	const t = useTranslations("admin");
	const amount = useAmount();
	return (
		<ChipLink
			href={listHref({ ...filters, status })}
			label={t(`curated.filters.${status === null ? "all" : status}`)}
			hint={t("assessments.count", { count, shown: amount(count) })}
			active={filters.status === status}
			track="filter-assessments"
		/>
	);
}

/** The rows, or a line saying the filters hold none. */
function Rows({ assessments }: { assessments: CuratedSummary[] }) {
	const t = useTranslations("admin.assessments");
	if (assessments.length === 0) return <ListNone text={t("none")} />;
	return (
		<ListRows>
			{assessments.map((assessment) => (
				<AssessmentRow key={assessment.id} assessment={assessment} />
			))}
		</ListRows>
	);
}

/** A column at a row's end, muted, lined up across rows; hidden on a narrow screen. */
const COLUMN = "hidden shrink-0 truncate text-body-sm text-mute md:block";

/**
 * An assessment as one dense line opening its editor: its status, title and focus, category,
 * level as bars, quality, and the day it last changed. A draft's unset values leave their
 * columns empty.
 */
function AssessmentRow({ assessment }: { assessment: CuratedSummary }) {
	const t = useTranslations("admin.curated");
	const labels = useLabels();
	return (
		<li>
			<Link
				href={route("adminAssessment", { id: assessment.id })}
				data-track="open-assessment"
				className={rowVariants()}
			>
				<RowStatus status={assessment.status} label={t(`status.${assessment.status}`)} />
				<RowText name={<Title title={assessment.title} />}>{assessment.focus}</RowText>
				<span className={`${COLUMN} w-32`}>{labelOf(assessment.category, labels.category)}</span>
				<Level difficulty={assessment.difficulty} name={labels.level} />
				<Quality value={assessment.quality} />
				<RowDate at={assessment.updatedAt} />
			</Link>
		</li>
	);
}

/** The level's column, as wide as its bars; hidden on a narrow screen. */
const LEVEL_COLUMN = "hidden w-4 shrink-0 md:flex";

/**
 * The level it suits, as difficulty bars `name` names in their tooltip: hard → ▂▄▆, "Senior" on
 * hover. An empty column while unset.
 */
function Level({
	difficulty,
	name,
}: {
	difficulty: Difficulty | null;
	name(difficulty: Difficulty): string;
}) {
	if (difficulty === null) return <span className={LEVEL_COLUMN} />;
	return (
		<span className={LEVEL_COLUMN}>
			<DifficultyBars difficulty={difficulty} label={name(difficulty)} />
		</span>
	);
}

/** The title, in the language it is written in; "Untitled" in grey while a draft has none. */
function Title({ title }: { title: string }) {
	const t = useTranslations("admin.curated");
	if (title.trim() === "")
		return (
			<span className="max-w-[45%] shrink-0 truncate text-body-md text-mute">{t("untitled")}</span>
		);
	return (
		<span dir="auto" className="max-w-[45%] shrink-0 truncate text-body-md text-ink">
			{title}
		</span>
	);
}

/** How well it holds up as a take-home, "4/5", named by its tooltip; an empty column while unset. */
function Quality({ value }: { value: number | null }) {
	const t = useTranslations("admin.assessments");

	/** Its column, narrow and lined up at its end, as digits read in a column. */
	const column = `${COLUMN} w-8 text-end tabular-nums`;
	if (value === null) return <span className={column} />;
	return (
		<Tooltip content={t("quality")}>
			<span dir="ltr" className={column}>
				{t("outOf", { value: String(value) })}
			</span>
		</Tooltip>
	);
}

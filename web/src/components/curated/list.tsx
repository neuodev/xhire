import { CURATED_STATUSES, type CuratedStatus } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";

import { type Difficulty, DifficultyBars } from "@/components/common/difficulty";
import { ChipLink } from "@/components/common/list";

/**
 * The parts our admins' lists of ours share (assessments, questions): the chips filtering them by
 * status, a row's title while a draft has none, and a difficulty's column.
 */

/** The chips filtering one of our lists by status' props. */
type StatusChipsProps = {
	/** The status shown; null for all of them. */
	active: CuratedStatus | null;
	/** How many each status holds under the list's other filters. */
	counts: Record<CuratedStatus, number>;
	/** The list showing a status, keeping its other filters; null for all of them. */
	href(status: CuratedStatus | null): string;
	/** How a count reads on hover: 2 → "2 assessments". */
	hint(count: number): string;
	/** Their analytics id, as `data-track`. */
	track: string;
};

/**
 * The chips filtering one of our lists by status, All first, how many each holds on hover:
 *   { draft: 2, published: 5 } → "All", "7 assessments" on hover;  "Drafts", "2 assessments"; …
 */
export function StatusChips({ active, counts, href, hint, track }: StatusChipsProps) {
	const t = useTranslations("admin.curated.filters");
	return (
		<>
			<ChipLink
				href={href(null)}
				label={t("all")}
				hint={hint(counts.draft + counts.published)}
				active={active === null}
				track={track}
			/>
			{CURATED_STATUSES.map((status) => (
				<ChipLink
					key={status}
					href={href(status)}
					label={t(status)}
					hint={hint(counts[status])}
					active={active === status}
					track={track}
				/>
			))}
		</>
	);
}

/** The difficulty's column, as wide as its bars; hidden on a narrow screen. */
const DIFFICULTY_COLUMN = "hidden w-4 shrink-0 md:flex";

/**
 * How hard one of ours is (an assessment's level, a question's difficulty), as bars `name` names
 * in their tooltip: hard → ▂▄▆, "Senior" on hover. An empty column while unset.
 */
export function DifficultyColumn({
	difficulty,
	name,
}: {
	difficulty: Difficulty | null;
	name(difficulty: Difficulty): string;
}) {
	if (difficulty === null) return <span className={DIFFICULTY_COLUMN} />;
	return (
		<span className={DIFFICULTY_COLUMN}>
			<DifficultyBars difficulty={difficulty} label={name(difficulty)} />
		</span>
	);
}

/**
 * One of ours' title in its row, in the language it is written in; "Untitled" in grey while a
 * draft has none.
 */
export function CuratedTitle({ title }: { title: string }) {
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

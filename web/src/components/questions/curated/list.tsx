import { route } from "@xhire/common";
import type {
	CuratedQuestionFilters,
	CuratedQuestionPage,
	CuratedQuestionSummary,
} from "@xhire/db/schemas";
import Link from "next/link";
import { useTranslations } from "next-intl";

import {
	ListBar,
	ListNone,
	ListPaging,
	ListRows,
	RowStatus,
	RowText,
	rowVariants,
} from "@/components/common/list";
import { CuratedTitle, DifficultyColumn, StatusChips } from "@/components/curated/list";
import { listHref } from "@/components/questions/curated/address";
import { QuestionNarrowing } from "@/components/questions/curated/filters";

/**
 * Our questions in /admin/questions, as a Linear list across the page: chips filtering them by
 * status, each with how many it holds, and the difficulty and topic at the bar's end; one dense
 * row per question, opening its editor; then the way to the other pages.
 *
 *   (All 3,786) (Drafts 1) (Published 3,785)         Any difficulty ⌄  Any topic ⌄
 *   ✓  1     Two Sum                Array, Hash Table              ▂░░
 *   ✓  4     Median of Two Sorted…   Array, Binary Search           ▂▄▆
 *   ◌        Untitled
 *                              ‹  Page 1 of 76  ›
 */
export function QuestionList({
	list,
	filters,
	topics,
}: {
	list: CuratedQuestionPage;
	filters: CuratedQuestionFilters;
	topics: string[];
}) {
	return (
		<section className="flex flex-col">
			<ListBar>
				<StatusChips
					active={filters.status}
					counts={list.counts}
					href={(status) => listHref({ ...filters, status, page: 1 })}
					track="filter-questions"
				/>
				<QuestionNarrowing filters={filters} topics={topics} />
			</ListBar>
			<Rows questions={list.questions} />
			<ListPaging
				page={list.page}
				pages={list.pages}
				href={(page) => listHref({ ...filters, page })}
				track="questions-page"
			/>
		</section>
	);
}

/** The rows, or a line saying the filters hold none. */
function Rows({ questions }: { questions: CuratedQuestionSummary[] }) {
	const t = useTranslations("admin.questions");
	if (questions.length === 0) return <ListNone text={t("none")} />;
	return (
		<ListRows>
			{questions.map((question) => (
				<QuestionRow key={question.id} question={question} />
			))}
		</ListRows>
	);
}

/**
 * A question as one dense line opening its editor: its status, LeetCode number (none for a custom
 * one), title and topics, and difficulty as bars. A draft's unset values leave their columns empty.
 */
function QuestionRow({ question }: { question: CuratedQuestionSummary }) {
	const t = useTranslations("admin.curated");
	const tq = useTranslations("question");
	return (
		<li>
			<Link
				href={route("adminQuestion", { id: question.id })}
				data-track="open-question"
				className={rowVariants()}
			>
				<RowStatus status={question.status} label={t(`status.${question.status}`)} />
				<span className="w-10 shrink-0 text-body-sm text-faint tabular-nums">
					{question.number}
				</span>
				<RowText name={<CuratedTitle title={question.title} />}>{question.tags.join(", ")}</RowText>
				<DifficultyColumn
					difficulty={question.difficulty}
					name={(difficulty) => tq(`difficulties.${difficulty}`)}
				/>
			</Link>
		</li>
	);
}

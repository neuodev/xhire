"use client";

import { type QuestionId, safe } from "@xhire/common";
import {
	QUESTION_DIFFICULTIES,
	type QuestionFilters,
	type QuestionSummary,
} from "@xhire/db/schemas";
import { CodeXml } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";

import { DifficultyIcon } from "@/components/common/difficulty";
import { MetaItem } from "@/components/common/meta";
import { Select } from "@/components/common/select";
import { Tooltip } from "@/components/common/tooltip";
import { LibraryDialog, LibraryItem } from "@/components/jobs/library";
import { useDebounced } from "@/hooks/debounce";
import { useLatest } from "@/hooks/latest";
import { useLoaded } from "@/hooks/loaded";
import { SEARCH_DELAY_MS } from "@/hooks/search";
import { useVisible } from "@/hooks/visible";
import { usePageTranslations } from "@/i18n/english";
import { getQuestion, getTopics, listQuestions } from "@/server/questions";

/** What narrows the list: the words searched, and the difficulty and topic picked, null for any. */
type Filters = Omit<QuestionFilters, "page">;

/** The list unfiltered. */
const NO_FILTERS: Filters = { query: "", difficulty: null, topic: null };

/** The matches listed so far, a page at a time, and where loading them stands. */
type Pages = {
	status: "loading" | "ready" | "failed";
	questions: QuestionSummary[];
	total: number;
	page: number;
	pages: number;
};

/** Nothing listed yet. */
const NO_PAGES: Pages = { status: "loading", questions: [], total: 0, page: 0, pages: 1 };

/**
 * The matches, searched on the server once typing pauses, a page at a time: `more` adds the next.
 * Loaded only while the library is open; a load answering after a later one is dropped.
 */
function usePages({ query, difficulty, topic }: Filters, open: boolean) {
	const settled = useDebounced(query, SEARCH_DELAY_MS);
	const [pages, setPages] = useState(NO_PAGES);
	/** The latest load sent, so one answering after it is dropped. */
	const sent = useRef(0);

	/** Loads a page of the matches after those listed; page 1 starts the list over. */
	const load = useCallback(
		async (page: number) => {
			sent.current += 1;
			const mine = sent.current;
			setPages((current) => ({ ...(page === 1 ? NO_PAGES : current), status: "loading" }));
			const filters = { query: settled, difficulty, topic, page };
			const result = await safe(listQuestions(filters));
			if (mine !== sent.current) return;
			if (result.errored()) return setPages((current) => ({ ...current, status: "failed" }));
			const found = result.unwrap();
			setPages((current) => ({
				...found,
				status: "ready",
				questions: page === 1 ? found.questions : [...current.questions, ...found.questions],
			}));
		},
		[settled, difficulty, topic],
	);

	useEffect(() => {
		if (open) void load(1);
	}, [open, load]);

	/** Lists the next page, unless one is loading or the last is listed. */
	function more() {
		if (pages.status === "ready" && pages.page < pages.pages) void load(pages.page + 1);
	}

	return { pages, more, retry: () => void load(pages.page + 1) };
}

/**
 * The library of questions (jobs/library.tsx), searched by title and number and narrowed by
 * difficulty and topic, the company's own first, beside a preview of the one picked, its
 * statement. `onUse` makes the picked one the job's.
 */
export function QuestionLibrary({
	open,
	onClose,
	onUse,
}: {
	open: boolean;
	onClose(): void;
	onUse(id: QuestionId): Promise<void>;
}) {
	const [filters, setFilters] = useState(NO_FILTERS);
	const [picked, setPicked] = useState<QuestionId | null>(null);
	const { pages, more, retry } = usePages(filters, open);
	const { questions } = pages;
	const shown = questions.find(({ id }) => id === picked) ?? questions.at(0);

	return (
		<LibraryDialog
			kind="question"
			open={open}
			onClose={onClose}
			query={filters.query}
			onQuery={(query) => setFilters({ ...filters, query })}
			filters={<LibraryNarrowBy filters={filters} onChange={setFilters} />}
			status={questions.length === 0 ? pages.status : "ready"}
			onRetry={retry}
			onClear={() => setFilters(NO_FILTERS)}
			shown={shown}
			preview={statementOf}
			onUse={onUse}
		>
			{questions.map((question) => (
				<Item
					key={question.id}
					question={question}
					picked={question.id === shown?.id}
					onPick={setPicked}
				/>
			))}
			<More key={pages.page} onReach={more} />
		</LibraryDialog>
	);
}

/** A question's statement, for its preview. */
async function statementOf(id: QuestionId): Promise<string> {
	return (await getQuestion(id)).statement;
}

/** The difficulty and topic to narrow the library to, its topics loaded once it shows them. */
function LibraryNarrowBy({
	filters,
	onChange,
}: {
	filters: Filters;
	onChange(filters: Filters): void;
}) {
	const topics = useLoaded("topics", getTopics);
	const loaded = topics.status === "ready" ? topics.value : [];
	return <NarrowBy filters={filters} topics={loaded} onChange={onChange} />;
}

/** What NarrowBy narrows a list of questions to: a difficulty and a topic, null for any. */
type Narrowing = Pick<QuestionFilters, "difficulty" | "topic">;

/**
 * The selects narrowing a list of questions to a difficulty and one of `topics`, keeping the list's
 * other filters, as Linear's filters: bare values, as the job's properties are (the select's
 * property look), "All …" first in each menu to go back to any. The library's, in its one row
 * with its search, and our admins' list's in its bar of chips.
 */
export function NarrowBy<Narrowed extends Narrowing>({
	filters,
	topics,
	onChange,
}: {
	filters: Narrowed;
	topics: string[];
	onChange(filters: Narrowed): void;
}) {
	const t = useTranslations("question");
	/** The page's copy, for the difficulties and "Any …", in the page's language in the English library. */
	const page = usePageTranslations();
	const difficulties = QUESTION_DIFFICULTIES.map((value) => ({
		value,
		label: page(`question.difficulties.${value}`),
	}));
	const topicOptions = topics.map((topic) => ({ value: topic, label: topic }));
	return (
		<>
			<Select
				value={filters.difficulty}
				options={difficulties}
				placeholder={{ label: page("question.library.anyDifficulty") }}
				any={page("question.library.anyDifficulty")}
				look="property"
				onChange={(difficulty) => onChange({ ...filters, difficulty: difficultyOf(difficulty) })}
				aria-label={t("difficulty")}
			/>
			<Select
				value={filters.topic}
				options={topicOptions}
				placeholder={{ label: page("question.library.anyTopic") }}
				any={page("question.library.anyTopic")}
				look="property"
				searchable
				onChange={(topic) => onChange({ ...filters, topic })}
				aria-label={t("topics")}
			/>
		</>
	);
}

/** The difficulty a select picked; null for any. */
function difficultyOf(value: string | null): Narrowing["difficulty"] {
	return QUESTION_DIFFICULTIES.find((difficulty) => difficulty === value) ?? null;
}

/** An entry: its title, whose it is, then its difficulty and topics. */
function Item({
	question,
	picked,
	onPick,
}: {
	question: QuestionSummary;
	picked: boolean;
	onPick(id: QuestionId): void;
}) {
	return (
		<LibraryItem
			title={question.title}
			own={question.orgId !== null}
			meta={<Meta question={question} />}
			picked={picked}
			track="pick-question"
			onPick={() => onPick(question.id)}
		/>
	);
}

/**
 * A question's difficulty, as its bars and its name in the page's language, then its topics.
 *   ▂▄░ Medium   </> Array, Hash Table
 */
function Meta({ question }: { question: QuestionSummary }) {
	const page = usePageTranslations();
	return (
		<span className="flex min-w-0 items-center gap-3 text-meta text-tertiary">
			<MetaItem icon={<DifficultyIcon difficulty={question.difficulty} className="size-3.5" />}>
				{page(`question.difficulties.${question.difficulty}`)}
			</MetaItem>
			<Topics tags={question.tags} />
		</span>
	);
}

/**
 * A question's topics by a code mark, in one line cut to the row, the whole list in a tooltip;
 * nothing for none. Unlike a MetaItem, it shrinks, so the topics give way first on a narrow row.
 *   ["Array", "Hash Table"] → </> Array, Hash Table
 */
function Topics({ tags }: { tags: string[] }) {
	if (tags.length === 0) return null;
	const topics = tags.join(", ");
	return (
		<span className="flex min-w-0 items-center gap-1">
			<CodeXml className="size-3.5 shrink-0" aria-hidden />
			<Tooltip content={topics}>
				<bdi className="truncate">{topics}</bdi>
			</Tooltip>
		</span>
	);
}

/**
 * The end of the list: reaching it loads the next page. Keyed by the page, so it watches again once
 * that page is listed, even when it never left the screen.
 */
function More({ onReach }: { onReach(): void }) {
	const end = useRef<HTMLDivElement>(null);
	const reached = useVisible(end);
	const reach = useLatest(onReach);
	useEffect(() => {
		if (reached) reach.current();
	}, [reached]);
	return <div ref={end} aria-hidden className="h-px" />;
}

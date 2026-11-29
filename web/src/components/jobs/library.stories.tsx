import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
	type AssessmentId,
	asAssessmentId,
	asQuestionId,
	type Duration,
	type QuestionId,
	sleep,
} from "@xhire/common";
import type { QuestionFilters } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/common/button";
import { DifficultyIcon } from "@/components/common/difficulty";
import { MetaItem } from "@/components/common/meta";
import { LibraryDialog, LibraryItem } from "@/components/jobs/library";
import type { Kind } from "@/components/jobs/linked";
import { NarrowBy } from "@/components/questions/library";
import type { Loading } from "@/hooks/loaded";
import { usePageTranslations } from "@/i18n/english";

/**
 * The library a draft job chooses its technical question or assessment from, open over the page,
 * in English in every language: its entries beside a preview of the one picked, the company's own
 * tagged; searched and narrowed by difficulty as typed, here in the browser; the list loading, its
 * load failing (Try again loads it), nothing matching the words or the filters (Clear filters
 * clears them); a preview loading, failing, or with no text; using an entry that fails; and long
 * titles and text. Storybook has no server, so each story hands the dialog its answers, after a
 * second's wait as the server's would take. Closing it leaves the button opening it again.
 * Languages and themes come from the toolbar.
 */
const meta = {
	title: "Jobs/Library",
	parameters: { nextjs: { appDirectory: true } },
} satisfies Meta;

export default meta;

/** A story of the library. */
type Story = StoryObj<typeof meta>;

/** How long the server takes to answer. */
const WAIT: Duration = "1s";

/** An entry's id: a technical question's or an assessment's. */
type EntryId = QuestionId | AssessmentId;

/** An entry of a story's library: its title, whose it is, its difficulty, topics and text. */
type Entry = {
	id: EntryId;
	title: string;
	own: boolean;
	difficulty: "easy" | "medium" | "hard";
	tags: string[];
	statement: string | null;
};

/** What a library's filters narrow it to: the words searched, a difficulty and a topic. */
type Filters = Omit<QuestionFilters, "page">;

/** The list unfiltered. */
const NO_FILTERS: Filters = { query: "", difficulty: null, topic: null };

/** The technical questions, the company's own first. */
const QUESTIONS: Entry[] = [
	{
		id: asQuestionId("1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d"),
		title: "Rate limiter",
		own: true,
		difficulty: "medium",
		tags: ["Design", "Hash Table"],
		statement:
			"Write a function that allows at most `n` requests per client in any window of one second, and rejects the rest.\n\n## Example\n\n```\nlimit(2): a, a, a → true, true, false\n```",
	},
	{
		id: asQuestionId("2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e"),
		title: "Two Sum",
		own: false,
		difficulty: "easy",
		tags: ["Array", "Hash Table"],
		statement:
			"Given an array of integers `nums` and an integer `target`, return the indices of the two numbers that add up to `target`.",
	},
	{
		id: asQuestionId("3c4d5e6f-7a8b-4c9d-8e0f-2a3b4c5d6e7f"),
		title: "LRU Cache",
		own: false,
		difficulty: "medium",
		tags: ["Design", "Linked List", "Hash Table"],
		statement:
			"Design a cache that keeps at most `capacity` keys, evicting the least recently used one when it is full.",
	},
	{
		id: asQuestionId("4d5e6f7a-8b9c-4d0e-9f1a-3b4c5d6e7f8a"),
		title: "Median of Two Sorted Arrays",
		own: false,
		difficulty: "hard",
		tags: ["Array", "Binary Search", "Divide and Conquer"],
		statement:
			"Given two sorted arrays of sizes `m` and `n`, return the median of the two, in O(log (m + n)) time.",
	},
];

/** The assessments, the company's own first. */
const ASSESSMENTS: Entry[] = [
	{
		id: asAssessmentId("5e6f7a8b-9c0d-4e1f-8a2b-4c5d6e7f8a9b"),
		title: "Payments ledger API",
		own: true,
		difficulty: "hard",
		tags: [],
		statement:
			"Build an API that records payments between accounts and reports each account's balance, never losing a cent.",
	},
	{
		id: asAssessmentId("6f7a8b9c-0d1e-4f2a-9b3c-5d6e7f8a9b0c"),
		title: "URL shortener",
		own: false,
		difficulty: "medium",
		tags: [],
		statement: "Build a service that shortens a URL and redirects its short code to it.",
	},
];

/** Entries whose titles and text are longer than their places. */
const LONG: Entry[] = [
	{
		id: asQuestionId("7a8b9c0d-1e2f-4a3b-8c4d-6e7f8a9b0c1d"),
		title:
			"Minimum number of refuelling stops to reach a destination along a highway with stations",
		own: true,
		difficulty: "hard",
		tags: [
			"Array",
			"Dynamic Programming",
			"Greedy",
			"Heap (Priority Queue)",
			"Sorting",
			"Simulation",
		],
		statement: Array.from(
			{ length: 12 },
			(_, index) =>
				`## Part ${index + 1}\n\nA car travels from a starting position to a destination which is \`target\` miles east. Along the way there are gas stations, each given as its position and the litres it holds. Return the fewest stops it must make to arrive, or -1 when it cannot.`,
		).join("\n\n"),
	},
	...QUESTIONS,
];

/** A preview that loads each entry's text after a second. */
function loadText(entries: readonly Entry[]): (id: EntryId) => Promise<string | null> {
	return async (id) => {
		await sleep(WAIT);
		return entries.find((entry) => entry.id === id)?.statement ?? null;
	};
}

/** A preview that never answers, so it stays loading. */
function neverAnswers(): Promise<string | null> {
	return new Promise(() => {});
}

/** A preview whose load fails after a second. */
async function failsToLoad(): Promise<string | null> {
	await sleep(WAIT);
	throw new Error("The preview could not be loaded");
}

/** Making an entry the job's, which the server takes a second to do. */
async function addAfterWait(): Promise<void> {
	await sleep(WAIT);
}

/** Making an entry the job's, which fails after a second. */
async function failToAdd(): Promise<void> {
	await sleep(WAIT);
	throw new Error("The entry could not be used");
}

/**
 * Whether an entry matches the filters: its title holding the words, at the difficulty and on the
 * topic picked, if any.
 *   "two", any difficulty → Two Sum;  "", hard → Median of Two Sorted Arrays
 */
function matches(entry: Entry, filters: Filters): boolean {
	const words = filters.query.trim().toLowerCase();
	if (!entry.title.toLowerCase().includes(words)) return false;
	if (filters.difficulty !== null && entry.difficulty !== filters.difficulty) return false;
	return filters.topic === null || entry.tags.includes(filters.topic);
}

/** Every topic the entries are on, each once. */
function topicsOf(entries: readonly Entry[]): string[] {
	return [...new Set(entries.flatMap((entry) => entry.tags))];
}

/**
 * The library as a draft opens it, with what the story's server answers: `status` the list's
 * load, `preview` each entry's text, `add` making one the job's. Its search and filters narrow the
 * list as they change; Try again loads the list.
 */
function Library({
	kind = "question",
	entries,
	status = "ready",
	query = "",
	preview = loadText(entries),
	add = addAfterWait,
}: {
	kind?: Kind;
	entries: readonly Entry[];
	status?: Loading<unknown>["status"];
	query?: string;
	preview?: (id: EntryId) => Promise<string | null>;
	add?: (id: EntryId) => Promise<void>;
}) {
	const [open, setOpen] = useState(true);
	const [filters, setFilters] = useState({ ...NO_FILTERS, query });
	const [loaded, setLoaded] = useState(status);
	const [picked, setPicked] = useState<EntryId | null>(null);
	const listed = entries.filter((entry) => matches(entry, filters));
	const shown = listed.find((entry) => entry.id === picked) ?? listed.at(0);
	return (
		<div className="p-6">
			<Reopen kind={kind} onOpen={() => setOpen(true)} />
			<LibraryDialog
				kind={kind}
				open={open}
				onClose={() => setOpen(false)}
				query={filters.query}
				onQuery={(words) => setFilters({ ...filters, query: words })}
				filters={
					<NarrowBy<Filters> filters={filters} topics={topicsOf(entries)} onChange={setFilters} />
				}
				status={loaded}
				onRetry={() => setLoaded("ready")}
				onClear={() => setFilters(NO_FILTERS)}
				shown={shown}
				preview={preview}
				onUse={add}
			>
				{listed.map((entry) => (
					<Item key={entry.id} entry={entry} picked={entry === shown} onPick={setPicked} />
				))}
			</LibraryDialog>
		</div>
	);
}

/** The button opening the library again once it is closed, named for it. */
function Reopen({ kind, onOpen }: { kind: Kind; onOpen(): void }) {
	const t = useTranslations(kind);
	return (
		<Button variant="secondary" track="open-library" onClick={onOpen}>
			{t("library.title")}
		</Button>
	);
}

/** An entry: its title, whose it is, then its difficulty and topics. */
function Item({
	entry,
	picked,
	onPick,
}: {
	entry: Entry;
	picked: boolean;
	onPick(id: EntryId): void;
}) {
	return (
		<LibraryItem
			title={entry.title}
			own={entry.own}
			meta={<EntryMeta entry={entry} />}
			picked={picked}
			track="pick-question"
			onPick={() => onPick(entry.id)}
		/>
	);
}

/** An entry's difficulty, as its bars and its name in the page's language, then its topics. */
function EntryMeta({ entry }: { entry: Entry }) {
	const page = usePageTranslations();
	return (
		<span className="flex min-w-0 items-center gap-3 text-meta text-tertiary">
			<MetaItem icon={<DifficultyIcon difficulty={entry.difficulty} className="size-3.5" />}>
				{page(`question.difficulties.${entry.difficulty}`)}
			</MetaItem>
			<span className="truncate">{entry.tags.join(", ")}</span>
		</span>
	);
}

/** The questions, the first previewed once its text loads; picking another previews it. */
export const Questions: Story = { render: () => <Library entries={QUESTIONS} /> };

/** The assessments, in the assessment library's words. */
export const Assessments: Story = {
	render: () => <Library kind="assessment" entries={ASSESSMENTS} />,
};

/** The list while it loads. */
export const LoadingList: Story = {
	render: () => <Library entries={QUESTIONS} status="loading" />,
};

/** The list failed to load: Try again loads it. */
export const Failed: Story = { render: () => <Library entries={QUESTIONS} status="failed" /> };

/** No entry has the words searched: Clear filters lists them all. */
export const NoResults: Story = { render: () => <Library entries={QUESTIONS} query="graph" /> };

/** A library with no entry, nothing searched: no entry matches the filters. */
export const NoMatch: Story = { render: () => <Library entries={[]} /> };

/** A preview on its way: its lines while it loads. */
export const PreviewLoading: Story = {
	render: () => <Library entries={QUESTIONS} preview={neverAnswers} />,
};

/** A preview that failed to load. */
export const PreviewFailed: Story = {
	render: () => <Library entries={QUESTIONS} preview={failsToLoad} />,
};

/** An entry with no text: its title alone. */
export const NoPreview: Story = {
	render: () => <Library entries={QUESTIONS} preview={async () => null} />,
};

/** Using the entry fails: the footer says so, the dialog stays open. */
export const UseFails: Story = { render: () => <Library entries={QUESTIONS} add={failToAdd} /> };

/** A title longer than the list's row, many topics, and a long text scrolling in the preview. */
export const LongContent: Story = { render: () => <Library entries={LONG} /> };

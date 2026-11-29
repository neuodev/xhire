import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asInterviewId } from "@xhire/common";
import type { InterviewSolution } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";

import { Solutions, SolutionsSkeleton } from "@/components/applicants/application/solutions";
import { DifficultyBars } from "@/components/common/difficulty";

/**
 * The coding question of an application's Technical tab, and the solutions the interviewer saved
 * for it, one at a time, the simplest first: both saved and judged, the better one shown by its
 * tab; only one saved; none saved; saved with nothing judged; a long one with long notes; and the
 * card while it loads. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Applicants/Application/Solutions",
	component: Solutions,
	args: { heading: <Heading />, solutions: [] },
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-3xl p-8">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Solutions>;

export default meta;

/** A story of the card. */
type Story = StoryObj<typeof meta>;

/** The question's name and how hard it is, as the Technical tab heads the card. */
function Heading() {
	const t = useTranslations("question.difficulties");
	return (
		<div className="flex min-w-0 items-center gap-2">
			<h3 className="min-w-0 truncate text-ui-label text-ink">LRU Cache</h3>
			<DifficultyBars difficulty="medium" label={t("medium")} />
		</div>
	);
}

/** The interview the solutions were saved in. */
const INTERVIEW = asInterviewId("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");

/** When they were saved, in ms since the epoch: 3 Nov 2026, 17:40 UTC. */
const SAVED_AT = Date.UTC(2026, 10, 3, 17, 40);

/** The simplest solution: a list scanned on every read, judged working. */
const NAIVE: InterviewSolution = {
	interviewId: INTERVIEW,
	approach: "naive",
	language: "python",
	code: [
		"class LRUCache:",
		"    def __init__(self, capacity: int):",
		"        self.capacity = capacity",
		"        self.items = []",
		"",
		"    def get(self, key: int) -> int:",
		"        for i, (k, v) in enumerate(self.items):",
		"            if k == key:",
		"                self.items.append(self.items.pop(i))",
		"                return v",
		"        return -1",
	].join("\n"),
	time: "O(n)",
	space: "O(n)",
	status: "working",
	notes: "Evicted on every put at first; fixed it once asked about a full cache.",
	savedAt: SAVED_AT,
};

/** The better solution: an ordered dict, judged incomplete as put was not finished. */
const OPTIMIZED: InterviewSolution = {
	interviewId: INTERVIEW,
	approach: "optimized",
	language: "python",
	code: [
		"from collections import OrderedDict",
		"",
		"class LRUCache:",
		"    def __init__(self, capacity: int):",
		"        self.capacity = capacity",
		"        self.items = OrderedDict()",
		"",
		"    def get(self, key: int) -> int:",
		"        if key not in self.items:",
		"            return -1",
		"        self.items.move_to_end(key)",
		"        return self.items[key]",
	].join("\n"),
	time: "O(1)",
	space: "O(n)",
	status: "incomplete",
	notes: null,
	savedAt: SAVED_AT,
};

/** Both saved and judged: the simplest shown first, the better one a tab away. */
export const Both: Story = { args: { solutions: [NAIVE, OPTIMIZED] } };

/** Only the better one saved: shown at once, its tab the only one. */
export const OnlyOne: Story = { args: { solutions: [OPTIMIZED] } };

/** None saved: the card says so under the question. */
export const None: Story = {};

/** Saved with nothing judged: no mark, no complexity, no notes. */
export const Unjudged: Story = {
	args: {
		solutions: [{ ...NAIVE, time: null, space: null, status: null, notes: null }],
	},
};

/** A long solution, with notes of several paragraphs, which keep their lines. */
export const Long: Story = {
	args: {
		solutions: [
			{
				...NAIVE,
				code: [
					NAIVE.code,
					"",
					"    def put(self, key: int, value: int) -> None:",
					"        for i, (k, _) in enumerate(self.items):",
					"            if k == key:",
					"                self.items.pop(i)",
					"                break",
					"        if len(self.items) >= self.capacity:",
					"            self.items.pop(0)",
					"        self.items.append((key, value))",
				].join("\n"),
				time: "O(n) per get and put, O(n log n) when sorted first",
				notes: [
					"Started with a dict and a list of keys, then dropped the dict as it went out of step with the list.",
					"Asked about a full cache, found that put evicted before checking for the key, and fixed it.",
					"Did not test a capacity of one.",
				].join("\n\n"),
			},
			OPTIMIZED,
		],
	},
};

/** The card while it loads. */
export const Loading: Story = { render: () => <SolutionsSkeleton /> };

import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import type { Stage } from "@xhire/common";
import { cx } from "class-variance-authority";
import { useTranslations } from "next-intl";

import {
	BoardSkeleton,
	board,
	CardsSkeleton,
	HiddenColumns,
	Lane,
} from "@/components/common/board";
import { StatusIcon } from "@/components/common/status";

/**
 * A board's parts, as a job's applicants and a candidate's applications share them: lanes of cards,
 * with the stages holding no one listed after them, or not; a lane whose next cards load; a lane
 * long enough to scroll; and the whole board while it loads. The cards here are plain, drawn with
 * the board's classes; each board's own cards are in its own stories. Languages and themes come
 * from the toolbar.
 */
const meta = {
	title: "Common/Board",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="flex h-dvh flex-col bg-panel">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the board. */
type Story = StoryObj<typeof meta>;

/** A sample card: who, and a line about them. */
type Sample = { id: string; name: string; line: string };

/** A plain card, drawn with the board's classes: a status, a name, and a line under it. */
function Card({ sample }: { sample: Sample }) {
	return (
		<li className={cx(board.card, board.hover)}>
			<span className={board.title}>
				<StatusIcon status="in-progress" />
				<span className="truncate text-label-sm text-ink">{sample.name}</span>
			</span>
			<span className={board.lines}>
				<span className="truncate text-body-sm text-mute">{sample.line}</span>
			</span>
		</li>
	);
}

/** A stage's lane of `samples`' cards. */
function SampleLane({ stage, samples }: { stage: Stage; samples: readonly Sample[] }) {
	return (
		<Lane stage={stage} count={samples.length}>
			<ul className={board.cards}>
				{samples.map((sample) => (
					<Card key={sample.id} sample={sample} />
				))}
			</ul>
		</Lane>
	);
}

/** The people in the analysis lane. */
const ANALYSIS: readonly Sample[] = [
	{ id: "galal", name: "Galal Ahmed", line: "Nasr City, Cairo, 6 yrs" },
	{ id: "omar", name: "Omar Khaled", line: "Maadi, Cairo, 2 yrs" },
];

/** The people in the screening lane. */
const SCREENING: readonly Sample[] = [
	{ id: "youssef", name: "Youssef Ibrahim", line: "Smouha, Alexandria, 4 yrs" },
];

/** How many cards the long lane holds: more than a lane shows, so it scrolls on its own. */
const MANY_CARDS = 30;

/** How many the lane whose next cards load holds, more than its first page's two. */
const PAGED_COUNT = 12;

/** MANY_CARDS people: "Mostafa Hassan 1" to "Mostafa Hassan 30". */
const MANY: readonly Sample[] = Array.from({ length: MANY_CARDS }, (_, index) => ({
	id: `mostafa-${index}`,
	name: `Mostafa Hassan ${index + 1}`,
	line: "Dokki, Giza, 3 yrs",
}));

/** Two lanes, the stages holding no one hidden. */
export const Lanes: Story = {
	render: () => (
		<div className={board.frame}>
			<SampleLane stage="analysis" samples={ANALYSIS} />
			<SampleLane stage="screening" samples={SCREENING} />
			<HiddenColumns stages={["assessment", "technical"]} show={false} />
		</div>
	),
};

/** Two lanes, then the stages holding no one listed under the hidden columns. */
export const HiddenColumnsShown: Story = {
	render: () => (
		<div className={board.frame}>
			<SampleLane stage="analysis" samples={ANALYSIS} />
			<SampleLane stage="screening" samples={SCREENING} />
			<HiddenColumns stages={["assessment", "technical"]} show />
		</div>
	),
};

/** Every stage holds someone, so no hidden columns show, even when asked. */
export const NoHiddenColumns: Story = {
	render: () => (
		<div className={board.frame}>
			<SampleLane stage="analysis" samples={ANALYSIS} />
			<SampleLane stage="screening" samples={SCREENING} />
			<SampleLane stage="assessment" samples={SCREENING} />
			<SampleLane stage="technical" samples={ANALYSIS} />
			<HiddenColumns stages={[]} show />
		</div>
	),
};

/** A lane with more cards than it shows, scrolling on its own. */
export const LongLane: Story = {
	render: () => (
		<div className={board.frame}>
			<Lane stage="analysis" count={MANY.length}>
				<ul className={cx(board.cards, "min-h-0 overflow-y-auto")}>
					{MANY.map((sample) => (
						<Card key={sample.id} sample={sample} />
					))}
				</ul>
			</Lane>
		</div>
	),
};

/** A lane whose next cards are on their way, as placeholder cards under its own. */
export const MoreLoading: Story = {
	render: () => (
		<div className={board.frame}>
			<Lane stage="screening" count={PAGED_COUNT}>
				<div className={board.cards}>
					<ul className="flex flex-col gap-2">
						{ANALYSIS.map((sample) => (
							<Card key={sample.id} sample={sample} />
						))}
					</ul>
					<CardsSkeleton cards={["one", "two"]} />
				</div>
			</Lane>
		</div>
	),
};

/** The board's skeleton, saying to screen readers that the applicants load. */
function Skeleton() {
	const t = useTranslations("applicants");
	return <BoardSkeleton label={t("loading")} />;
}

/** The board while it loads, in its shape. */
export const Loading: Story = { render: () => <Skeleton /> };

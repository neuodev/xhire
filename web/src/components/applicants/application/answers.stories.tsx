import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import {
	AnswerGroup,
	AnswersSkeleton,
	Likeliest,
	Summary,
	SummarySkeleton,
} from "@/components/applicants/application/answers";
import { StatusIcon } from "@/components/common/status";

/**
 * What a stage found, as an application's tabs show it: its summary at reading size, and quieter
 * beside what leads; nothing before it is written; the findings' group of Clef's likeliest answers,
 * every option and its chance on hover; none answered; a check drawn by its mark; and each while it
 * loads. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Applicants/Application/Answers",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="mx-auto flex max-w-3xl flex-col gap-6 bg-panel px-8 py-8">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of what a stage found. */
type Story = StoryObj<typeof meta>;

/** A CV's summary, as the stage writes it. */
const SUMMARY =
	"Backend engineer at two fintech companies. Led the payments rewrite that cut settlement time from two days to four hours.";

/** A summary as long as a stage writes one at most, to see it wrap. */
const LONG_SUMMARY = [
	SUMMARY,
	"Owned the ledger service for three years, then moved to the platform team, where he set up the deployment pipeline and on-call rotation.",
	"Vague on who owned the incident reviews, and lists no tests for the rewrite. Stands behind every role on the CV when asked about dates.",
].join(" ");

/** The CV's questions, in the order its tab shows them. */
const CV_QUESTIONS = [
	"experience",
	"experience-relevance",
	"accomplishments",
	"growth",
	"gap",
	"seniority",
];

/** What Clef answered of a CV read in full, each option's chance summing to 1. */
const CV_ANSWERS = {
	experience: { concrete: 0.72, general: 0.2, vague: 0.08 },
	"experience-relevance": { "same-role": 0.81, adjacent: 0.19 },
	accomplishments: { "measured-outcomes": 0.55, "some-outcomes": 0.4, duties: 0.05 },
	growth: { steady: 0.6, strong: 0.3, flat: 0.1 },
	gap: { none: 0.9, "6-to-12-months": 0.1 },
	seniority: { senior: 0.64, mid: 0.36 },
};

/** The summary as it leads a stage's tab. */
export const SummaryLarge: Story = { render: () => <Summary text={SUMMARY} /> };

/** The summary beside what leads: under a stage's facts, or in a card. */
export const SummaryMedium: Story = { render: () => <Summary text={SUMMARY} size="md" /> };

/** A summary as long as one runs, wrapping over several lines. */
export const SummaryLong: Story = { render: () => <Summary text={LONG_SUMMARY} /> };

/** A summary not written yet: nothing. */
export const SummaryUnwritten: Story = { render: () => <Summary text={null} /> };

/** The summary while it loads. */
export const SummaryLoading: Story = { render: () => <SummarySkeleton /> };

/** The findings of a CV read in full, a row per question, every option on hover. */
export const Findings: Story = {
	render: () => <AnswerGroup questions={CV_QUESTIONS} answers={CV_ANSWERS} />,
};

/** Only some questions answered: a row for each of those, the rest left out. */
export const SomeAnswered: Story = {
	render: () => (
		<AnswerGroup
			questions={CV_QUESTIONS}
			answers={{ seniority: { senior: 1 }, gap: { "1-to-2-years": 0.7, none: 0.3 } }}
		/>
	),
};

/** No question answered: no group at all. */
export const NoneAnswered: Story = {
	render: () => <AnswerGroup questions={CV_QUESTIONS} answers={{}} />,
};

/** The likeliest option in words, every option and its chance on hover. */
export const LikeliestWord: Story = {
	render: () => (
		<Likeliest question="seniority" answer={{ senior: 0.64, mid: 0.3, junior: 0.06 }} />
	),
};

/** The likeliest option drawn by a mark, as an assessment's checks are, named on hover. */
export const LikeliestMarked: Story = {
	render: () => (
		<Likeliest
			question="rubric"
			answer={{ met: 0.7, "partly-met": 0.2, "not-met": 0.1 }}
			mark={(_option, word) => <StatusIcon status="done" label={word} />}
		/>
	),
};

/** A question Clef did not answer: nothing. */
export const LikeliestUnanswered: Story = {
	render: () => <Likeliest question="seniority" answer={null} />,
};

/** The findings while they load. */
export const FindingsLoading: Story = { render: () => <AnswersSkeleton /> };

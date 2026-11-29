import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asApplicationId, asJobId } from "@xhire/common";
import type { StageStates } from "@xhire/db/schemas";

import type { Flag, Overview, Step } from "@/applications/overview";
import type { ApplicationIds } from "@/components/applicants/application/address";
import {
	ApplicationOverview,
	ApplicationOverviewSkeleton,
	type StageSummaries,
} from "@/components/applicants/application/overview";
import { Document } from "@/components/common/document";

/**
 * An application's overview, as its page shows it in the document beside the applicant's rail:
 * each stage on a timeline with where the applicant stands, its date, key facts and summary, then
 * every flag, each opening where it was found. Just applied, nothing written yet; mid-way, some
 * stages summarised; every stage done, with every kind of fact; stopped at each stage (flagged,
 * not invited, expired, inactive); summaries as long as they run; flags without summaries; and the
 * timeline while it loads. Its links change the address only, as on the page. Languages and themes
 * come from the toolbar.
 */
const meta = {
	title: "Applicants/Application/Overview",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="flex min-h-dvh flex-col bg-panel">
				<Document>
					<Story />
				</Document>
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the overview. */
type Story = StoryObj<typeof meta>;

/** The job and application the overview is of. */
const IDS: ApplicationIds = {
	id: asJobId("4f9c2c1e-7b7a-4a51-9a3e-2d6f0b1c8e11"),
	applicationId: asApplicationId("0b6f2c9e-1d4a-4c8e-9f3b-5a7d2e1c4b60"),
};

/** A day, in ms: 24 × 60 × 60 × 1,000 = 86,400,000. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** When they applied: 22 Oct 2026, 09:00 UTC. */
const APPLIED_AT = Date.UTC(2026, 9, 22, 9);

/** A stage not reached: no date, no facts. */
const NOT_REACHED: Step = { at: null, facts: [] };

/** No stage summarised yet. */
const UNWRITTEN: StageSummaries = {
	analysis: { cv: null, linkedin: null, github: null },
	screening: null,
	assessment: null,
	technical: null,
};

/** Candidate analysis done: the CV's seniority, a flag, and weekly on GitHub. */
const ANALYSED: Step = {
	at: APPLIED_AT,
	facts: [
		{ kind: "seniority", level: "senior" },
		{ kind: "flags", count: 1 },
		{ kind: "activity", level: "weekly" },
	],
};

/** The screening interview held: 14:32 long, 7 of 8 questions, 2 notes. */
const SCREENED: Step = {
	at: APPLIED_AT + 2 * DAY_MS,
	facts: [
		{ kind: "length", seconds: 872 },
		{ kind: "questions", done: 7, total: 8 },
		{ kind: "notes", count: 2 },
	],
};

/** The assessment evaluated: its title, and 6 of 8 checks met. */
const ASSESSED: Step = {
	at: APPLIED_AT + 5 * DAY_MS,
	facts: [
		{ kind: "title", title: "Rate limiter" },
		{ kind: "checks", met: 6, total: 8 },
	],
};

/** The technical interview held: 44:10 long, 5 of 5 questions, 1 note. */
const INTERVIEWED: Step = {
	at: APPLIED_AT + 8 * DAY_MS,
	facts: [
		{ kind: "length", seconds: 2650 },
		{ kind: "questions", done: 5, total: 5 },
		{ kind: "notes", count: 1 },
	],
};

/** A gap found on LinkedIn. */
const GAP: Flag = {
	kind: "gap",
	details: { from: "2021-04", to: "2022-01", months: 9 },
	found: { tab: "analysis", view: "linkedin" },
};

/** A secret committed to the submission. */
const SECRET: Flag = {
	kind: "committed-secret",
	details: { path: "config/prod.env" },
	found: { tab: "assessment", view: "code" },
};

/** A GitHub with nothing public on it. */
const EMPTY_GITHUB: Flag = {
	kind: "empty-github",
	details: {},
	found: { tab: "analysis", view: "github" },
};

/** Every stage's summary, as each stage writes it. */
const WRITTEN: StageSummaries = {
	analysis: {
		cv: "Backend engineer at two fintech companies. Led the payments rewrite.",
		linkedin: "Profile matches the CV's dates and titles, with a recommendation from his manager.",
		github: "Commits most weeks, mostly to his own queue library, which is well tested.",
	},
	screening: "Explains the rewrite in numbers. Vague on who owned on-call.",
	assessment: "A clean token bucket on Redis, thin on tests.",
	technical: "Solved the LRU cache in two passes, the second in O(1). Reviewed his own code well.",
};

/** A summary as long as a stage writes one at most, to see it wrap. */
const LONG =
	"Backend engineer at two fintech companies, eight years in all. Led the payments rewrite that cut settlement time from two days to four hours, then moved to the platform team, where he set up the deployment pipeline and the on-call rotation for eleven services. Lists measured outcomes for most roles, though the two most recent are thin on what he owned himself.";

/** The overview, as the page renders it. */
function View({
	overview,
	states,
	summaries,
}: {
	overview: Overview;
	states: StageStates;
	summaries: StageSummaries;
}) {
	return (
		<ApplicationOverview ids={IDS} overview={overview} states={states} summaries={summaries} />
	);
}

/** Just applied: the CV being read, no later stage reached, nothing written or flagged. */
export const JustApplied: Story = {
	render: () => (
		<View
			overview={{
				steps: {
					analysis: { at: APPLIED_AT, facts: [] },
					screening: NOT_REACHED,
					assessment: NOT_REACHED,
					technical: NOT_REACHED,
				},
				flags: [],
			}}
			states={{ analysis: "reading", screening: null, assessment: null, technical: null }}
			summaries={UNWRITTEN}
		/>
	),
};

/**
 * Mid-way: analysed and screened, each summarised (the CV and LinkedIn, GitHub's not yet), the
 * assessment opened, the technical interview not reached, and a flag.
 */
export const MidWay: Story = {
	render: () => (
		<View
			overview={{
				steps: {
					analysis: ANALYSED,
					screening: SCREENED,
					assessment: {
						at: APPLIED_AT + 3 * DAY_MS,
						facts: [{ kind: "title", title: "Rate limiter" }],
					},
					technical: NOT_REACHED,
				},
				flags: [GAP],
			}}
			states={{
				analysis: "analyzed",
				screening: "completed",
				assessment: "opened",
				technical: null,
			}}
			summaries={{
				...UNWRITTEN,
				analysis: { ...WRITTEN.analysis, github: null },
				screening: WRITTEN.screening,
			}}
		/>
	),
};

/** Every stage done, with every kind of fact, every summary and flags from two stages. */
export const AllDone: Story = {
	render: () => (
		<View
			overview={{
				steps: {
					analysis: ANALYSED,
					screening: SCREENED,
					assessment: ASSESSED,
					technical: INTERVIEWED,
				},
				flags: [GAP, EMPTY_GITHUB, SECRET],
			}}
			states={{
				analysis: "analyzed",
				screening: "completed",
				assessment: "evaluated",
				technical: "completed",
			}}
			summaries={WRITTEN}
		/>
	),
};

/** Stopped at Candidate analysis: an empty GitHub flagged, no later stage reached. */
export const FlaggedAtAnalysis: Story = {
	render: () => (
		<View
			overview={{
				steps: {
					analysis: { at: APPLIED_AT, facts: [{ kind: "flags", count: 1 }] },
					screening: NOT_REACHED,
					assessment: NOT_REACHED,
					technical: NOT_REACHED,
				},
				flags: [EMPTY_GITHUB],
			}}
			states={{ analysis: "flagged", screening: null, assessment: null, technical: null }}
			summaries={{ ...UNWRITTEN, analysis: { ...WRITTEN.analysis, github: null } }}
		/>
	),
};

/** Not invited to the screening interview. */
export const NotInvited: Story = {
	render: () => (
		<View
			overview={{
				steps: {
					analysis: ANALYSED,
					screening: { at: APPLIED_AT + DAY_MS, facts: [] },
					assessment: NOT_REACHED,
					technical: NOT_REACHED,
				},
				flags: [GAP],
			}}
			states={{ analysis: "analyzed", screening: "uninvited", assessment: null, technical: null }}
			summaries={{ ...UNWRITTEN, analysis: WRITTEN.analysis }}
		/>
	),
};

/** The screening interview's invitation ran out. */
export const ScreeningExpired: Story = {
	render: () => (
		<View
			overview={{
				steps: {
					analysis: ANALYSED,
					screening: { at: APPLIED_AT + 7 * DAY_MS, facts: [] },
					assessment: NOT_REACHED,
					technical: NOT_REACHED,
				},
				flags: [],
			}}
			states={{ analysis: "analyzed", screening: "expired", assessment: null, technical: null }}
			summaries={{ ...UNWRITTEN, analysis: WRITTEN.analysis }}
		/>
	),
};

/** No reply to the assessment's reminders, the technical interview never reached. */
export const AssessmentDormant: Story = {
	render: () => (
		<View
			overview={{
				steps: {
					analysis: ANALYSED,
					screening: SCREENED,
					assessment: {
						at: APPLIED_AT + 10 * DAY_MS,
						facts: [{ kind: "title", title: "Rate limiter" }],
					},
					technical: NOT_REACHED,
				},
				flags: [],
			}}
			states={{
				analysis: "analyzed",
				screening: "completed",
				assessment: "dormant",
				technical: null,
			}}
			summaries={{ ...UNWRITTEN, analysis: WRITTEN.analysis, screening: WRITTEN.screening }}
		/>
	),
};

/** The technical interview's invitation ran out, the rest done. */
export const TechnicalExpired: Story = {
	render: () => (
		<View
			overview={{
				steps: {
					analysis: ANALYSED,
					screening: SCREENED,
					assessment: ASSESSED,
					technical: { at: APPLIED_AT + 14 * DAY_MS, facts: [] },
				},
				flags: [SECRET],
			}}
			states={{
				analysis: "analyzed",
				screening: "completed",
				assessment: "evaluated",
				technical: "expired",
			}}
			summaries={{ ...WRITTEN, technical: null }}
		/>
	),
};

/** Every summary as long as one runs. */
export const LongSummaries: Story = {
	render: () => (
		<View
			overview={{
				steps: {
					analysis: ANALYSED,
					screening: SCREENED,
					assessment: ASSESSED,
					technical: INTERVIEWED,
				},
				flags: [GAP],
			}}
			states={{
				analysis: "analyzed",
				screening: "completed",
				assessment: "evaluated",
				technical: "completed",
			}}
			summaries={{
				analysis: { cv: LONG, linkedin: LONG, github: LONG },
				screening: LONG,
				assessment: LONG,
				technical: LONG,
			}}
		/>
	),
};

/** Flags found, no summary written yet. */
export const FlagsWithoutSummaries: Story = {
	render: () => (
		<View
			overview={{
				steps: {
					analysis: ANALYSED,
					screening: SCREENED,
					assessment: ASSESSED,
					technical: NOT_REACHED,
				},
				flags: [GAP, EMPTY_GITHUB, SECRET],
			}}
			states={{
				analysis: "analyzed",
				screening: "completed",
				assessment: "submitted",
				technical: null,
			}}
			summaries={UNWRITTEN}
		/>
	),
};

/** The timeline while it loads: its stages' names, known before anything is read. */
export const Loading: Story = { render: () => <ApplicationOverviewSkeleton /> };

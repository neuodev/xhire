import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import type { Stage } from "@xhire/common";
import type { ApplicantState, StageStates } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import type { Address } from "@/components/applicants/application/address";
import {
	ApplicationPanel,
	StageEmpty,
	Standing,
	useDate,
} from "@/components/applicants/application/panel";
import { Document, Properties, Property, PropertyCard } from "@/components/common/document";

/**
 * What an application's open tab shows: the overview; each stage at its view once the applicant is
 * in it (each tab drawn here by a stand-in naming what the page would put there, as each has stories
 * of its own); and each stage before then, its picture and where the applicant stands in it, for
 * every state a stage has and for no sign of them at all. Then a stage's picture beside a rail and
 * without one. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Applicants/Application/Panel",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="flex min-h-dvh flex-col bg-panel">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the panel. */
type Story = StoryObj<typeof meta>;

/** An applicant in every stage, the technical interview under way. */
const IN_EVERY_STAGE: StageStates = {
	analysis: "analyzed",
	screening: "completed",
	assessment: "evaluated",
	technical: "started",
};

/** An applicant only just applied: their CV being read, no sign of them in any later stage. */
const JUST_APPLIED: StageStates = {
	analysis: "reading",
	screening: null,
	assessment: null,
	technical: null,
};

/** Each stage's states, in the order the stage runs through them. */
const STATES_BY_STAGE: Record<Stage, readonly ApplicantState[]> = {
	analysis: ["reading", "analyzed", "flagged"],
	screening: ["inviting", "uninvited", "invited", "started", "completed", "expired"],
	assessment: ["assigned", "opened", "submitted", "evaluated", "dormant"],
	technical: ["inviting", "uninvited", "invited", "started", "completed", "expired"],
};

/** What the page puts in a tab, named in its place: "analysis, cv". */
function StandIn({ children }: { children: ReactNode }) {
	return (
		<Document>
			<p className="rounded-lg border border-dashed border-hairline p-6 text-body-md text-mute">
				{children}
			</p>
		</Document>
	);
}

/** The panel at `address`, the applicant standing as `states` say. */
function Panel({ address, states }: { address: Address; states: StageStates }) {
	return (
		<ApplicationPanel
			address={address}
			states={states}
			overview={<StandIn>overview</StandIn>}
			analysis={(view) => <StandIn>analysis, {view}</StandIn>}
			screening={(state) => <StandIn>screening, {state}</StandIn>}
			assessment={(view, state) => (
				<StandIn>
					assessment, {view}, {state}
				</StandIn>
			)}
			technical={(state) => <StandIn>technical, {state}</StandIn>}
		/>
	);
}

/** The overview, whatever stage the applicant reached. */
export const Overview: Story = {
	render: () => <Panel address={{ tab: "overview", view: null }} states={JUST_APPLIED} />,
};

/** Candidate analysis's LinkedIn view, once the applicant is in it. */
export const AnalysisReached: Story = {
	render: () => <Panel address={{ tab: "analysis", view: "linkedin" }} states={IN_EVERY_STAGE} />,
};

/** The screening interview, once the applicant is in it. */
export const ScreeningReached: Story = {
	render: () => <Panel address={{ tab: "screening", view: null }} states={IN_EVERY_STAGE} />,
};

/** The assessment's instructions, once the applicant is in it. */
export const AssessmentReached: Story = {
	render: () => (
		<Panel address={{ tab: "assessment", view: "instructions" }} states={IN_EVERY_STAGE} />
	),
};

/** The technical interview, once the applicant is in it. */
export const TechnicalReached: Story = {
	render: () => <Panel address={{ tab: "technical", view: null }} states={IN_EVERY_STAGE} />,
};

/** The screening interview before the applicant reached it: its picture, and no activity. */
export const ScreeningNotReached: Story = {
	render: () => <Panel address={{ tab: "screening", view: null }} states={JUST_APPLIED} />,
};

/** The assessment before the applicant reached it, at its code view. */
export const AssessmentNotReached: Story = {
	render: () => <Panel address={{ tab: "assessment", view: "code" }} states={JUST_APPLIED} />,
};

/** The technical interview before the applicant reached it. */
export const TechnicalNotReached: Story = {
	render: () => <Panel address={{ tab: "technical", view: null }} states={JUST_APPLIED} />,
};

/** A stage with nothing to show yet, in a frame of its own so several stack. */
function Framed({ stage, state }: { stage: Stage; state: ApplicantState | null }) {
	return (
		<div className="flex border-b border-hairline">
			<StageEmpty stage={stage} state={state} />
		</div>
	);
}

/** A stage with no sign of the applicant, then at each of its states. */
function EveryState({ stage }: { stage: Stage }) {
	return (
		<>
			<Framed stage={stage} state={null} />
			{STATES_BY_STAGE[stage].map((state) => (
				<Framed key={state} stage={stage} state={state} />
			))}
		</>
	);
}

/** Candidate analysis with nothing to show: no activity, then reading, analysed and flagged. */
export const AnalysisEmpty: Story = { render: () => <EveryState stage="analysis" /> };

/** The screening interview with nothing to show, at each of its states. */
export const ScreeningEmpty: Story = { render: () => <EveryState stage="screening" /> };

/** The assessment with nothing to show, at each of its states. */
export const AssessmentEmpty: Story = { render: () => <EveryState stage="assessment" /> };

/** The technical interview with nothing to show, at each of its states. */
export const TechnicalEmpty: Story = { render: () => <EveryState stage="technical" /> };

/** When the assessment was assigned: 24 Oct 2026, 09:00 UTC. */
const ASSIGNED_AT = Date.UTC(2026, 9, 24, 9);

/** When the candidate opened it: 25 Oct 2026, 18:30 UTC. */
const OPENED_AT = Date.UTC(2026, 9, 25, 18, 30);

/** A rail of the dates an assessment was assigned and opened, as its tab has one. */
function Rail() {
	const t = useTranslations();
	const date = useDate();
	return (
		<Properties label={t("applicants.fields.label")}>
			<PropertyCard title={t("document.properties")}>
				<Property label={t("applicants.states.assigned")}>{date(ASSIGNED_AT)}</Property>
				<Property label={t("applicants.states.opened")}>{date(OPENED_AT)}</Property>
			</PropertyCard>
		</Properties>
	);
}

/** A stage's picture under a title and its words, beside a rail. */
function StandingBeside({ rail }: { rail: boolean }) {
	const t = useTranslations("applicants.application");
	const stages = useTranslations("billing.stages");
	if (!rail)
		return (
			<Standing
				stage="assessment"
				title={stages("assessment")}
				intro={t("assessment.waiting.opened")}
			/>
		);
	return (
		<Standing
			stage="assessment"
			title={stages("assessment")}
			intro={t("assessment.waiting.opened")}
			rail={<Rail />}
		/>
	);
}

/** A stage's picture and where they stand, beside its rail. */
export const StandingWithRail: Story = { render: () => <StandingBeside rail /> };

/** A stage's picture and where they stand, with no rail. */
export const StandingWithoutRail: Story = { render: () => <StandingBeside rail={false} /> };

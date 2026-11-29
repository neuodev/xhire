import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { msOf } from "@xhire/common";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { userEvent } from "storybook/test";

import { NO_BUDGET } from "@/components/budgets/schema";
import { type Form, JobForm, PublishButton } from "@/components/jobs/form";
import { type DraftTab, JobFormSchema, type JobForm as Values } from "@/components/jobs/schema";
import { DraftSteps } from "@/components/jobs/steps";
import { Navbar } from "@/components/navbar";
import { useForm } from "@/hooks/form";

/**
 * A draft job's page at its job step, as jobs/draft.tsx lays it out: the navbar and its Publish,
 * the steps over the job's document, its title and description, and its properties beside it.
 * New, with nothing written; filled in, with a budget; publishing a new job, which marks every
 * field it lacks; a budget past the most a stage takes; publishing, Publish busy; our agent's
 * change to the title the recruiter is editing, to pick from; and long content. Storybook has no
 * server: the job saves to nothing, its places and skills find nothing as they are typed, and a
 * saved job never publishes, so the link to share is not shown here. Languages and themes come
 * from the toolbar.
 */
const meta = {
	title: "Jobs/Form",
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

/** A story of the form. */
type Story = StoryObj<typeof meta>;

/** A new job's page: nothing written, every field its sample. */
const EMPTY: Values = {
	role: "",
	description: "",
	seniority: null,
	employmentType: null,
	workplace: null,
	location: { text: "", picked: null },
	skills: [],
	budget: NO_BUDGET,
};

/** A job filled in: every field set, the skills typed in, and a budget on every stage. */
const FILLED: Values = {
	role: "Senior Backend Engineer",
	description: [
		"We are looking for a backend engineer to own our payments service.",
		"",
		"## What you will do",
		"",
		"- Design the APIs our checkout calls",
		"- Keep the ledger correct under load",
	].join("\n"),
	seniority: "senior",
	employmentType: "full-time",
	workplace: "hybrid",
	location: { text: "Cairo, Egypt", picked: null },
	skills: [{ typed: "Go" }, { typed: "PostgreSQL" }, { typed: "Kubernetes" }],
	budget: { analysis: "150", screening: "45", assessment: "20", technical: "10" },
};

/** A cap past the most a stage takes (MAX_CAP), in its digits as typed. */
const TOO_MANY = "20000";

/** The title the recruiter is typing as our agent saves another. */
const MINE = "Backend Engineer";

/** The title our agent saved meanwhile. */
const THEIRS = "Senior Backend Engineer, Payments";

/** The skills of a job that needs many, wrapping over several lines. */
const MANY_SKILLS = [
	"Go",
	"PostgreSQL",
	"Kubernetes",
	"Terraform",
	"gRPC",
	"Redis",
	"Kafka",
	"TypeScript",
	"Amazon Web Services",
	"Observability with OpenTelemetry",
].map((typed) => ({ typed }));

/** A job with a long title, a long description and many skills. */
const LONG: Values = {
	...FILLED,
	role: "Principal Distributed Systems Engineer for Payments, Ledgers and Settlement Infrastructure",
	description: [
		FILLED.description,
		"- Lead the move of our settlement jobs from cron to an event-driven pipeline",
		"- Mentor the engineers who join the payments team, and review their designs",
		"",
		"## What you bring",
		"",
		"Eight years building backend systems that move money, with a record of running them in production at scale, on call, through incidents and the reviews that follow them.",
	].join("\n"),
	location: { text: "Smart Village, Sheikh Zayed City, Giza Governorate, Egypt", picked: null },
	skills: MANY_SKILLS,
};

/** Saving the job, as the page's autosave does, after a short wait as the server's would. */
async function saveJob(): Promise<void> {
	await new Promise((resolve) => setTimeout(resolve, msOf("1s")));
}

/** The other steps saved, as they are when nothing waits in them. */
async function flushSteps(): Promise<boolean> {
	return true;
}

/** The other steps' save that never answers, so Publish stays busy. */
function hangSteps(): Promise<boolean> {
	return new Promise(() => {});
}

/** A new job's page: no job saved yet, so publishing finds it lacks everything. */
function unsaved(): null {
	return null;
}

/**
 * Our agent's save that changes a field the recruiter is editing: `mine` typed into the title,
 * then the job as the agent saved it.
 */
type AgentSave = { mine: string; theirs: Values };

/**
 * A new job's draft page at its job step, its values `initial`: `flush` saves the other steps for
 * Publish, and `agent`, when given, is our agent saving over the title as it is typed.
 */
function Draft({
	initial,
	flush = flushSteps,
	agent,
}: {
	initial: Values;
	flush?: () => Promise<boolean>;
	agent?: AgentSave;
}) {
	const t = useTranslations();
	const form = useForm({ schema: JobFormSchema, defaults: initial, onSubmit: saveJob });
	const [tab, setTab] = useState<DraftTab>("job");
	useAgentSave(form, agent);

	return (
		<>
			<Navbar crumbs={[{ label: t("sidebar.jobs") }, { label: t("dashboard.untitled") }]}>
				<PublishButton form={form} savedId={unsaved} flush={flush} onMissing={() => {}} />
			</Navbar>
			<JobForm form={form} steps={<DraftSteps current={tab} onChange={setTab} flagged={[]} />} />
		</>
	);
}

/**
 * The recruiter types `mine` into the title, then our agent's save arrives, once, with another:
 * the form keeps theirs to pick from under the title.
 */
function useAgentSave(form: Form, agent?: AgentSave) {
	const merged = useRef(false);
	useEffect(() => {
		if (agent === undefined || merged.current) return;
		if (!form.dirty.has("role")) return form.set("role", agent.mine);
		merged.current = true;
		form.merge(agent.theirs);
	}, [agent, form]);
}

/** Clicks Publish, as the recruiter does once the job is written. */
async function clickPublish({ canvasElement }: { canvasElement: HTMLElement }) {
	const button = canvasElement.querySelector<HTMLElement>('[data-track="publish-job"]');
	if (button === null) throw new Error("Publish is not drawn");
	await userEvent.click(button);
}

/** A new job's page: nothing written, every field showing its sample. */
export const Empty: Story = { render: () => <Draft initial={EMPTY} /> };

/** Every field filled in, a budget capping each stage. */
export const Filled: Story = { render: () => <Draft initial={FILLED} /> };

/** Publishing a new job with nothing written: every field it lacks is marked required. */
export const Missing: Story = { render: () => <Draft initial={EMPTY} />, play: clickPublish };

/** Publishing with a stage capped past the most it takes: the budget says the most. */
export const BudgetTooLarge: Story = {
	render: () => <Draft initial={{ ...FILLED, budget: { ...FILLED.budget, analysis: TOO_MANY } }} />,
	play: clickPublish,
};

/** Publishing, waiting on the other steps' save: Publish spins. */
export const Publishing: Story = {
	render: () => <Draft initial={FILLED} flush={hangSteps} />,
	play: clickPublish,
};

/** Our agent saved another title as the recruiter typed theirs: they pick which stays. */
export const AgentConflict: Story = {
	render: () => (
		<Draft initial={FILLED} agent={{ mine: MINE, theirs: { ...FILLED, role: THEIRS } }} />
	),
};

/** A long title wrapping, a long description, a long place and many skills. */
export const LongContent: Story = { render: () => <Draft initial={LONG} /> };

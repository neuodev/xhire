"use client";

import { type JobId, route, safeAsync, searchable } from "@xhire/common";
import { type Assessment, type Missing, skillLabel } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { useAgentSaves, useDockedJob } from "@/components/agent/dock";
import {
	type DraftAssessment,
	isAssessmentMissing,
	useAssessment,
} from "@/components/assessments/form";
import { useLibrary } from "@/components/assessments/library";
import { AssessmentTab } from "@/components/assessments/tab";
import { SaveNote } from "@/components/common/saving";
import { useCommand } from "@/components/dev/commands";
import {
	type SampleJob,
	SENIOR_FULL_STACK,
	STAFF_SOFTWARE_ENGINEER,
} from "@/components/dev/samples";
import { type Form, JobForm, PublishButton } from "@/components/jobs/form";
import { type DraftTab, JobFormSchema, type JobForm as Values } from "@/components/jobs/schema";
import { DraftSteps } from "@/components/jobs/steps";
import { Navbar } from "@/components/navbar";
import { type DraftQuestion, useQuestion } from "@/components/questions/form";
import type { Solution } from "@/components/questions/languages";
import { QuestionTab } from "@/components/questions/tab";
import { combined, useFormAutosave } from "@/hooks/autosave";
import { useForm } from "@/hooks/form";
import { getDraftAssessment } from "@/server/assessments";
import { createDraft, getDraft, saveDraft } from "@/server/jobs";
import type { QuestionView } from "@/server/questions/view";
import { searchSkills } from "@/server/skills";

/**
 * One draft, edited two ways at once: by hand in the form, and by chatting with our agent in its
 * card, opened from the page's bar, which carries this job with every message. The recruiter's
 * changes save themselves, and the agent reads the job again before it changes it; the agent's
 * saves flow into the form as they happen, so both work from the same draft. Publish sits in the
 * page's bar.
 *
 * Its assessment and its technical question are steps of their own (`tab` opens one), saving
 * themselves the same way, the agent's changes to the assessment flowing in too. The question's
 * solution shows in `language`, `solution` the page's for the question it opened with. A new
 * job's page (/r/jobs/new) has no job, `jobId` null, until the first save with something in it,
 * or an assessment or question chosen (see useDraftJob).
 */
export function JobDraft({
	jobId: initialId,
	initial,
	assessment: initialAssessment,
	question: initialQuestion,
	language,
	solution,
	tab: initialTab,
}: {
	jobId: JobId | null;
	initial: Values;
	assessment: Assessment | null;
	question: QuestionView | null;
	language: string;
	solution?: Solution | null;
	tab: DraftTab;
}) {
	const t = useTranslations();
	const job = useDraftJob({ jobId: initialId, initial });
	const { jobId } = job;
	const [tab, setTab] = useState(initialTab);
	useDockedJob(jobId);
	useTabUrl(jobId, tab);

	/** The job's own form, saving to the job. */
	const form = useForm({
		schema: JobFormSchema,
		defaults: initial,
		onSubmit: job.save,
	});

	/** Commands in the palette that fill the form with a sample job, for trying the page out. */
	useCommand({
		id: "fill-senior-full-stack",
		section: "fill",
		label: t("commands.fillSeniorFullStack"),
		run: () => fill(form, SENIOR_FULL_STACK),
	});
	useCommand({
		id: "fill-staff-software-engineer",
		section: "fill",
		label: t("commands.fillStaffSoftwareEngineer"),
		run: () => fill(form, STAFF_SOFTWARE_ENGINEER),
	});

	/** The job saves itself, waiting while the agent's change to a field is undecided. */
	const status = useFormAutosave({
		dirty: form.dirty.size > 0,
		paused: Object.keys(form.conflicts).length > 0,
		submit: form.submit,
	});

	/** Its assessment and question, saving themselves the same way; the assessments' library. */
	const ensureJob = () => job.ensure(form.state);
	const assessment = useAssessment({ initial: initialAssessment, ensureJob });
	const question = useQuestion({ initial: initialQuestion, ensureJob });
	const library = useLibrary(jobId);

	/**
	 * The agent saved something: take it into every field the recruiter is not editing, the job's
	 * and its assessment's.
	 */
	const { merge } = form;
	useAgentSaves(jobId, (saved) => {
		getDraft(saved).then(merge, (error: unknown) => {
			console.error("could not reload the draft", error);
		});
		getDraftAssessment(saved).then(assessment.take, (error: unknown) => {
			console.error("could not reload the assessment", error);
		});
	});

	/** Saves what its steps hold, as Publish does first; false when one of them is invalid. */
	async function flush(): Promise<boolean> {
		return (await assessment.flush()) && (await question.flush());
	}

	/** Hands what Publish found missing to the steps it is theirs to fix. */
	function markMissing(missing: readonly Missing[]) {
		assessment.setMissing(missing.find(isAssessmentMissing) ?? null);
		question.setMissing(missing.includes("questionId") ? "questionId" : null);
	}

	const title = jobTitle(form.state.role, t("dashboard.untitled"));
	const steps = (
		<DraftSteps current={tab} onChange={setTab} flagged={flagged(assessment, question)} />
	);

	/** Each step's page; the open one shows. */
	const panels: Record<DraftTab, ReactNode> = {
		job: <JobForm form={form} steps={steps} />,
		assessment: <AssessmentTab draft={assessment} library={library} steps={steps} />,
		question: (
			<QuestionTab draft={question} steps={steps} language={language} solution={solution} />
		),
	};

	return (
		<>
			<Navbar crumbs={[{ label: t("sidebar.jobs"), href: route("rJobs") }, { label: title }]}>
				<SaveNote status={combined(status, assessment.status, question.status)} />
				<PublishButton form={form} savedId={job.savedId} flush={flush} onMissing={markMissing} />
			</Navbar>
			{panels[tab]}
		</>
	);
}

/**
 * Keeps the address on the draft and its tab (/r/jobs/<id>?tab=assessment), so a reload or a
 * shared link opens them: a new job's page moves to the job's own once it exists. The
 * history's own entry is replaced, so the page is not read again and the form keeps what is
 * being typed.
 */
function useTabUrl(jobId: JobId | null, tab: DraftTab): void {
	useEffect(() => {
		const query = tab === "job" ? undefined : { tab };
		const path =
			jobId === null ? route("rNewJob", {}, { query }) : route("rJob", { id: jobId }, { query });
		window.history.replaceState(null, "", path);
	}, [jobId, tab]);
}

/** A step a draft links, as far as flagging it goes: what Publish found missing, and its errors. */
type LinkedStep = { missing: unknown; form: { errors: object } };

/** The steps with something to fix, after Publish or an invalid edit. */
function flagged(assessment: DraftAssessment, question: DraftQuestion): DraftTab[] {
	const steps: [DraftTab, LinkedStep][] = [
		["assessment", assessment],
		["question", question],
	];
	return steps
		.filter(([, step]) => step.missing !== null || Object.keys(step.form.errors).length > 0)
		.map(([tab]) => tab);
}

/** The draft's job, and how the form saves to it. */
type DraftJob = {
	/** The job's id; null on a new job's page until its first save created it. */
	jobId: JobId | null;
	save(values: Values): Promise<void>;
	/** The job's id, creating it with these values on a new job's page. */
	ensure(values: Values): Promise<JobId>;
	/** The id as it stands right after a save, before the page shows it: for Publish. */
	savedId(): JobId | null;
};

/**
 * The draft's job. A new job's page (`jobId` null) has none until its first save with something
 * in it, or an assessment chosen, which creates the job (createDraft); a save made while it is
 * being created waits for it and writes to the same job. Saving it untouched (Publish before any
 * change) saves nothing, so leaving the page leaves no empty job behind.
 */
function useDraftJob({ jobId, initial }: { jobId: JobId | null; initial: Values }): DraftJob {
	const [shown, setShown] = useState(jobId);
	/** The job's id, or its creation under way; null until the first save starts one. */
	const job = useRef<Promise<JobId> | null>(jobId === null ? null : Promise.resolve(jobId));
	/** The id once a save made it, before the page shows it. */
	const saved = useRef(jobId);

	/** Creates the job with these values, and returns its id. */
	async function create(values: Values): Promise<JobId> {
		const creating = createDraft(values);
		job.current = creating;
		const created = await safeAsync(() => creating);
		if (created.errored()) {
			// No job was made, so the next save tries again; this one fails as autosave shows.
			job.current = null;
			throw created.error();
		}
		const id = created.unwrap();
		saved.current = id;
		setShown(id);
		return id;
	}

	/** Saves to the job, creating it on the first save with something in it. */
	async function save(values: Values): Promise<void> {
		if (job.current !== null) return saveDraft(await job.current, values);
		if (isUntouched(values, initial)) return;
		await create(values);
	}

	/** The job's id, creating the job if there is none yet. */
	function ensure(values: Values): Promise<JobId> {
		if (job.current !== null) return job.current;
		return create(values);
	}

	return { jobId: shown, save, ensure, savedId: () => saved.current };
}

/** The form still holds what the page opened with: nothing typed, picked or merged in since. */
function isUntouched(values: Values, initial: Values): boolean {
	return JSON.stringify(values) === JSON.stringify(initial);
}

/** The job's role as it stands in the form, or what an untitled draft is called. */
function jobTitle(role: string, untitled: string): string {
	if (role.trim() === "") return untitled;
	return role;
}

/**
 * Puts every field of a sample job into the form, unsaved, as if the recruiter filled it in:
 * each skill picked from the suggestions, logo and all.
 */
async function fill(form: Form, sample: SampleJob): Promise<void> {
	const skills = await Promise.all(sample.skills.map(pickSkill));
	form.set("role", sample.role);
	form.set("description", sample.description);
	form.set("seniority", sample.seniority);
	form.set("employmentType", sample.employmentType);
	form.set("workplace", sample.workplace);
	form.set("location", sample.location);
	form.set("skills", skills);
}

/**
 * The catalogue skill with exactly this English name, as the suggestions offer it; the name
 * as typed text when the catalogue has none.
 */
async function pickSkill(name: string): Promise<Values["skills"][number]> {
	const found = await searchSkills(name);
	const match = found.find((skill) => searchable(skillLabel(skill, "en")) === searchable(name));
	if (match === undefined) return { typed: name };
	return match;
}

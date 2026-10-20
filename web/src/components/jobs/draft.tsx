"use client";

import { route, safeAsync, searchable } from "@xhire/common";
import { skillLabel } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { useAgentSaves, useDockedJob } from "@/components/agent/dock";
import { useCommand } from "@/components/dev/commands";
import {
	type SampleJob,
	SENIOR_FULL_STACK,
	STAFF_SOFTWARE_ENGINEER,
} from "@/components/dev/samples";
import { type Form, JobForm, PublishButton } from "@/components/jobs/form";
import { JobFormSchema, type JobForm as Values } from "@/components/jobs/schema";
import { Navbar } from "@/components/navbar";
import { type SaveStatus, useFormAutosave } from "@/hooks/autosave";
import { useForm } from "@/hooks/form";
import { createDraft, getDraft, saveDraft } from "@/server/jobs";
import { searchSkills } from "@/server/skills";

/**
 * One draft, edited two ways at once: by hand in the form, and by chatting with our agent in its
 * card, which opens with the page and carries this job with every message. The recruiter's
 * changes save themselves, and the agent reads the job again before it changes it; the agent's
 * saves flow into the form as they happen, so both work from the same draft. Publish sits in the
 * page's bar.
 *
 * A new job's page (/r/jobs/new) has no job, `jobId` null, until the first save with something
 * in it (see useDraftJob).
 */
export function JobDraft({ jobId: initialId, initial }: { jobId: string | null; initial: Values }) {
	const t = useTranslations();
	const job = useDraftJob({ jobId: initialId, initial });
	const { jobId } = job;
	useDockedJob({ jobId, opens: true });

	const form = useForm({
		schema: JobFormSchema,
		defaults: initial,
		onSubmit: job.save,
	});

	// The agent saved something: take it into every field the recruiter is not editing.
	const { merge } = form;
	useAgentSaves(jobId, (saved) => {
		getDraft(saved).then(merge, (error: unknown) => {
			console.error("could not reload the draft", error);
		});
	});

	useCommand({
		id: "fill-senior-full-stack",
		label: t("commands.fillSeniorFullStack"),
		run: () => fill(form, SENIOR_FULL_STACK),
	});
	useCommand({
		id: "fill-staff-software-engineer",
		label: t("commands.fillStaffSoftwareEngineer"),
		run: () => fill(form, STAFF_SOFTWARE_ENGINEER),
	});

	const status = useFormAutosave({
		dirty: form.dirty.size > 0,
		paused: Object.keys(form.conflicts).length > 0,
		submit: form.submit,
	});

	const title = jobTitle(form.state.role, t("dashboard.untitled"));

	return (
		<>
			<Navbar crumbs={[{ label: t("sidebar.jobs"), href: route("rJobs") }, { label: title }]}>
				<SaveNote status={status} />
				<PublishButton form={form} savedId={job.savedId} />
			</Navbar>
			<JobForm form={form} />
		</>
	);
}

/** Where the draft's autosave stands, beside Publish: quiet until there is something to say. */
function SaveNote({ status }: { status: SaveStatus }) {
	const t = useTranslations("job.form");
	if (status === "idle") return null;
	if (status === "failed")
		return (
			<span role="status" className="text-body-sm text-error">
				{t("saveFailed")}
			</span>
		);
	return (
		<span role="status" className="text-body-sm text-mute">
			{t(status)}
		</span>
	);
}

/** The draft's job, and how the form saves to it. */
type DraftJob = {
	/** The job's id; null on a new job's page until its first save created it. */
	jobId: string | null;
	save(values: Values): Promise<void>;
	/** The id as it stands right after a save, before the page shows it: for Publish. */
	savedId(): string | null;
};

/**
 * The draft's job. A new job's page (`jobId` null) has none until its first save with something
 * in it, which creates the job (createDraft) and moves the page to its address; a save made while
 * it is being created waits for it and writes to the same job. Saving it untouched (Publish
 * before any change) saves nothing, so leaving the page leaves no empty job behind.
 */
function useDraftJob({ jobId, initial }: { jobId: string | null; initial: Values }): DraftJob {
	const [shown, setShown] = useState(jobId);
	// The job's id, or its creation under way; null until the first save starts one.
	const job = useRef<Promise<string> | null>(jobId === null ? null : Promise.resolve(jobId));
	const saved = useRef(jobId);

	async function save(values: Values): Promise<void> {
		if (job.current !== null) return saveDraft(await job.current, values);
		if (isUntouched(values, initial)) return;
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
		showJob(id);
	}

	return { jobId: shown, save, savedId: () => saved.current };
}

/**
 * Moves a new job's page to the job's own address once its first save created it (/r/jobs/new →
 * /r/jobs/<id>), so a reload or a shared link opens the job. The history's own entry is
 * replaced, so the page is not read again and the form keeps what is being typed.
 */
function showJob(jobId: string): void {
	window.history.replaceState(null, "", route("rJob", { id: jobId }));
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

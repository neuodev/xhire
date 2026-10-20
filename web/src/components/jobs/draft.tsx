"use client";

import { route, searchable } from "@xhire/common";
import { skillLabel } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import { useRef } from "react";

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
import { getDraft, saveDraft } from "@/server/jobs";
import { searchSkills } from "@/server/skills";

/**
 * One draft, edited two ways at once: by hand in the form, and by chatting with our agent in its
 * card, which opens with the page and carries this job with every message. The recruiter's
 * changes save themselves, and the agent reads the job again before it changes it; the agent's
 * saves flow into the form as they happen, so both work from the same draft. Publish sits in the
 * page's bar.
 *
 * A new job's draft (`isNew`, /r/jobs/new) is saved nowhere until the first save with something
 * in it, which creates the job; the address then becomes the job's own (see showSaved). Saving it
 * untouched saves nothing, so no empty job is left behind.
 */
export function JobDraft({
	jobId,
	initial,
	isNew,
}: {
	jobId: string;
	initial: Values;
	isNew: boolean;
}) {
	const t = useTranslations();
	useDockedJob({ jobId, opens: true });
	// Whether the job exists: false on a new job's page until a save creates it.
	const created = useRef(!isNew);

	const form = useForm({
		schema: JobFormSchema,
		defaults: initial,
		onSubmit: async (values) => {
			if (!created.current && isUntouched(values, initial)) return;
			await saveDraft(jobId, values);
			created.current = true;
			showSaved(jobId);
		},
	});

	// The agent saved something: take it into every field the recruiter is not editing.
	const { merge } = form;
	useAgentSaves(jobId, () => {
		getDraft(jobId).then(merge, (error: unknown) => {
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
				<PublishButton form={form} jobId={jobId} />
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

/**
 * Moves a new job's page to the job's own address once a save has created it (/r/jobs/new →
 * /r/jobs/<id>), so a reload or a shared link opens the job. The history's own entry is
 * replaced, so the page is not read again and the form keeps what is being typed. Nothing on the
 * job's own page already.
 */
function showSaved(jobId: string): void {
	const address = route("rJob", { id: jobId });
	if (window.location.pathname === address) return;
	window.history.replaceState(null, "", address);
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

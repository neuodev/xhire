"use client";

import { type UseSessionReturn, useSession } from "@livekit/components-react";
import { CHANGED_TOPIC, REFRESH_TOPIC, route, safePromise, searchable } from "@xhire/common";
import { skillLabel } from "@xhire/db/schemas";
import { RoomEvent, TokenSource } from "livekit-client";
import { useTranslations } from "next-intl";
import { useEffect, useMemo } from "react";

import { Assistant } from "@/components/common/assistant";
import { useCommand } from "@/components/dev/commands";
import { type SampleJob, SENIOR_FULL_STACK } from "@/components/dev/samples";
import { JobForm } from "@/components/jobs/form";
import { JobFormSchema, type JobForm as Values } from "@/components/jobs/schema";
import { Navbar } from "@/components/navbar";
import { useForm } from "@/hooks/form";
import { connect, getDraft, saveDraft } from "@/server/jobs";
import { searchSkills } from "@/server/skills";

/**
 * One draft, edited two ways at once: by hand in the form, and by chatting with our agent in
 * the assistant beside it. The agent's saves flow into the form as they happen; the
 * recruiter's saves are announced to the agent, so both work from the same draft.
 */
export function JobDraft({ jobId, initial }: { jobId: string; initial: Values }) {
	const t = useTranslations();
	const session = useJobSession(jobId);

	const form = useForm({
		schema: JobFormSchema,
		defaults: initial,
		onSubmit: async (values) => {
			await saveDraft(jobId, values);
			await announceChange(session);
		},
	});

	// The agent saved something: take it into every field the recruiter is not editing.
	const { merge } = form;
	const { room } = session;
	useEffect(() => {
		function onData(_payload: Uint8Array, _from?: unknown, _kind?: unknown, topic?: string) {
			if (topic !== REFRESH_TOPIC) return;
			getDraft(jobId).then(merge, (error: unknown) => {
				console.error("could not reload the draft", error);
			});
		}
		room.on(RoomEvent.DataReceived, onData);
		return () => {
			room.off(RoomEvent.DataReceived, onData);
		};
	}, [room, jobId, merge]);

	useCommand({
		id: "fill-senior-full-stack",
		label: t("commands.fillSeniorFullStack"),
		run: () => fill(form, SENIOR_FULL_STACK),
	});

	const title = jobTitle(form.state.role, t("dashboard.untitled"));

	return (
		<div className="flex h-full min-h-0 flex-col">
			<Navbar crumbs={[{ label: t("sidebar.jobs"), href: route("rJobs") }, { label: title }]} />
			<div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_24rem]">
				<div className="min-h-0 overflow-y-auto">
					<JobForm form={form} jobId={jobId} />
				</div>
				<div className="min-h-0 border-s border-hairline">
					<Assistant session={session} title={t("job.assistant")} />
				</div>
			</div>
		</div>
	);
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
async function fill(
	form: ReturnType<typeof useForm<typeof JobFormSchema>>,
	sample: SampleJob,
): Promise<void> {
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

/**
 * The draft's LiveKit room, joined for as long as the page is open. Joining dispatches our
 * agent, which the token carries.
 */
function useJobSession(jobId: string): UseSessionReturn {
	const tokenSource = useMemo(() => TokenSource.literal(() => connect(jobId)), [jobId]);
	const session = useSession(tokenSource);

	const { start, end } = session;
	useEffect(() => {
		start({ tracks: { microphone: { enabled: false } } }).catch((error: unknown) => {
			console.error("could not join the job's room", error);
		});
		return () => {
			end();
		};
	}, [start, end]);

	return session;
}

/**
 * Tells the agent the recruiter saved changes, so it re-reads them. Best effort: without the
 * agent in the room there is no one to tell.
 */
async function announceChange(session: UseSessionReturn): Promise<void> {
	await safePromise(
		session.room.localParticipant.publishData(new TextEncoder().encode("changed"), {
			reliable: true,
			topic: CHANGED_TOPIC,
		}),
	);
}

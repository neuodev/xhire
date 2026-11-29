"use client";

import type { JobId } from "@xhire/common";
import { Ban, Check, TriangleAlert } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import {
	type CallState,
	capsOf,
	changesOf,
	fieldsOf,
	jobIdOf,
	jobOf,
	missingOf,
	stateOf,
	toolOf,
	valuesOf,
} from "@/components/agent/calls";
import { useConversation } from "@/components/agent/context";
import { Changes } from "@/components/agent/diff";
import { type Call, waitsForDecision } from "@/components/agent/items";
import { Button } from "@/components/common/button";
import { Skills } from "@/components/jobs/row";

/**
 * A tool call as the recruiter reads it: one line saying, in words, what the agent is doing or
 * did ("Updating Staff Engineer", "Updated Staff Engineer"), never a tool's name or its JSON;
 * under it, what matters of it: the skills it set, a budget's limits, what a draft lacks to be
 * published. A call that waits for the recruiter is a card asking them, with Approve and Decline.
 */
export function ToolCall({ call }: { call: Call }) {
	if (waitsForDecision(call)) return <Ask call={call} />;
	const state = stateOf(call);
	return (
		<li className="flex flex-col gap-1.5 text-body-sm">
			<span className="flex min-w-0 items-center gap-2">
				<StateIcon state={state} />
				<Sentence call={call} form={formOf(call)} />
				<Outcome state={state} />
			</span>
			<Detail call={call} />
		</li>
	);
}

/**
 * A call's sentence, in one of its forms:
 *   doing    while it runs              "Updating Staff Engineer"
 *   done     once it ran                "Updated Staff Engineer"
 *   do       refused or failed          "Publish Staff Engineer", then why it did not
 *   ask      waiting for the recruiter  "Publish Staff Engineer?"
 *   unready  a draft publish-job found incomplete
 *   matches  a place set-location found several of, for the agent to ask which
 */
type Form = "doing" | "done" | "do" | "ask" | "unready" | "matches";

/** The form a call's sentence takes now. */
function formOf(call: Call): Form {
	const state = stateOf(call);
	if (state === "running") return "doing";
	if (state === "refused" || state === "failed") return "do";
	if (missingOf(call).length > 0) return "unready";
	if (toolOf(call) === "set-location" && jobOf(call) === null) return "matches";
	return "done";
}

/** A call waiting for the recruiter: what it would do and what that means, then the choice. */
function Ask({ call }: { call: Call }) {
	const t = useTranslations("agent");
	const { session } = useConversation();
	return (
		<li className="flex flex-col gap-3 rounded-md border border-hairline bg-canvas-elevated p-4">
			<span className="text-label-sm">
				<Sentence call={call} form="ask" />
			</span>
			<p className="text-body-sm text-body">{t(`consequences.${toolOf(call)}`)}</p>
			<Detail call={call} />
			<span className="flex gap-2">
				<Button track="approve-agent-call" onClick={() => void session.decide(call.callId, true)}>
					{t("approve")}
				</Button>
				<Button
					variant="secondary"
					track="refuse-agent-call"
					onClick={() => void session.decide(call.callId, false)}
				>
					{t("refuse")}
				</Button>
			</span>
		</li>
	);
}

/**
 * The call's sentence, what it is about (a job, an applicant) set apart in ink: "Updated
 * <b>Staff Engineer</b>". A count goes in twice: as `count`, which picks the plural, and as
 * `shown`, written with Western digits as every number we show.
 */
function Sentence({ call, form }: { call: Call; form: Form }) {
	const t = useTranslations("agent.tools");
	const format = useFormatter();
	const role = useJobTitle(jobIdOf(call));
	const { count, place, name, kind } = valuesOf(call);
	const values: Record<string, string | number> = { role };
	if (count !== null) values.count = count;
	if (count !== null) values.shown = format.number(count, { numberingSystem: "latn" });
	if (place !== null) values.place = place;
	if (name !== null) values.name = name;
	if (kind !== null) values.kind = kind;
	return (
		<span dir="auto" className="min-w-0 truncate text-body">
			{t.rich(`${toolOf(call)}.${form}`, {
				...values,
				b: (chunks: ReactNode) => <bdi className="text-ink">{chunks}</bdi>,
			})}
		</span>
	);
}

/**
 * The title of the job a call is about, as the conversation last knew it: an untitled draft
 * says so, and a job the conversation has not seen is "a job".
 */
function useJobTitle(jobId: JobId | null): string {
	const t = useTranslations();
	const { titles } = useConversation();
	if (jobId === null) return t("agent.someJob");
	const title = titles.get(jobId);
	if (title === undefined) return t("agent.someJob");
	if (title === null) return t("dashboard.untitled");
	return title;
}

/**
 * Where the call stands at a glance: a soft pulse while it runs, a tick once done, a stop sign
 * when refused, a warning when it failed. The sentence says it in words.
 */
function StateIcon({ state }: { state: CallState }) {
	if (state === "running")
		return (
			<span aria-hidden className="flex size-4 shrink-0 items-center justify-center">
				<span className="size-1.5 animate-pulse rounded-full bg-mute" />
			</span>
		);
	if (state === "refused") return <Ban className="size-4 shrink-0 text-mute" aria-hidden />;
	if (state === "failed")
		return <TriangleAlert className="size-4 shrink-0 text-error" aria-hidden />;
	return <Check className="size-4 shrink-0 text-mute" aria-hidden />;
}

/** Why a call came to nothing, after its sentence: the recruiter declined it, or it failed. */
function Outcome({ state }: { state: CallState }) {
	const t = useTranslations("agent");
	if (state === "refused") return <span className="shrink-0 text-mute">{t("declined")}</span>;
	if (state === "failed") return <span className="shrink-0 text-error">{t("failed")}</span>;
	return null;
}

/**
 * What matters of a call beyond its sentence, under it; nothing for most. An edit to text (a
 * job's, an assessment's, a question's) shows what it changed, line by line.
 */
function Detail({ call }: { call: Call }) {
	const tool = toolOf(call);
	if (tool === "set-budget") return <Caps call={call} />;
	if (stateOf(call) !== "done") return null;
	if (tool === "set-skills") return <SkillsSet call={call} />;
	if (tool === "update-job") return <JobUpdated call={call} />;
	if (tool === "edit-assessment" || tool === "edit-question")
		return <Changes changes={changesOf(call)} />;
	if (tool === "publish-job") return <Missing call={call} />;
	return null;
}

/** What update-job saved: the fields, as the form names them, then what changed in its text. */
function JobUpdated({ call }: { call: Call }) {
	return (
		<>
			<FieldsSaved call={call} />
			<Changes changes={changesOf(call)} />
		</>
	);
}

/** The skills set-skills saved, with their logos. */
function SkillsSet({ call }: { call: Call }) {
	const job = jobOf(call);
	if (job === null) return null;
	return (
		<span className="ps-6">
			<Skills skills={job.skills} />
		</span>
	);
}

/** The fields update-job saved, as the job form names them: "Role · Seniority". */
function FieldsSaved({ call }: { call: Call }) {
	const t = useTranslations("job.form");
	const fields = fieldsOf(call);
	if (fields.length === 0) return null;
	return <span className="ps-6 text-mute">{fields.map((field) => t(field)).join(" · ")}</span>;
}

/** The limits set-budget sets, stage by stage: "Assessment: 15", "Screening interview: no limit". */
function Caps({ call }: { call: Call }) {
	const t = useTranslations();
	const format = useFormatter();
	const caps = capsOf(call);
	if (caps.length === 0) return null;
	return (
		<ul className="flex flex-col gap-0.5 ps-6 text-mute">
			{caps.map(({ stage, cap }) => (
				<CapLine
					key={stage}
					stage={t(`billing.stages.${stage}`)}
					cap={cap === null ? t("agent.noLimit") : format.number(cap, { numberingSystem: "latn" })}
				/>
			))}
		</ul>
	);
}

function CapLine({ stage, cap }: { stage: string; cap: string }) {
	return (
		<li>
			{stage}: <span className="text-ink">{cap}</span>
		</li>
	);
}

/** What a draft still lacked when the agent tried to publish it. */
function Missing({ call }: { call: Call }) {
	const t = useTranslations();
	const missing = missingOf(call);
	if (missing.length === 0) return null;
	const fields = missing.map((field) => t(`job.form.${field}`)).join(" · ");
	return <span className="ps-6 text-mute">{t("agent.missing", { fields })}</span>;
}

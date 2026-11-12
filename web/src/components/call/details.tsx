"use client";

/**
 * The selected test call, in the pane beside the list (calls.tsx), as Linear's inbox opens an item
 * beside its list: its name and Delete in its header; its video, playing here once built, or, until
 * then, the step it is on; what it talked through; and the steps each part of the system marked on
 * its row (schemas/playground.ts) with what each took, and why its render failed. The pane reads its
 * call again every few seconds until it settles (useFollowedCall), telling the list each new read.
 *
 *   claude-haiku-5-5 · Nov 12, 18:47                                    [🗑]
 *   ╭──────────────────────────────────────────────────────────────────────╮
 *   │                          ▶ the call's video                          │
 *   ╰──────────────────────────────────────────────────────────────────────╯
 *   Voice      google/gemini-3.5-transcribe-live • claude-haiku-5-5 • …
 *   Language   Arabic
 *   ✓ Container          voice-agent-0
 *   ✓ Assistant joined   after 5 s
 *   …
 */

import {
	type Duration,
	msOf,
	type PlaygroundCallId,
	route,
	safe,
	type VoiceSetup,
} from "@xhire/common";
import type { PlaygroundCall } from "@xhire/db/schemas";
import { CircleX } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { DeleteCall } from "@/components/call/delete";
import { buildSteps, isSettled, readCurrentStep, type Step } from "@/components/call/steps";
import { VideoPlayer } from "@/components/common/player";
import { Shimmer } from "@/components/common/shimmer";
import { StatusIcon } from "@/components/common/status";
import { describeSetup } from "@/components/dev/setup";

/** How often the pane reads its call again while it waits on a step. */
const POLL: Duration = "2s";

/**
 * The call as it stands: read again every POLL until it is settled (isSettled), each new read told
 * to `onRead` (the list's row follows it); a read that fails, or finds nothing, keeps what it had.
 * `read` is readPlaygroundCall (server/playground.ts).
 */
function useFollowedCall({
	initial,
	read,
	onRead,
}: {
	initial: PlaygroundCall;
	read(id: PlaygroundCallId): Promise<PlaygroundCall | null>;
	onRead(call: PlaygroundCall): void;
}): PlaygroundCall {
	const [call, setCall] = useState(initial);
	const settled = isSettled(call);

	/** Reads the call again while it is not settled. */
	useEffect(() => {
		if (settled) return;
		const timer = setInterval(async () => {
			const fresh = await safe(read(call.id));
			if (fresh.errored()) return;
			const found = fresh.unwrap();
			if (found === null) return;
			setCall(found);
			onRead(found);
		}, msOf(POLL));
		return () => clearInterval(timer);
	}, [settled, read, onRead, call.id]);

	return call;
}

/**
 * The selected call's pane. Key it by the call, so selecting another starts it afresh. `remove`
 * deletes it (deletePlaygroundCall), `removed` runs once it is gone; `read` and `onRead` follow it.
 */
export function CallPane({
	initial,
	read,
	onRead,
	remove,
	removed,
}: {
	initial: PlaygroundCall;
	read(id: PlaygroundCallId): Promise<PlaygroundCall | null>;
	onRead(call: PlaygroundCall): void;
	remove(id: PlaygroundCallId): Promise<void>;
	removed(): void;
}) {
	const t = useTranslations("admin.playground.call");
	const format = useFormatter();
	const call = useFollowedCall({ initial, read, onRead });
	return (
		<section aria-label={t("title")} className="flex min-h-0 min-w-0 flex-1 flex-col">
			<header className="flex h-11 shrink-0 items-center gap-3 border-b-[0.5px] border-panel-edge px-6">
				<h2 className="min-w-0 truncate text-ui-label text-ink">
					<bdi>{nameSetup(call.voice)}</bdi>
				</h2>
				<span className="shrink-0 text-body-sm text-mute">
					{format.dateTime(call.createdAt, {
						dateStyle: "medium",
						timeStyle: "short",
						numberingSystem: "latn",
					})}
				</span>
				<span className="ms-auto">
					<DeleteCall remove={() => remove(call.id)} done={removed} />
				</span>
			</header>
			<div className="min-h-0 flex-1 overflow-y-auto">
				<div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6 pb-8">
					<Screen call={call} />
					<Facts call={call} />
					<Steps call={call} />
				</div>
			</div>
		</section>
	);
}

/**
 * The top of the pane: the call's video, playing here, once built; until then, a frame of its size
 * saying the step it is on, or the step that failed.
 */
function Screen({ call }: { call: PlaygroundCall }) {
	const t = useTranslations("admin.playground.call");
	if (call.video !== null)
		return (
			<figure aria-label={t("video")} className="aspect-video w-full">
				<VideoPlayer
					key={call.id}
					src={route("adminCallVideo", { id: call.id })}
					download={`test-call-${call.id}.mp4`}
				/>
			</figure>
		);
	const step = readCurrentStep(call);
	return (
		<div className="flex aspect-video w-full items-center justify-center gap-2.5 rounded-lg bg-card text-body-md shadow-card">
			<StepIcon step={step} />
			<StepLabel step={step} />
		</div>
	);
}

/** What the call talked through, its language and the container it sat on, as Linear's properties. */
function Facts({ call }: { call: PlaygroundCall }) {
	const t = useTranslations("admin.playground.call");
	return (
		<dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-4 gap-y-2 text-body-sm">
			<dt className="text-mute">{t("voice")}</dt>
			<dd className="min-w-0 truncate text-body">
				<bdi dir="ltr">{describeSetup(call.voice)}</bdi>
			</dd>
			<dt className="text-mute">{t("language")}</dt>
			<dd className="text-body">{t(`languages.${call.locale}`)}</dd>
			<dt className="text-mute">{t("steps.names.container")}</dt>
			<dd className="text-body">
				<Container container={call.container} />
			</dd>
		</dl>
	);
}

/** The call's steps, each with what it took, then why its render failed. */
function Steps({ call }: { call: PlaygroundCall }) {
	const t = useTranslations("admin.playground.call");
	return (
		<section className="flex flex-col gap-2">
			<h3 className="text-label-sm text-body">{t("progress")}</h3>
			<ol className="flex flex-col gap-2">
				{buildSteps(call).map((step) => (
					<StepItem key={step.name} step={step} />
				))}
			</ol>
			<Failure failure={call.failure} />
		</section>
	);
}

/** One step: its icon and name (shimmering while under way) at the start, what it took at the end. */
function StepItem({ step }: { step: Step }) {
	const t = useTranslations("admin.playground.call.steps");
	return (
		<li className="flex items-center gap-2.5 text-body-sm">
			<StepIcon step={step} />
			<StepName step={step} />
			<span className="ms-auto text-mute">
				<StepTook step={step} />
			</span>
			<span className="sr-only">{t(`statuses.${step.status}`)}</span>
		</li>
	);
}

/** A step's icon: its status's, or a red cross for the step that failed. */
export function StepIcon({ step }: { step: Step }) {
	if (step.status === "failed") return <CircleX className="size-3.5 text-error" aria-hidden />;
	return <StatusIcon status={step.status} />;
}

/** A step's name: as a verb under way, shimmering, while it is; as done otherwise. */
function StepName({ step }: { step: Step }) {
	const t = useTranslations("admin.playground.call.steps");
	if (step.status === "in-progress") return <Shimmer>{t(`waiting.${step.name}`)}</Shimmer>;
	if (step.status === "todo") return <span className="text-mute">{t(`names.${step.name}`)}</span>;
	return <span className="text-ink">{t(`names.${step.name}`)}</span>;
}

/**
 * What a step took, after the one before it; nothing for the first, or a step not reached.
 *   joined 12 s after the call was made → "after 12 s"
 */
function StepTook({ step }: { step: Step }) {
	const t = useTranslations("admin.playground.call.steps");
	if (step.seconds === null) return null;
	return t("after", { seconds: step.seconds });
}

/** What the call is on, in words: the step under way, the one that failed, or the last done. */
export function StepLabel({ step }: { step: Step }) {
	const t = useTranslations("admin.playground.call.steps");
	if (step.status === "in-progress") return <>{t(`waiting.${step.name}`)}</>;
	if (step.status === "failed") return <>{t("failedStep", { step: t(`names.${step.name}`) })}</>;
	return <>{t(`names.${step.name}`)}</>;
}

/** The container the call sat on, or the local agent in development. */
export function Container({ container }: { container: PlaygroundCall["container"] }) {
	const t = useTranslations("admin.playground.call.steps");
	if (container === null) return <>{t("local")}</>;
	return <bdi>{container}</bdi>;
}

/**
 * What a call is named by: the model that thinks, the one that sets a call apart, as the
 * pipeline's speech-to-text and voice rarely change; a live model and its voice otherwise.
 *   the default pipeline        → "claude-haiku-5-5"
 *   OpenAI's Live, voice cinder → "gpt-live-1 • cinder"
 */
export function nameSetup(voice: VoiceSetup): string {
	if (voice.kind === "pipeline") return voice.llm;
	return describeSetup(voice);
}

/** Why the render failed, as the engine said it; nothing unless it did. */
function Failure({ failure }: { failure: string | null }) {
	const t = useTranslations("admin.playground.call");
	if (failure === null) return null;
	return (
		<p role="alert" className="text-body-sm text-error">
			{t("failure", { failure })}
		</p>
	);
}

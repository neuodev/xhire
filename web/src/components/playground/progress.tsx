"use client";

/**
 * A playground test call's steps, as the page follows it after the call (?call=<id>): each part of
 * the system marks its step on the call's row (schemas/playground.ts), which the page reads again
 * every few seconds until the video is built or its render failed; then the video plays.
 *
 *   Test call · claude-haiku-5-5 · Arabic
 *   ✓ Container          voice-agent-0
 *   ✓ Assistant joined   after 12 s
 *   ✓ Call ended         after 184 s
 *   ◐ Saving the recording…
 *   ○ Video rendered
 *   (New test call)
 */

import { type Duration, msOf, type PlaygroundCallId, route, safe } from "@xhire/common";
import type { PlaygroundCall } from "@xhire/db/schemas";
import { CircleX } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { ButtonLink } from "@/components/common/button";
import { Shimmer } from "@/components/common/shimmer";
import { StatusIcon } from "@/components/common/status";
import { describeSetup } from "@/components/dev/setup";
import { buildSteps, isSettled, type Step } from "@/components/playground/steps";

/** How often the page reads the call again while it waits on a step. */
const POLL: Duration = "2s";

/**
 * The call's steps and, once built, its video. `read` is readPlaygroundCall (server/playground.ts),
 * from the page, so a story can hand it its own.
 */
export function PlaygroundProgress({
	call: initial,
	read,
}: {
	call: PlaygroundCall;
	read: (id: PlaygroundCallId) => Promise<PlaygroundCall | null>;
}) {
	const t = useTranslations("admin.playground.call");
	const call = useFollowedCall(initial, read);
	return (
		<section className="mx-auto flex w-full max-w-xl flex-col gap-6 px-6 py-10">
			<header className="flex flex-col gap-2">
				<h1 className="text-title text-ink">{t("title")}</h1>
				<p className="text-body-sm text-mute" dir="ltr">
					{describeSetup(call.voice)}
				</p>
			</header>
			<ol className="flex flex-col gap-3">
				{buildSteps(call).map((step) => (
					<StepItem key={step.name} step={step} call={call} />
				))}
			</ol>
			<Failure failure={call.failure} />
			<Video call={call} />
			<ButtonLink
				href={route("adminPlaygroundCall")}
				variant="secondary"
				track="new-playground-call"
				className="self-start"
			>
				{t("again")}
			</ButtonLink>
		</section>
	);
}

/**
 * The call as it stands, read again every POLL until it is settled (isSettled), then left as it is;
 * a read that fails, or finds nothing, keeps what the page had.
 */
function useFollowedCall(
	initial: PlaygroundCall,
	read: (id: PlaygroundCallId) => Promise<PlaygroundCall | null>,
): PlaygroundCall {
	const [call, setCall] = useState(initial);
	const settled = isSettled(call);

	/** Reads the call again while it is not settled. */
	useEffect(() => {
		if (settled) return;
		const timer = setInterval(async () => {
			const fresh = await safe(read(call.id));
			if (fresh.errored()) return;
			const found = fresh.unwrap();
			if (found !== null) setCall(found);
		}, msOf(POLL));
		return () => clearInterval(timer);
	}, [settled, read, call.id]);

	return call;
}

/** One step: its icon, its name (shimmering while under way), and what it took. */
function StepItem({ step, call }: { step: Step; call: PlaygroundCall }) {
	const t = useTranslations("admin.playground.call.steps");
	return (
		<li className="flex items-center gap-3 text-body-md">
			<StepIcon step={step} />
			<StepName step={step} />
			<span className="ms-auto text-body-sm text-mute">
				<StepDetail step={step} call={call} />
			</span>
			<span className="sr-only">{t(`statuses.${step.status}`)}</span>
		</li>
	);
}

/** A step's icon: its status's, or a red cross for the step that failed. */
function StepIcon({ step }: { step: Step }) {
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
 * What a step took, or, for the container, which one the call sat on: its id, or this machine's
 * agent under `next dev`; nothing for a step not reached.
 *   joined 12 s after the call was made → "after 12 s"
 */
function StepDetail({ step, call }: { step: Step; call: PlaygroundCall }) {
	const t = useTranslations("admin.playground.call.steps");
	if (step.name === "container" && call.container === null) return t("local");
	if (step.name === "container") return <span dir="ltr">{call.container}</span>;
	if (step.seconds === null) return null;
	return t("after", { seconds: step.seconds });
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

/** The call's final video, once built, from its route (adminPlaygroundVideo); nothing before. */
function Video({ call }: { call: PlaygroundCall }) {
	const t = useTranslations("admin.playground.call");
	if (call.video === null) return null;
	return (
		// biome-ignore lint/a11y/useMediaCaption: a test call's recording has no captions to give.
		<video
			controls
			aria-label={t("video")}
			src={route("adminPlaygroundVideo", { id: call.id })}
			className="w-full rounded-lg border border-hairline bg-canvas-elevated"
		/>
	);
}

"use client";

/**
 * A playground test call's steps, as its page follows it after the call (…/call/<id>/steps): each part of
 * the system marks its step on the call's row (schemas/playground.ts), which the page reads again
 * every few seconds until the video is built or its render failed; then the video plays. Laid out
 * as Linear's settings (settings.tsx), "New test call" at the navbar's end.
 *
 *   Test call                                                    (New test call)
 *   Test call
 *   Call
 *   ╭ Voice              google/gemini-3.5-transcribe-live • claude-haiku-5-5 • … ╮
 *   ╰ Language                                                          Arabic ╯
 *   Steps
 *   ╭ ✓ Container                                          voice-agent-0 ╮
 *   │ ✓ Assistant joined                                      after 12 s │
 *   │ ✓ Call ended                                           after 184 s │
 *   │ ◐ Saving the recording…                                            │
 *   ╰ ○ Video rendered                                                   ╯
 *   Video
 *   ╭ ▶ ───────────────────────────────────────────────────────────────── ╮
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
import { SettingRow, Settings, SettingsCard, SettingsSection } from "@/components/settings";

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
		<Settings
			title={t("title")}
			actions={
				<ButtonLink
					href={route("adminPlaygroundCall")}
					variant="secondary"
					track="new-playground-call"
				>
					{t("again")}
				</ButtonLink>
			}
		>
			<Failure failure={call.failure} />
			<SettingsSection title={t("call")}>
				<SettingRow label={t("voice")}>
					<span dir="ltr" className="min-w-0 truncate text-body-sm text-mute">
						{describeSetup(call.voice)}
					</span>
				</SettingRow>
				<SettingRow label={t("language")}>
					<span className="text-body-sm text-mute">{t(`languages.${call.locale}`)}</span>
				</SettingRow>
			</SettingsSection>
			<SettingsSection title={t("progress")}>
				{buildSteps(call).map((step) => (
					<StepItem key={step.name} step={step} call={call} />
				))}
			</SettingsSection>
			<Video call={call} />
		</Settings>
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

/**
 * One step as a row of the card, at a settings row's height (settings.tsx): its icon and name
 * (shimmering while under way) at the start, what it took at the end.
 */
function StepItem({ step, call }: { step: Step; call: PlaygroundCall }) {
	const t = useTranslations("admin.playground.call.steps");
	return (
		<li className="flex min-h-12 items-center gap-3 px-4 py-3 text-ui-label">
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
		<p role="alert" className="text-body-md text-error">
			{t("failure", { failure })}
		</p>
	);
}

/**
 * The call's final video, once built, from its route (adminPlaygroundVideo), filling a card of its
 * own under its heading; nothing before.
 */
function Video({ call }: { call: PlaygroundCall }) {
	const t = useTranslations("admin.playground.call");
	if (call.video === null) return null;
	return (
		<SettingsCard title={t("recording")}>
			<Player id={call.id} label={t("video")} />
		</SettingsCard>
	);
}

/** The video's player, edge to edge in its card, 16:9 until it loads. */
function Player({ id, label }: { id: PlaygroundCallId; label: string }) {
	return (
		// biome-ignore lint/a11y/useMediaCaption: a test call's recording has no captions to give.
		<video
			controls
			aria-label={label}
			src={route("adminPlaygroundVideo", { id })}
			className="block aspect-video w-full bg-canvas"
		/>
	);
}

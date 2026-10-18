"use client";

import { SessionProvider, type UseSessionReturn, useSession } from "@livekit/components-react";
import { type CallTask, type InterviewProgress, safePromise } from "@xhire/common";
import {
	Room as LiveKitRoom,
	MediaDeviceFailure,
	type RoomOptions,
	TokenSource,
} from "livekit-client";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { track } from "@/analytics/client";
import { Room } from "@/components/call/room";
import { Button, ButtonLink } from "@/components/common/button";
import type { Connection } from "@/server/livekit";

/**
 * How a call ends: the agent finished the interview, the user left, it dropped, or the agent
 * never joined.
 */
export type Ending = "finished" | "left" | "failed" | "unavailable";

/** Where the call is: before joining, in it, or out of it, and why. */
type Stage = "lobby" | "in-call" | "denied" | Ending;

/** Milliseconds in a second. */
const MS_PER_SECOND = 1000;

/** A mono mic without the noise filters and DTX, which clip the start of sentences. */
const ROOM_OPTIONS = {
	audioCaptureDefaults: { channelCount: 1, noiseSuppression: false, voiceIsolation: false },
	publishDefaults: { dtx: false },
} satisfies RoomOptions;

/**
 * A voice call with our agent, laid out like a meeting. `connect` is the server action that
 * opens it, the task decided there (server/calls.ts); the call only reports the task to
 * analytics. An interview's call shows its topics as the agent moves through them, from
 * `progress` as the page read it (null for a call that is no interview), and once the agent
 * finishes it, the way `back` to the application.
 */
export function Call({
	task,
	connect,
	title,
	progress,
	back,
}: {
	task: CallTask;
	connect: () => Promise<Connection>;
	title: string;
	progress: InterviewProgress | null;
	back: string;
}) {
	// Made once: a server re-render (e.g. a theme switch) passes a new `connect`, which must not
	// start a new session and end the call.
	const [tokenSource] = useState(() => TokenSource.literal(() => connect()));
	const [room] = useState(() => new LiveKitRoom(ROOM_OPTIONS));
	const session = useSession(tokenSource, { room });
	const [stage, setStage] = useState<Stage>("lobby");
	const joinedAt = useRef(0);

	// Leaving the page by a link or the back button ends the call too; LiveKit itself handles a
	// reload or a closed tab.
	const { end: endSession } = session;
	useEffect(() => () => void endSession(), [endSession]);

	// Shows the call at once: start() resolves only when the agent is ready.
	async function join() {
		setStage("in-call");
		joinedAt.current = Date.now();
		const joined = await safePromise(
			session.start({ tracks: { microphone: { enabled: true }, camera: { enabled: true } } }),
		);
		const error = joined.error();
		if (error === undefined) return track("call-joined", { task });
		await session.end();
		const denied = MediaDeviceFailure.getFailure(error) !== undefined;
		track("call-failed", { task, reason: denied ? "denied" : "unreachable" });
		setStage(denied ? "denied" : "failed");
	}

	// Leaves the room screen first, so closing the connection does not read as a drop.
	async function end(ending: Ending) {
		setStage(ending);
		trackEnding(ending);
		await session.end();
	}

	/** Reports how the call ended: finished or left, with its length, or why it failed. */
	function trackEnding(ending: Ending) {
		const seconds = Math.round((Date.now() - joinedAt.current) / MS_PER_SECOND);
		if (ending === "finished") return track("call-finished", { task, seconds });
		if (ending === "left") return track("call-left", { task, seconds });
		track("call-failed", { task, reason: ending === "failed" ? "dropped" : ending });
	}

	return (
		<div className="flex h-dvh flex-col bg-canvas text-ink scheme-dark">
			<Screen
				stage={stage}
				session={session}
				title={title}
				progress={progress}
				back={back}
				join={join}
				end={end}
			/>
		</div>
	);
}

/** The screen for the call's stage. */
function Screen({
	stage,
	session,
	title,
	progress,
	back,
	join,
	end,
}: {
	stage: Stage;
	session: UseSessionReturn;
	title: string;
	progress: InterviewProgress | null;
	back: string;
	join: () => Promise<void>;
	end: (ending: Ending) => Promise<void>;
}) {
	const t = useTranslations("call");
	if (stage === "in-call")
		return (
			<SessionProvider session={session}>
				<Room title={title} end={end} progress={progress} />
			</SessionProvider>
		);
	if (stage === "finished") return <Finished back={back} />;
	if (stage === "left") return <Notice message={t("left")} action={t("rejoin")} onAction={join} />;
	if (stage === "lobby") return <Lobby title={title} join={join} />;
	return <Notice message={t(stage)} action={t("retry")} onAction={join} />;
}

/**
 * The call's title, the notice that the call is recorded (agents/src/recording.ts), which the
 * candidate reads before they join, and the button that joins it.
 */
function Lobby({ title, join }: { title: string; join: () => void }) {
	const t = useTranslations("call");
	return (
		<Centered>
			<h1 className="text-heading-md text-ink">{title}</h1>
			<p className="max-w-sm text-body-md text-body">{t("recorded")}</p>
			<Button size="lg" track="join-call" onClick={join}>
				{t("join")}
			</Button>
		</Centered>
	);
}

/** The agent finished the interview: that it is over, and the way back to the application. */
function Finished({ back }: { back: string }) {
	const t = useTranslations("call");
	return (
		<Centered>
			<p role="status" className="max-w-sm text-body-lg text-body">
				{t("finished")}
			</p>
			<ButtonLink href={back} size="lg" variant="secondary" track="back-to-application">
				{t("backToApplication")}
			</ButtonLink>
		</Centered>
	);
}

/** Why the user is out of the call, and the button that joins again. */
function Notice({
	message,
	action,
	onAction,
}: {
	message: string;
	action: string;
	onAction: () => void;
}) {
	return (
		<Centered>
			<p role="status" className="max-w-sm text-body-lg text-body">
				{message}
			</p>
			<Button size="lg" variant="secondary" track="rejoin-call" onClick={onAction}>
				{action}
			</Button>
		</Centered>
	);
}

/** A screen's content, centred: the lobby, a notice, or a call that cannot be held (closed.tsx). */
export function Centered({ children }: { children: ReactNode }) {
	return (
		<main className="flex flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
			{children}
		</main>
	);
}

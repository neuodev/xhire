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
import { MICROPHONE } from "@/components/call/devices";
import { Lobby } from "@/components/call/lobby";
import { Room } from "@/components/call/room";
import { Button, ButtonLink } from "@/components/common/button";
import type { Connection } from "@/server/livekit";

/**
 * How a call ends: the agent finished the interview, the user left, it dropped, the agent never
 * joined, or the camera stayed off.
 */
export type Ending = "finished" | "left" | "failed" | "unavailable" | "paused";

/** Where the call is: before joining, in it, or out of it, and why. */
type Stage = "lobby" | "in-call" | Ending;

/** Milliseconds in a second. */
const MS_PER_SECOND = 1000;

/** The lobby's mic settings, sent without DTX, which also clips the start of sentences. */
const ROOM_OPTIONS = {
	audioCaptureDefaults: MICROPHONE,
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
	useDarkPage();

	// Leaving the page by a link or the back button ends the call too; LiveKit itself handles a
	// reload or a closed tab.
	const { end: endSession } = session;
	useEffect(() => () => void endSession(), [endSession]);

	// Shows the call at once: start() resolves only when the agent is ready. A device that fails
	// sends the candidate back to the lobby, which says why.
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
		setStage(denied ? "lobby" : "failed");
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
		<div data-theme="dark" className="flex h-dvh flex-col bg-canvas text-ink">
			<Screen
				stage={stage}
				session={session}
				task={task}
				title={title}
				progress={progress}
				back={back}
				join={join}
				end={end}
				rejoin={() => setStage("lobby")}
			/>
		</div>
	);
}

/**
 * The call is always dark: its own data-theme from the first paint, and the page's while it is
 * open, so menus and dialogs portaled to <body> are dark too. The page's theme comes back after.
 */
function useDarkPage(): void {
	useEffect(() => {
		const root = document.documentElement;
		const theme = root.dataset.theme;
		root.dataset.theme = "dark";
		return () => {
			if (theme === undefined) root.removeAttribute("data-theme");
			else root.dataset.theme = theme;
		};
	}, []);
}

/** The screen for the call's stage. Rejoining goes through the lobby, so the devices are checked again. */
function Screen({
	stage,
	session,
	task,
	title,
	progress,
	back,
	join,
	end,
	rejoin,
}: {
	stage: Stage;
	session: UseSessionReturn;
	task: CallTask;
	title: string;
	progress: InterviewProgress | null;
	back: string;
	join: () => Promise<void>;
	end: (ending: Ending) => Promise<void>;
	rejoin: () => void;
}) {
	const t = useTranslations("call");
	if (stage === "in-call")
		return (
			<SessionProvider session={session}>
				<Room title={title} end={end} progress={progress} />
			</SessionProvider>
		);
	if (stage === "finished") return <Finished back={back} />;
	if (stage === "left" || stage === "paused")
		return <Notice message={t(stage)} action={t("rejoin")} onAction={rejoin} />;
	if (stage === "lobby") return <Lobby title={title} task={task} room={session.room} join={join} />;
	return <Notice message={t(stage)} action={t("retry")} onAction={join} />;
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

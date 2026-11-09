"use client";

import { SessionProvider, type UseSessionReturn, useSession } from "@livekit/components-react";
import {
	type CallTask,
	type InterviewProgress,
	safe,
	type VoiceOption,
	type VoiceSetup,
} from "@xhire/common";
import { Room as LiveKitRoom, type RoomOptions } from "livekit-client";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { track } from "@/analytics/client";
import { MICROPHONE, type Tracks } from "@/components/call/devices";
import { Lobby } from "@/components/call/lobby";
import { type Panel, Room } from "@/components/call/room";
import { joinTokens } from "@/components/call/tokens";
import { Button, ButtonLink } from "@/components/common/button";
import { VoiceCommands } from "@/components/dev/voice";
import { useLatest } from "@/hooks/latest";
import { useVoiceSetup } from "@/hooks/setup";
import type { JoinAnswer } from "@/server/calls";

/**
 * How a call ends: the agent finished the interview, the user left, it dropped, the agent never
 * joined, or the camera stayed off.
 */
export type Ending = "finished" | "left" | "failed" | "unavailable" | "paused";

/** Where the call is: before joining, in it, or out of it, and why. */
type Stage = "lobby" | "in-call" | "filled" | Ending;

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
 * finishes it, the way `back` to the application, where leaving the call takes the user too.
 * `userAgent` is the request's. `panel` lays the call out as the technical interview's panes
 * (null for none). `topics` is false once its topics no longer apply: the technical interview's
 * are its assessment review's, which mean nothing during the coding question after it.
 */
export function Call({
	task,
	connect,
	title,
	progress,
	topics = true,
	back,
	userAgent,
	panel,
}: {
	task: CallTask;
	connect: (voice: VoiceSetup) => Promise<JoinAnswer>;
	title: string;
	progress: InterviewProgress | null;
	topics?: boolean;
	back: string;
	userAgent: string | null;
	panel: Panel | null;
}) {
	/** What the call talks through: the default, unless development's palette picks another. */
	const [voice, setVoice] = useVoiceSetup();
	const voiceNow = useLatest(voice);
	/** Whether the join was refused for want of a seat, which the failed join below then shows. */
	const filled = useRef(false);
	// Made once: a server re-render (e.g. a theme switch) passes a new `connect`, which must not
	// start a new session and end the call. It reads the voice when it joins, not when it was made.
	const [tokens] = useState(() =>
		joinTokens(async () => {
			const answer = await connect(voiceNow.current.setup);
			if (answer !== "filled") return answer;
			filled.current = true;
			throw new Error("No seat is left in this round");
		}),
	);
	const [room] = useState(() => new LiveKitRoom(ROOM_OPTIONS));
	const session = useSession(tokens.source, { room });
	const [stage, setStage] = useState<Stage>("lobby");
	const joinedAt = useRef(0);
	const router = useRouter();

	// Leaving the page by a link or the back button ends the call too; LiveKit itself handles a
	// reload or a closed tab.
	const { end: endSession } = session;
	useEffect(() => () => void endSession(), [endSession]);

	// Shows the call at once: start() resolves only when the agent is ready. The lobby's tracks
	// publish once the room connects; a failed join stops them, since only published ones stop
	// with the room.
	async function join({ camera, microphone }: Tracks) {
		setStage("in-call");
		joinedAt.current = Date.now();
		const { localParticipant } = session.room;
		tokens.arm();
		const joined = await safe(
			Promise.all([
				session.start({ tracks: {} }),
				localParticipant.publishTrack(microphone),
				localParticipant.publishTrack(camera),
			]),
		);
		if (joined.succeeded()) return track("call-joined", { task });
		tokens.disarm();
		await session.end();
		camera.stop();
		microphone.stop();
		const refused = filled.current;
		track("call-failed", { task, reason: refused ? "filled" : "unreachable" });
		setStage(refused ? "filled" : "failed");
	}

	// Leaves the room screen first, so closing the connection does not read as a drop.
	async function end(ending: Ending) {
		setStage(ending);
		trackEnding(ending);
		await session.end();
	}

	/**
	 * The user leaves the call, once they confirmed it (controls.tsx): to the application's page,
	 * whose arrival ends the call as this page unmounts (the effect above), so the room stays on
	 * screen until then, and closing its connection never reads as a drop.
	 */
	function leave() {
		trackEnding("left");
		router.push(back);
	}

	/** Reports how the call ended: finished or left, with its length, or why it failed. */
	function trackEnding(ending: Ending) {
		const seconds = Math.round((Date.now() - joinedAt.current) / MS_PER_SECOND);
		if (ending === "finished") return track("call-finished", { task, seconds });
		if (ending === "left") return track("call-left", { task, seconds });
		track("call-failed", { task, reason: ending === "failed" ? "dropped" : ending });
	}

	return (
		<div className="flex h-dvh flex-col bg-canvas text-ink">
			<Screen
				stage={stage}
				session={session}
				task={task}
				title={title}
				progress={progress}
				topics={topics}
				back={back}
				userAgent={userAgent}
				panel={panel}
				join={join}
				end={end}
				leave={leave}
				rejoin={() => setStage("lobby")}
				voice={voice}
				pickVoice={setVoice}
			/>
		</div>
	);
}

/** The screen for the call's stage. Rejoining goes through the lobby, so the devices are checked again. */
function Screen({
	stage,
	session,
	task,
	title,
	progress,
	topics,
	back,
	userAgent,
	panel,
	join,
	end,
	leave,
	rejoin,
	voice,
	pickVoice,
}: {
	stage: Stage;
	session: UseSessionReturn;
	task: CallTask;
	title: string;
	progress: InterviewProgress | null;
	topics: boolean;
	back: string;
	userAgent: string | null;
	panel: Panel | null;
	join: (tracks: Tracks) => Promise<void>;
	end: (ending: Ending) => Promise<void>;
	leave: () => void;
	rejoin: () => void;
	voice: VoiceOption;
	pickVoice: (voice: VoiceOption) => void;
}) {
	const t = useTranslations("call");
	if (stage === "in-call")
		return (
			<SessionProvider session={session}>
				<Room
					title={title}
					end={end}
					leave={leave}
					progress={progress}
					topics={topics}
					panel={panel}
				/>
			</SessionProvider>
		);
	if (stage === "finished" || stage === "filled") return <Over message={t(stage)} back={back} />;
	if (stage === "lobby")
		return (
			<>
				<VoiceCommands voice={voice} pick={pickVoice} />
				<Lobby title={title} task={task} room={session.room} userAgent={userAgent} join={join} />
			</>
		);
	if (stage === "paused")
		return <Notice message={t(stage)} action={t("rejoin")} onAction={rejoin} />;
	return <Notice message={t(stage)} action={t("retry")} onAction={rejoin} />;
}

/** Nothing more can happen here, the interview finished or no seat left: why, and the way back. */
function Over({ message, back }: { message: string; back: string }) {
	const t = useTranslations("call");
	return (
		<Centered>
			<p role="status" className="max-w-sm text-body-lg text-body">
				{message}
			</p>
			<ButtonLink href={back} variant="secondary" track="back-to-application">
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
			<Button variant="secondary" track="rejoin-call" onClick={onAction}>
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

"use client";

/**
 * A voice call with our agent (Call): the lobby, the room once joined, its LiveKit session read
 * through the live call (live.tsx, LiveKitCall), and the screens it ends on.
 */

import { SessionProvider, type UseSessionReturn, useSession } from "@livekit/components-react";
import { type AgentTask, type InterviewProgress, safe, type VoiceSetup } from "@xhire/common";
import { Room as LiveKitRoom, type RoomOptions } from "livekit-client";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { track } from "@/analytics/client";
import { MICROPHONE, type Tracks } from "@/components/call/devices";
import { Notice, Over } from "@/components/call/endings";
import { LiveKitCall } from "@/components/call/live";
import { Lobby } from "@/components/call/lobby";
import { type Panel, Room } from "@/components/call/room";
import { joinTokens } from "@/components/call/tokens";
import { VoiceCommand } from "@/components/dev/voice";
import { useVoiceSetup } from "@/hooks/setup";
import type { JoinAnswer } from "@/server/calls";

/**
 * How a call ends: the agent finished the interview, the user left, it dropped, the agent never
 * joined, or the camera stayed off.
 */
export type Ending = "finished" | "left" | "failed" | "unavailable" | "paused";

/**
 * Where the call is: before joining, in it, or out of it, and why; or `closed`, on its way to the
 * page a call with `afterCall` goes to once it ends, drawing nothing meanwhile.
 */
type Stage = "lobby" | "in-call" | "filled" | "closed" | Ending;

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
	afterCall,
	userAgent,
	panel,
}: {
	task: AgentTask;
	connect: (voice: VoiceSetup) => Promise<JoinAnswer>;
	title: string;
	progress: InterviewProgress | null;
	topics?: boolean;
	back: string;
	/**
	 * Where the call goes once it ends, however it ended, instead of its ending's screen: a test
	 * call's steps. None for an interview, whose endings each say their own.
	 */
	afterCall?: string;
	userAgent: string | null;
	panel: Panel | null;
}) {
	/** What the call talks through: the default, unless development's voice dialog picks another. */
	const [voice, setVoice] = useVoiceSetup();
	/**
	 * The tokens, room and session, made once: a re-render must not start a new session and end
	 * the call.
	 */
	const [tokens] = useState(joinTokens);
	const [room] = useState(() => new LiveKitRoom(ROOM_OPTIONS));
	const session = useSession(tokens.source, { room });
	const [stage, setStage] = useState<Stage>("lobby");
	const joinedAt = useRef(0);
	const router = useRouter();

	/**
	 * Leaving the page by a link or the back button ends the call too; LiveKit itself handles a
	 * reload or a closed tab.
	 */
	const endSession = session.end;
	useEffect(() => () => void endSession(), [endSession]);

	/**
	 * The candidate joins: the call shows at once, the agent's disc connecting, while `connect` holds
	 * the interview and assigns the call's voice agent, which the page woke before the lobby
	 * (screening.tsx, technical.tsx), so it answers in about a second. Only once the call is theirs
	 * does the session start, with the lobby's tracks, which publish once the room connects; start()
	 * resolves once the agent is in the room. A join that fails stops the tracks, since only
	 * published ones stop with the room.
	 *
	 *   join → in-call, the agent's disc connecting → the agent joins
	 *   no seat left in the round → filled;  the call could not open → failed
	 */
	async function join(tracks: Tracks) {
		setStage("in-call");
		joinedAt.current = Date.now();
		const answer = await safe(connect(voice));
		if (answer.errored()) return failJoin({ tracks, ending: "failed" });
		const connection = answer.unwrap();
		if (connection === "filled") return failJoin({ tracks, ending: "filled" });
		tokens.arm(connection);
		const { localParticipant } = session.room;
		const joined = await safe(
			Promise.all([
				session.start({ tracks: {} }),
				localParticipant.publishTrack(tracks.microphone),
				localParticipant.publishTrack(tracks.camera),
			]),
		);
		if (joined.succeeded()) return track("call-joined", { task, seconds: secondsSinceJoin() });
		await failJoin({ tracks, ending: "failed" });
	}

	/** A join that failed: its session ended, its tracks stopped, and why, reported and shown. */
	async function failJoin({ tracks, ending }: { tracks: Tracks; ending: "filled" | "failed" }) {
		tokens.disarm();
		await session.end();
		tracks.camera.stop();
		tracks.microphone.stop();
		track("call-failed", { task, reason: ending === "filled" ? "filled" : "unreachable" });
		setStage(ending);
	}

	/** The seconds since the candidate clicked join: 12,400 ms ago → 12. */
	function secondsSinceJoin(): number {
		return Math.round((Date.now() - joinedAt.current) / MS_PER_SECOND);
	}

	/**
	 * Ends the call, leaving the room screen first, so closing the connection does not read as a
	 * drop: to the ending's own screen, or, for a call with `afterCall`, to that page, whatever the
	 * ending, in the call's place in the browser's history, so back skips the call that is over.
	 *   an interview the agent finished → "The interview is over…"
	 *   a test call, however it ended   → its steps (/admin/playground/call/5d1c…/steps)
	 */
	async function end(ending: Ending) {
		setStage(readEndStage(ending, afterCall));
		trackEnding(ending);
		await session.end();
		if (afterCall !== undefined) router.replace(afterCall);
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
		const seconds = secondsSinceJoin();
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

/**
 * The stage a call ends in: its ending's own, or `closed` on the way to `afterCall`:
 *   "finished", no afterCall   → "finished"
 *   "unavailable", "/admin/playground/call/5d1c…/steps" → "closed"
 */
function readEndStage(ending: Ending, afterCall: string | undefined): Stage {
	if (afterCall === undefined) return ending;
	return "closed";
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
	task: AgentTask;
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
	voice: VoiceSetup;
	pickVoice: (voice: VoiceSetup) => void;
}) {
	const t = useTranslations("call");
	if (stage === "in-call")
		return (
			<SessionProvider session={session}>
				<LiveKitCall>
					<Room
						title={title}
						end={end}
						leave={leave}
						progress={progress}
						topics={topics}
						panel={panel}
					/>
				</LiveKitCall>
			</SessionProvider>
		);
	if (stage === "closed") return null;
	if (stage === "finished" || stage === "filled") return <Over message={t(stage)} back={back} />;
	if (stage === "lobby")
		return (
			<>
				<VoiceCommand setup={voice} pick={pickVoice} />
				<Lobby title={title} task={task} room={session.room} userAgent={userAgent} join={join} />
			</>
		);
	if (stage === "paused")
		return <Notice message={t(stage)} action={t("rejoin")} onAction={rejoin} />;
	return <Notice message={t(stage)} action={t("retry")} onAction={rejoin} />;
}

"use client";

/**
 * The call's room, once the candidate joined: what they see and act on, read from the live call
 * (live.tsx), which LiveKit gives in a call and a story fakes (fake.tsx).
 */

import { type InterviewEndReason, type InterviewProgress, TECHNICAL_MINUTES } from "@xhire/common";
import { cva, type VariantProps } from "class-variance-authority";
import { Phone } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useState } from "react";

import { Agent } from "@/components/call/agent";
import type { Ending } from "@/components/call/call";
import { Camera, CameraTile } from "@/components/call/camera";
import type { ClockReading } from "@/components/call/clock";
import { ConnectionSignal } from "@/components/call/connection";
import { CallButtons, type CallButtonsProps, Controls } from "@/components/call/controls";
import { useLive } from "@/components/call/live";
import { MicrophoneHelp, useMicrophoneTrouble } from "@/components/call/microphone";
import { Pane } from "@/components/call/pane";
import { Pause } from "@/components/call/pause";
import { diagnose, type Problem } from "@/components/call/problems";
import { type TopicSize, Topics, useInterview } from "@/components/call/progress";
import { Recorder } from "@/components/call/recorder";
import { RecordingBadge } from "@/components/call/recording";
import { Timer } from "@/components/call/timer";
import { Caption, Transcript } from "@/components/call/transcript";
import { useEver } from "@/hooks/ever";

/** Lays the technical interview's panes out around the call's own (CallPane). */
export type Panel = (call: ReactNode) => ReactNode;

/**
 * The call: the interview's topics above, the agent and its transcript, the user's movable camera,
 * the time left and the controls below, whose leave button `leave`s for the application; or, when
 * the call has a `panel` (the technical interview's), the panel around the call's pane. The stage
 * pauses while the camera is off, and the mic's problems open their help over it.
 */
export function Room({
	title,
	end,
	leave,
	progress,
	topics,
	panel,
}: {
	title: string;
	end: (ending: Ending) => Promise<void>;
	leave: () => void;
	progress: InterviewProgress | null;
	/** Whether the topics still apply (Call). */
	topics: boolean;
	panel: Panel | null;
}) {
	const [captions, setCaptions] = useState(true);
	const [problem, setProblem] = useState<Problem | null>(null);
	const close = useCallback(() => setProblem(null), []);
	const interview = useInterview(progress);
	useMicrophoneTrouble(setProblem);

	/** What the buttons act on; a mic that fails to turn on opens its help, as one that stops does. */
	const buttons: CallButtonsProps = {
		leave,
		captions,
		toggleCaptions: () => setCaptions((shown) => !shown),
		onMicError: (error) => void diagnose({ error, elapsed: 0 }).then(setProblem),
	};
	const layout = readLayout(panel);
	return (
		<main className={roomLayout({ layout })}>
			<Topics progress={interview.progress} shown={topics} size={TOPIC_SIZES[layout]} />
			<Stage title={title} clock={interview.clock} panel={panel} end={end} buttons={buttons} />
			<MicrophoneHelp problem={problem} close={close} />
			<PublishedRecorder />
			<EndOnDrop end={end} ended={interview.ended} />
		</main>
	);
}

/**
 * How the room is spaced, by what it holds: the screening's stage, roomy (16px around and between
 * the topics and the stage); the technical interview's panes, compact (8px), so the code gets every
 * pixel the chrome can give up.
 */
const roomLayout = cva("flex min-h-0 flex-1 flex-col", {
	variants: { layout: { stage: "gap-4 p-4", panes: "gap-2 p-2" } },
});

/** What the room holds (roomLayout). */
type Layout = NonNullable<VariantProps<typeof roomLayout>["layout"]>;

/** The topics' size by what the room holds: full over the stage, small over the panes. */
const TOPIC_SIZES: Record<Layout, TopicSize> = { stage: "md", panes: "sm" };

/** What the room holds: the technical interview's panes when it has a panel, the stage otherwise. */
function readLayout(panel: Panel | null): Layout {
	if (panel === null) return "stage";
	return "panes";
}

/** The palette's mic recording, of the mic the call publishes once it does. */
function PublishedRecorder() {
	const microphone = useLive("candidate").microphone;
	return <Recorder microphone={microphone.track} />;
}

/**
 * The call's middle and its buttons: the agent, its transcript and the camera, centred, over the
 * controls; or the panel around the call's pane. The pause covers the middle.
 */
function Stage({
	title,
	clock,
	panel,
	end,
	buttons,
}: {
	title: string;
	clock: ClockReading | null;
	panel: Panel | null;
	end: (ending: Ending) => Promise<void>;
	buttons: CallButtonsProps;
}) {
	if (panel === null)
		return (
			<>
				<div className="relative flex flex-1 flex-col items-center justify-center gap-12 px-2 md:flex-row md:gap-20">
					<Agent size="large" />
					<Transcript shown={buttons.captions} />
					<Camera />
					<Pause end={end} />
				</div>
				<Controls title={title} clock={clock} {...buttons} />
			</>
		);
	return (
		<div className="relative flex min-h-0 flex-1">
			{panel(<CallPane clock={clock} buttons={buttons} />)}
			<Pause end={end} />
		</div>
	);
}

/**
 * The call as a pane, the time left of the whole interview (both halves count down as one), the
 * user's connection, the recording's badge and its buttons in its header: the agent and its latest question at the start,
 * the user's answer and camera at the end (Caption), as tall as they drag it (--call-height,
 * panes/config.ts). It stays over the pause (z-30 over its z-20), so the buttons are there while the
 * pause covers the rest.
 */
function CallPane({ clock, buttons }: { clock: ClockReading | null; buttons: CallButtonsProps }) {
	const t = useTranslations("call");
	return (
		<Pane
			label={t("room")}
			icon={Phone}
			actions={
				<>
					<Timer clock={clock} minutes={TECHNICAL_MINUTES} digits />
					<ConnectionSignal />
					<RecordingBadge />
					<CallButtons size="icon" {...buttons} />
				</>
			}
			className="z-30 h-(--call-height) shrink-0"
		>
			<div className="flex min-h-0 flex-1 gap-4 p-3">
				<div className="flex min-w-0 flex-1 items-start gap-3">
					<Agent size="small" />
					<Caption shown={buttons.captions} />
				</div>
				<CameraTile className="relative h-full shrink-0" />
			</div>
		</Pane>
	);
}

/**
 * Ends the call when the agent never joins or leaves, or the connection drops. The agent leaving
 * after it ended the interview (`ended`), once its goodbye is said, finishes the call instead. A
 * component of its own, drawing nothing, so the agent's and the connection's changes it reads
 * redraw only it, not the room.
 *
 * LiveKit reports the agent `failed` as soon as it leaves the room, so `failed` means it never
 * came only while it has not joined yet; once it has, leaving is a drop like any other.
 *
 *   connected, then not; the agent in the room, then not → dropped
 *   dropped, the interview ended → finished;  the agent failed before it joined → unavailable
 *   dropped otherwise (the agent leaving with no word of the end) → failed
 */
function EndOnDrop({
	end,
	ended,
}: {
	end: (ending: Ending) => Promise<void>;
	ended: InterviewEndReason | null;
}) {
	const connection = useLive("connection");
	const agent = useLive("agent");
	const connected = useEver(connection.open);
	const agentJoined = useEver(agent.joined);
	const unavailable = agent.state === "failed" && !agentJoined;
	const dropped = (connected && !connection.open) || (agentJoined && !agent.joined);
	const finished = ended !== null;

	/** Ends the call as it stands, once it drops or the agent cannot come. */
	useEffect(() => {
		if (dropped && finished) void end("finished");
		else if (unavailable) void end("unavailable");
		else if (dropped) void end("failed");
	}, [unavailable, dropped, finished, end]);
	return null;
}

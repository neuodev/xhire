"use client";

import {
	RoomAudioRenderer,
	useAgent,
	useLocalParticipant,
	useSessionContext,
} from "@livekit/components-react";
import type { InterviewEndReason, InterviewProgress } from "@xhire/common";
import { useCallback, useEffect, useState } from "react";

import { Agent } from "@/components/call/agent";
import type { Ending } from "@/components/call/call";
import { Camera } from "@/components/call/camera";
import { Controls } from "@/components/call/controls";
import { MicrophoneHelp, useMicrophoneTrouble } from "@/components/call/microphone";
import { Pause } from "@/components/call/pause";
import { diagnose, type Problem } from "@/components/call/problems";
import { Topics, useInterview } from "@/components/call/progress";
import { Recorder } from "@/components/call/recorder";
import { Transcript } from "@/components/call/transcript";
import { useEver } from "@/hooks/ever";

/**
 * The call: the interview's topics above, the agent and its transcript, the user's movable camera,
 * the time left and the controls below, whose leave button `leave`s for the application. The stage
 * pauses while the camera is off, and the mic's problems open their help over it.
 */
export function Room({
	title,
	end,
	leave,
	progress,
}: {
	title: string;
	end: (ending: Ending) => Promise<void>;
	leave: () => void;
	progress: InterviewProgress | null;
}) {
	const [captions, setCaptions] = useState(true);
	const [problem, setProblem] = useState<Problem | null>(null);
	const close = useCallback(() => setProblem(null), []);
	const interview = useInterview(progress);
	useEndOnDrop(end, interview.ended);
	useMicrophoneTrouble(setProblem);
	return (
		<main className="flex flex-1 flex-col gap-4 p-4">
			<Topics progress={interview.progress} />
			<div className="relative flex flex-1 flex-col items-center justify-center gap-12 px-2 md:flex-row md:gap-20">
				<Agent />
				<Transcript shown={captions} />
				<Camera />
				<Pause end={end} />
			</div>
			<Controls
				title={title}
				clock={interview.clock}
				leave={leave}
				captions={captions}
				toggleCaptions={() => setCaptions((shown) => !shown)}
				onMicError={(error) => void diagnose({ error, elapsed: 0 }).then(setProblem)}
			/>
			<MicrophoneHelp problem={problem} close={close} />
			<RoomAudioRenderer />
			<PublishedRecorder />
		</main>
	);
}

/** The palette's mic recording, of the mic the call publishes once it does. */
function PublishedRecorder() {
	const { microphoneTrack } = useLocalParticipant();
	return <Recorder microphone={microphoneTrack?.track?.mediaStreamTrack} />;
}

/**
 * Ends the call when the agent never joins or leaves, or the connection drops. The agent leaving
 * after it ended the interview (`ended`), once its goodbye is said, finishes the call instead.
 */
function useEndOnDrop(
	end: (ending: Ending) => Promise<void>,
	ended: InterviewEndReason | null,
): void {
	const session = useSessionContext();
	const agent = useAgent();
	const connected = useEver(session.isConnected);
	const agentJoined = useEver(agent.isConnected);
	const unavailable = agent.state === "failed";
	const dropped = (connected && !session.isConnected) || (agentJoined && !agent.isConnected);
	const finished = ended !== null;
	useEffect(() => {
		if (dropped && finished) void end("finished");
		else if (unavailable) void end("unavailable");
		else if (dropped) void end("failed");
	}, [unavailable, dropped, finished, end]);
}

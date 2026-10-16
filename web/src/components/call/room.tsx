"use client";

import { RoomAudioRenderer, useAgent, useSessionContext } from "@livekit/components-react";
import { useEffect, useState } from "react";

import { Agent } from "@/components/call/agent";
import type { Ending } from "@/components/call/call";
import { Camera } from "@/components/call/camera";
import { Controls } from "@/components/call/controls";
import { Transcript } from "@/components/call/transcript";

/** The call: the agent and its transcript, the user's movable camera, the controls below. */
export function Room({ title, end }: { title: string; end: (ending: Ending) => Promise<void> }) {
	const [captions, setCaptions] = useState(true);
	useEndOnDrop(end);
	return (
		<main className="flex flex-1 flex-col gap-4 p-4">
			<div className="relative flex flex-1 flex-col items-center justify-center gap-12 px-2 md:flex-row md:gap-20">
				<Agent />
				<Transcript shown={captions} />
				<Camera />
			</div>
			<Controls
				title={title}
				end={end}
				captions={captions}
				toggleCaptions={() => setCaptions((shown) => !shown)}
			/>
			<RoomAudioRenderer />
		</main>
	);
}

/** Ends the call when the agent never joins or leaves, or the connection drops. */
function useEndOnDrop(end: (ending: Ending) => Promise<void>): void {
	const session = useSessionContext();
	const agent = useAgent();
	const connected = useEver(session.isConnected);
	const agentJoined = useEver(agent.isConnected);
	const unavailable = agent.state === "failed";
	const dropped = (connected && !session.isConnected) || (agentJoined && !agent.isConnected);
	useEffect(() => {
		if (unavailable) void end("unavailable");
		else if (dropped) void end("failed");
	}, [unavailable, dropped, end]);
}

/** Whether `value` has been true at any point since mount. */
function useEver(value: boolean): boolean {
	const [ever, setEver] = useState(value);
	useEffect(() => {
		if (value) setEver(true);
	}, [value]);
	return ever;
}

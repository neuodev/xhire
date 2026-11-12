import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { type Duration, type PlaygroundCallId, PlaygroundCallIdSchema, sleep } from "@xhire/common";

import { PlaygroundRoom, PlaygroundStart } from "@/components/playground/call";
import type { PlaygroundSetup } from "@/components/playground/setup";
import type { JoinAnswer } from "@/server/calls";

/**
 * The voice agent's test call: its start, whose assistant wakes (fast, cold, or failing) before the
 * call's own page opens, and that page, the lobby with the real camera and microphone. The server is
 * played by the stories: `start` waits, then answers or fails, as startPlaygroundCall would; the
 * page it opens next is Storybook's to ignore. A join that opens the call needs LiveKit, so none
 * does here: the room's own stories show it (Call/Room). Languages and themes come from the toolbar.
 */
const meta = {
	title: "Playground/Call",
	parameters: { nextjs: { appDirectory: true } },
} satisfies Meta;

export default meta;

/** A story of the test call. */
type Story = StoryObj<typeof meta>;

/** The test call every story makes. */
const CALL = PlaygroundCallIdSchema.parse("5d1c8e2a-7b3f-4a9e-b6c1-2e8f4a7d9b03");

/** How long a container already running takes to answer. */
const WARM: Duration = "1s";

/** How long a container starting cold takes: past the 10 s after which the screen says so. */
const COLD: Duration = "15s";

/** A `start` that makes the call, its assistant awake in `duration`. */
function startIn(duration: Duration): (setup: PlaygroundSetup) => Promise<PlaygroundCallId> {
	return async () => {
		await sleep(duration);
		return CALL;
	};
}

/** A `start` that fails after `duration`: every container full, as the server would throw. */
function failStartIn(duration: Duration): (setup: PlaygroundSetup) => Promise<PlaygroundCallId> {
	return async () => {
		await sleep(duration);
		throw new Error("Every agent container is full");
	};
}

/** A `connect` that never answers, so a join stays in the room, the agent's disc connecting. */
function joinWaiting(): Promise<JoinAnswer> {
	return new Promise(() => {});
}

/** The assistant wakes in a second; the call's page would open next. */
export const StartWarm: Story = {
	render: () => <PlaygroundStart start={startIn(WARM)} />,
};

/** The assistant wakes cold: past 10 s, the screen says it can take up to a minute. */
export const StartCold: Story = {
	render: () => <PlaygroundStart start={startIn(COLD)} />,
};

/** The assistant cannot wake: back to the form, saying so. */
export const StartFailed: Story = {
	render: () => <PlaygroundStart start={failStartIn(WARM)} />,
};

/** The call's own page: its lobby; joining opens the room, the agent's disc connecting. */
export const Lobby: Story = {
	render: () => <PlaygroundRoom id={CALL} connect={joinWaiting} userAgent={null} />,
};

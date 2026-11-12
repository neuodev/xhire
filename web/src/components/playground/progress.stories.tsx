import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
	asUserId,
	DEFAULT_SETUP,
	PlaygroundCallIdSchema,
	VoiceAgentContainerIdSchema,
} from "@xhire/common";
import type { PlaygroundCall } from "@xhire/db/schemas";

import { PlaygroundProgress } from "@/components/playground/progress";

/**
 * A test call's steps after the call, in each state it can be in: waiting on each step in turn,
 * rendered (its video, which Storybook cannot serve, so its player stays empty), failed, and made
 * in development, with no container. `read` is played by the stories: it answers the call as it
 * stands, or, in Follow, a step further each time, as the page reads it every 2 s. Languages and
 * themes come from the toolbar.
 */
const meta = {
	title: "Playground/Progress",
	parameters: { nextjs: { appDirectory: true } },
} satisfies Meta;

export default meta;

/** A story of the steps. */
type Story = StoryObj<typeof meta>;

/** The call just made, on the first container: every step after that still to come. */
const MADE: PlaygroundCall = {
	id: PlaygroundCallIdSchema.parse("5d1c8e2a-7b3f-4a9e-b6c1-2e8f4a7d9b03"),
	createdBy: asUserId("user_2Z"),
	locale: "ar",
	voice: DEFAULT_SETUP,
	container: VoiceAgentContainerIdSchema.parse("voice-agent-0"),
	createdAt: 1_000,
	joinedAt: null,
	endedAt: null,
	recordedAt: null,
	video: null,
	failure: null,
};

/** The assistant joined 12 s after, and is in the call. */
const JOINED: PlaygroundCall = { ...MADE, joinedAt: 13_400 };

/** The call ended after 3 minutes; its recording is being saved. */
const ENDED: PlaygroundCall = { ...JOINED, endedAt: 197_400 };

/** The recording saved 6 s later; the video renders. */
const RECORDED: PlaygroundCall = { ...ENDED, recordedAt: 203_400 };

/** The video built. */
const RENDERED: PlaygroundCall = {
	...RECORDED,
	video: "playground/calls/5d1c8e2a-7b3f-4a9e-b6c1-2e8f4a7d9b03/final.mp4",
};

/** The render failed: no recording was found. */
const FAILED: PlaygroundCall = { ...ENDED, failure: "No recordings in playground/calls/5d1c…" };

/** A `read` that answers `call` each time. */
function readAs(call: PlaygroundCall): () => Promise<PlaygroundCall> {
	return async () => call;
}

/** A `read` that answers the next of `calls` each time, then the last again. */
function readInTurn(calls: PlaygroundCall[]): () => Promise<PlaygroundCall | null> {
	const reads = { count: 0 };
	return async () => {
		reads.count += 1;
		return calls.at(Math.min(reads.count, calls.length - 1)) ?? null;
	};
}

/** Waiting on the assistant to join. */
export const Made: Story = {
	render: () => <PlaygroundProgress call={MADE} read={readAs(MADE)} />,
};

/** In the call. */
export const InCall: Story = {
	render: () => <PlaygroundProgress call={JOINED} read={readAs(JOINED)} />,
};

/** Saving the recording. */
export const Recording: Story = {
	render: () => <PlaygroundProgress call={ENDED} read={readAs(ENDED)} />,
};

/** Rendering the video. */
export const Rendering: Story = {
	render: () => <PlaygroundProgress call={RECORDED} read={readAs(RECORDED)} />,
};

/** Every step done, and the video's player. */
export const Rendered: Story = {
	render: () => <PlaygroundProgress call={RENDERED} read={readAs(RENDERED)} />,
};

/** The render failed: its step in red, and why. */
export const Failed: Story = {
	render: () => <PlaygroundProgress call={FAILED} read={readAs(FAILED)} />,
};

/** Made under `next dev`: no container, this machine's assistant. */
export const Development: Story = {
	render: () => (
		<PlaygroundProgress
			call={{ ...JOINED, container: null }}
			read={readAs({ ...JOINED, container: null })}
		/>
	),
};

/** Followed from the start, a step further every 2 s, to the video. */
export const Follow: Story = {
	render: () => (
		<PlaygroundProgress call={MADE} read={readInTurn([MADE, JOINED, ENDED, RECORDED, RENDERED])} />
	),
};

import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import type { PlaygroundCall } from "@xhire/db/schemas";

import { CallPane } from "@/components/call/details";
import {
	ENDED,
	FAILED,
	JOINED,
	LOCAL,
	MADE,
	RECORDED,
	RENDERED,
	readNothing,
	removeInASecond,
} from "@/components/call/samples";

/**
 * The selected test call's pane, in each state: waiting on each step in turn, its video's frame
 * saying the step it is on; rendered, its video's player in place (Storybook cannot serve the video,
 * so it stays empty); failed; and on the local agent. Delete in its header asks first, then deletes
 * in a second. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Call/Test/Pane",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="flex h-dvh">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the pane. */
type Story = StoryObj<typeof meta>;

/** The pane of `call`, read as it is, deleted in a second. */
function Pane({ call }: { call: PlaygroundCall }) {
	return (
		<CallPane
			initial={call}
			read={readNothing}
			onRead={() => undefined}
			remove={removeInASecond}
			removed={() => undefined}
		/>
	);
}

/** Waiting on the assistant to join. */
export const Made: Story = { render: () => <Pane call={MADE} /> };

/** In the call. */
export const InCall: Story = { render: () => <Pane call={JOINED} /> };

/** Saving the recording. */
export const Recording: Story = { render: () => <Pane call={ENDED} /> };

/** Rendering the video. */
export const Rendering: Story = { render: () => <Pane call={RECORDED} /> };

/** Every step done, the video's player in place. */
export const Rendered: Story = { render: () => <Pane call={RENDERED} /> };

/** The render failed: its step in red, and why. */
export const Failed: Story = { render: () => <Pane call={FAILED} /> };

/** On the local agent, in English, on OpenAI's Live model. */
export const Local: Story = { render: () => <Pane call={LOCAL} /> };

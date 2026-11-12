import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import type { PlaygroundCallId } from "@xhire/common";
import type { PlaygroundCall } from "@xhire/db/schemas";
import { useState } from "react";

import { CallList } from "@/components/call/list";
import { EVERY_STATE } from "@/components/call/samples";

/**
 * Our team's test calls as the inbox's column lists them: one in each state (waiting on the
 * assistant, in the call, saving the recording, rendering, rendered, failed, on the local agent),
 * the first selected, and clicking another selects it. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Call/Test/List",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="w-[22.5rem] border-e-[0.5px] border-panel-edge">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the list. */
type Story = StoryObj<typeof meta>;

/** The call by `id`, as the list selects it; the first for none, and none for no call. */
function readCall(id: PlaygroundCallId | null): PlaygroundCall | null {
	const found = EVERY_STATE.find((call) => call.id === id);
	if (found !== undefined) return found;
	const first = EVERY_STATE.at(0);
	if (first === undefined) return null;
	return first;
}

/** The list, a call selected at a time, from the first. */
function Selectable() {
	const [selected, setSelected] = useState<PlaygroundCallId | null>(null);
	return (
		<CallList calls={EVERY_STATE} selected={readCall(selected)} select={setSelected} more={null} />
	);
}

/** One call in each state, the latest first and selected. */
export const EveryState: Story = { render: () => <Selectable /> };

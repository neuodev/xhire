import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { type Duration, type PlaygroundCallId, PlaygroundCallIdSchema, sleep } from "@xhire/common";
import type { Page, PlaygroundCall } from "@xhire/db/schemas";

import { PlaygroundCalls, PlaygroundRoom } from "@/components/call/calls";
import { buildCallId, EVERY_STATE, readNothing, removeInASecond } from "@/components/call/samples";
import type { PlaygroundSetup } from "@/components/call/setup";
import type { JoinAnswer } from "@/server/calls";

/**
 * The voice agent's test calls: the list, whose Start call opens the dialog, its start waking the
 * assistant (fast, cold, or failing) before the call's own page would open; and that page, the
 * lobby with the real camera and microphone. The server is played by the stories: `start` waits,
 * then answers or fails, as startPlaygroundCall would; the page it opens next is Storybook's to
 * ignore. A join that opens the call needs LiveKit, so none does here: the room's own stories show
 * it (Call/Room). Languages and themes come from the toolbar.
 */
const meta = {
	title: "Call/Test/Calls",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="flex h-dvh flex-col">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the test calls. */
type Story = StoryObj<typeof meta>;

/** The test call every start makes. */
const CALL = PlaygroundCallIdSchema.parse("7e4b1d9a-2c6f-4a3e-9b8d-1f5c7a2e6b40");

/** How long a container already running takes to answer. */
const WARM: Duration = "1s";

/** How long a container starting cold takes: past the 10 s after which the dialog says so. */
const COLD: Duration = "15s";

/** The list's first page: one call in each state, the latest first. */
const FIRST: Page<PlaygroundCall> = { items: EVERY_STATE, next: null };

/** A `load` with nothing after the first page. */
async function loadNothing(): Promise<Page<PlaygroundCall>> {
	return { items: [], next: null };
}

/** A `load` that, after the first page, answers the same calls again under ids of their own, then ends. */
async function loadOnce(after: string | null): Promise<Page<PlaygroundCall>> {
	const items = EVERY_STATE.map((call, index) => ({ ...call, id: buildCallId("10000000", index) }));
	return { items, next: readNext(after) };
}

/** The cursor after the story's page: one more page after the first, then none. */
function readNext(after: string | null): string | null {
	if (after === "first") return "second";
	return null;
}

/** Where the rendered call sits in EVERY_STATE, which a story opens on. */
const RENDERED_PLACE = 4;

/** The test calls' page with the story's actions: none started yet, nothing new to read. */
function TestCalls({
	first = FIRST,
	open = null,
	load = loadNothing,
	start = startIn(WARM),
}: {
	first?: Page<PlaygroundCall>;
	open?: PlaygroundCallId | null;
	load?(after: string | null): Promise<Page<PlaygroundCall>>;
	start?(setup: PlaygroundSetup): Promise<PlaygroundCallId>;
}) {
	return (
		<PlaygroundCalls
			first={first}
			open={open}
			load={load}
			read={readNothing}
			start={start}
			remove={removeInASecond}
		/>
	);
}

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

/** The list, the latest call selected beside it; Start call's assistant wakes in a second. */
export const Inbox: Story = { render: () => <TestCalls /> };

/** Opened on the rendered call (?call=), its video's player in the pane. */
export const OpenedOnRendered: Story = {
	render: () => <TestCalls open={buildCallId("00000000", RENDERED_PLACE)} />,
};

/** More than a page: the next loads as the list's end scrolls into view. */
export const MorePages: Story = {
	render: () => <TestCalls first={{ items: EVERY_STATE, next: "first" }} load={loadOnce} />,
};

/** No test call yet. */
export const Empty: Story = { render: () => <TestCalls first={{ items: [], next: null }} /> };

/** Start call's assistant wakes cold: past 10 s, the dialog says it can take up to a minute. */
export const StartCold: Story = { render: () => <TestCalls start={startIn(COLD)} /> };

/** Start call's assistant cannot wake: the dialog says so. */
export const StartFailed: Story = { render: () => <TestCalls start={failStartIn(WARM)} /> };

/** The call's own page: its lobby; joining opens the room, the agent's disc connecting. */
export const Lobby: Story = {
	render: () => <PlaygroundRoom id={CALL} connect={joinWaiting} userAgent={null} />,
};

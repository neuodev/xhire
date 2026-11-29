import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { SCREENING_MINUTES, TECHNICAL_MINUTES } from "@xhire/common";
import { useState } from "react";
import { userEvent, waitFor } from "storybook/test";

import type { ClockReading } from "@/components/call/clock";
import { Timer } from "@/components/call/timer";

/** Milliseconds in a minute. */
const MINUTE_MS = 60_000;

/** The time left as the interview runs out, in ms: 30 seconds. */
const ALMOST_UP_MS = 30_000;

/**
 * The timer as the agent's latest word on the clock leaves it, `remaining` ms left as the story
 * opens (null before the agent said any), counting down from there.
 */
function Countdown({
	remaining,
	minutes,
	digits,
}: {
	remaining: number | null;
	minutes: number;
	digits: boolean;
}) {
	const [clock] = useState(() => readingOf(remaining));
	return <Timer clock={clock} minutes={minutes} digits={digits} />;
}

/** The agent's word as it arrives now, `remaining` ms left; none before it said any. */
function readingOf(remaining: number | null): ClockReading | null {
	if (remaining === null) return null;
	return { remaining, at: performance.now() };
}

/**
 * The interview's time left in the call's bar: a 16px ring emptying as the time runs out, and the
 * time beside it in the technical interview (`digits`) or on hover in the screening's. Nothing
 * before the agent says the time. It counts down from the time each story opens with. Languages
 * and themes come from the toolbar.
 */
const meta = {
	title: "Call/Timer",
	component: Countdown,
	args: { remaining: SCREENING_MINUTES * MINUTE_MS, minutes: SCREENING_MINUTES, digits: false },
	decorators: [
		(Story) => (
			<div className="flex h-11 items-center gap-2 bg-panel px-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Countdown>;

export default meta;

/** A story of the timer. */
type Story = StoryObj<typeof meta>;

/** Before the agent says the time: nothing. */
export const NotYetTold: Story = { args: { remaining: null } };

/** The screening just begun: the whole ring, the time only on hover. */
export const Full: Story = {};

/** Half the screening left, hovered: the time in its tooltip. */
export const Hovered: Story = {
	args: { remaining: (SCREENING_MINUTES * MINUTE_MS) / 2 },
	play: async ({ canvasElement }) => {
		const timer = await waitFor(() => {
			const found = canvasElement.querySelector<HTMLElement>('[role="timer"]');
			if (found === null) throw new Error("The timer is not drawn");
			return found;
		});
		await userEvent.hover(timer);
	},
};

/** The technical interview, a quarter left: the time shown beside the ring. */
export const WithDigits: Story = {
	args: {
		remaining: (TECHNICAL_MINUTES * MINUTE_MS) / 4,
		minutes: TECHNICAL_MINUTES,
		digits: true,
	},
};

/** Thirty seconds left: a sliver of ring, running out as the story stays open. */
export const AlmostUp: Story = {
	args: { remaining: ALMOST_UP_MS, minutes: TECHNICAL_MINUTES, digits: true },
};

/** Time up: the track alone, at 0:00. */
export const TimeUp: Story = {
	args: { remaining: 0, minutes: TECHNICAL_MINUTES, digits: true },
};

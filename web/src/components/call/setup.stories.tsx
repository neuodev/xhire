import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";

import { PlaygroundDialog } from "@/components/call/setup";

/**
 * The dialog a test call starts from, open: the setup it talks through, starting on the one every
 * candidate's call runs on, and its language; Start in the actions panel. Its states: ready, its
 * assistant waking (Start spinning, and after 10 s the note that it can take up to a minute), and a
 * start that failed. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Call/Test/Dialog",
	component: PlaygroundDialog,
	args: {
		open: true,
		onOpenChange: fn().mockName("onOpenChange"),
		state: "idle",
		start: fn().mockName("start"),
	},
} satisfies Meta<typeof PlaygroundDialog>;

export default meta;

/** A story of the dialog. */
type Story = StoryObj<typeof meta>;

/** As it opens: the default pipeline, in Arabic. */
export const Ready: Story = {};

/** Its assistant waking: Start spins; after 10 s it says it can take up to a minute. */
export const Waking: Story = { args: { state: "waking" } };

/** A start whose assistant could not wake: the way to try again. */
export const Failed: Story = { args: { state: "failed" } };

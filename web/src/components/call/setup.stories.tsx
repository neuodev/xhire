import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";

import { PlaygroundForm } from "@/components/playground/setup";

/**
 * The playground's form before a test call: the setup it talks through, starting on the one every
 * candidate's call runs on, and its language; starting it shows in the actions panel. Languages
 * and themes come from the toolbar.
 */
const meta = {
	title: "Playground/Form",
	component: PlaygroundForm,
	args: { failed: false, start: fn().mockName("start") },
} satisfies Meta<typeof PlaygroundForm>;

export default meta;

/** A story of the form. */
type Story = StoryObj<typeof meta>;

/** As it opens: the default pipeline, in Arabic. */
export const Default: Story = {};

/** After a start whose assistant could not wake: the way to try again. */
export const Failed: Story = { args: { failed: true } };

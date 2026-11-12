import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { Switching } from "@/preferences/switch";

/**
 * The notice while the page switches language, at the foot of the screen, its verb shimmering, in
 * the language the page is in now (the toolbar's), naming the one it switches to in itself.
 */
const meta = {
	title: "Preferences/Switching",
	component: Switching,
	args: { target: "en" },
	argTypes: { target: { control: "inline-radio", options: ["ar", "en", null] } },
} satisfies Meta<typeof Switching>;

export default meta;

/** A story of the notice. */
type Story = StoryObj<typeof meta>;

/** Switching to English. */
export const ToEnglish: Story = {};

/** Switching to Arabic. */
export const ToArabic: Story = { args: { target: "ar" } };

/** No switch under way: nothing. */
export const Idle: Story = { args: { target: null } };

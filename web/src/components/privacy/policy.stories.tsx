import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { Policy } from "@/components/privacy/policy";

/**
 * Our privacy policy, as /privacy shows it between the landing page's header and footer: its
 * title, the day it took effect, and its sections, with the inbox for requests linked in the last
 * but one. A long inbox shows it wrapping inside its sentence. Languages and themes come from the
 * toolbar.
 */
const meta = {
	title: "Privacy/Policy",
	component: Policy,
	parameters: { layout: "fullscreen" },
	args: { email: "support@xhire.net" },
} satisfies Meta<typeof Policy>;

export default meta;

/** One of the policy's stories. */
type Story = StoryObj<typeof meta>;

/** The policy as it is published, its requests going to our support inbox. */
export const Default: Story = {};

/** A long inbox, which wraps inside the sentence asking for requests. */
export const LongEmail: Story = {
	args: { email: "privacy-and-data-protection-requests@recruiting.xhire.net" },
};

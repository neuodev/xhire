import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { PrivatePreview } from "@/components/preview/private";

/**
 * What the preview deployment shows an account not on its allowlist: as it lands, and while it
 * signs out. The toolbar's language and theme switch it as they do the app.
 */
const meta = {
	title: "Preview/Private",
	component: PrivatePreview,
	args: { productUrl: "https://xhire.net", signingOut: false, onSignOut: () => undefined },
} satisfies Meta<typeof PrivatePreview>;

export default meta;

/** A story of the page. */
type Story = StoryObj<typeof meta>;

/** As the account lands on it. */
export const Default: Story = {};

/** Signing out, the button busy until the session has ended. */
export const SigningOut: Story = { args: { signingOut: true } };

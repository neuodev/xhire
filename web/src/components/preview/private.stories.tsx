import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { userEvent } from "storybook/test";

import { PrivatePreview, PrivatePreviewPage } from "@/components/preview/private";

/** The product's address the page points to. */
const PRODUCT_URL = "https://xhire.net";

/**
 * What the preview deployment shows an account not on its allowlist: as it lands, while it signs
 * out, and once signing out failed. The toolbar's language and theme switch it as they do the app.
 */
const meta = {
	title: "Preview/Private",
	component: PrivatePreview,
	args: { productUrl: PRODUCT_URL, signingOut: false, onSignOut: () => undefined },
} satisfies Meta<typeof PrivatePreview>;

export default meta;

/** A story of the page. */
type Story = StoryObj<typeof meta>;

/** As the account lands on it. */
export const Default: Story = {};

/** Signing out, the button busy until the session has ended. */
export const SigningOut: Story = { args: { signingOut: true } };

/**
 * Sign out pressed and failed: the button is back, and a toast says so with Try again. The page
 * signs out through its server action, which Storybook loads as a stub that fails.
 */
export const SignOutFailed: StoryObj<typeof PrivatePreviewPage> = {
	render: () => <PrivatePreviewPage productUrl={PRODUCT_URL} />,
	play: async ({ canvasElement }) => {
		const button = canvasElement.querySelector<HTMLElement>(
			'[data-track="private-preview-sign-out"]',
		);
		if (button === null) throw new Error("Sign out is not drawn");
		await userEvent.click(button);
	},
};

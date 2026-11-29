import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { OrgIdSchema } from "@xhire/common";
import { userEvent } from "storybook/test";

import { EarlyAccess } from "@/components/admin/access";

/** A company's early access, in its card beside its members in /admin, as stills. */
const meta = {
	title: "Admin/Early access",
	component: EarlyAccess,
	args: {
		companyId: OrgIdSchema.parse("7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f"),
		on: true,
		setEarlyAccess: async () => {},
	},
	decorators: [
		(Story) => (
			<div className="w-88 bg-panel">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof EarlyAccess>;

export default meta;

/** A story of the card. */
type Story = StoryObj<typeof meta>;

/** Let in: its team uses the platform. */
export const On: Story = {};

/** On the waitlist. */
export const Off: Story = { args: { on: false } };

/** A change that fails, as one does when the network is down. */
async function failToSave(): Promise<void> {
	throw new Error("The network is down");
}

/** Flipping it fails: the switch falls back, and a toast says so with Try again. */
export const Failed: Story = {
	args: { on: false, setEarlyAccess: failToSave },
	play: async ({ canvasElement }) => {
		const toggle = canvasElement.querySelector<HTMLElement>('[data-track="early-access"]');
		if (toggle === null) throw new Error("The switch is not drawn");
		await userEvent.click(toggle);
	},
};

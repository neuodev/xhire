import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { RolePicker } from "@/components/members/role";

/** The role picker's trigger, as stills; its menu opens on a click. */
const meta = {
	title: "Settings/Role",
	component: RolePicker,
	args: { role: "member", onPick: () => {}, track: "member-role" },
	decorators: [
		(Story) => (
			<div className="flex justify-center p-16">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof RolePicker>;

export default meta;

/** A story of the picker. */
type Story = StoryObj<typeof meta>;

/** A member. */
export const Member: Story = {};

/** An admin. */
export const Admin: Story = { args: { role: "admin" } };

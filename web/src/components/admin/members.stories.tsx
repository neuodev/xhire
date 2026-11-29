import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { UserIdSchema } from "@xhire/common";
import type { Member } from "@xhire/db/schemas";

import { MemberList } from "@/components/admin/members";

/** A company's admin, named. */
const GALAL: Member = {
	userId: UserIdSchema.parse("3f9a1b2c-4d5e-4f6a-8b7c-9d0e1f2a3b4c"),
	email: "galal@xhire.net",
	firstName: "Galal",
	lastName: "Mohamed",
	role: "admin",
	createdAt: 1_761_500_000_000,
};

/** A member who joined later. */
const OMAR: Member = {
	...GALAL,
	userId: UserIdSchema.parse("8b2e3f4a-5b6c-4d7e-9f8a-0b1c2d3e4f5a"),
	email: "omar@xhire.net",
	firstName: "Omar",
	lastName: "Khaled",
	role: "member",
};

/** A company's members in /admin, as stills. */
const meta = {
	title: "Admin/Members",
	component: MemberList,
	args: { members: [GALAL, OMAR] },
} satisfies Meta<typeof MemberList>;

export default meta;

/** A story of the members. */
type Story = StoryObj<typeof meta>;

/** An admin and a member, the earliest first. */
export const Team: Story = {};

/** A member who has given no name yet: the row says so. */
export const NoName: Story = {
	args: { members: [GALAL, { ...OMAR, firstName: null, lastName: null }] },
};

/**
 * A long name and email on a narrow page (480px), cut at their ends, the role keeping its place at
 * the row's end.
 */
export const LongNames: Story = {
	decorators: [
		(Story) => (
			<div className="w-120">
				<Story />
			</div>
		),
	],
	args: {
		members: [
			GALAL,
			{
				...OMAR,
				firstName: "Abdelrahman Mostafa",
				lastName: "Abdelaziz Elsayed Elgendy",
				email: "abdelrahman.mostafa.abdelaziz.elsayed@engineering.xhire-technologies.net",
			},
		],
	},
};

/** No members left. */
export const Empty: Story = { args: { members: [] } };

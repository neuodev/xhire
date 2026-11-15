import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { AccountMenu } from "@/components/account";
import type { Person } from "@/components/applicants/person";

/** A photo as an image's address: a blue square, as a JPG of one would show. */
const PHOTO =
	"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20'%3E%3Crect width='20' height='20' fill='%234a6fa5'/%3E%3C/svg%3E";

/** A recruiter with a name and no photo. */
const GALAL: Person = { name: "Galal Qassas", email: "galal@xhire.net", imageUrl: null };

/**
 * The account at the sidebar's foot, as stills, in a 192px sidebar's foot (12px around it), the
 * menu opening above it.
 */
const meta = {
	title: "Sidebar/Account",
	component: AccountMenu,
	args: { person: GALAL, signOut: async () => {} },
	decorators: [
		(Story) => (
			<div className="flex h-dvh w-48 flex-col justify-end bg-app p-3">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof AccountMenu>;

export default meta;

/** A story of the account. */
type Story = StoryObj<typeof meta>;

/** No photo: the empty profile, then the name. */
export const Named: Story = {};

/** The menu open: who is signed in, then Sign out. */
export const Open: Story = { args: { defaultOpen: true } };

/** With a photo. */
export const WithPhoto: Story = { args: { person: { ...GALAL, imageUrl: PHOTO } } };

/** No name yet: the email in its place. */
export const NoName: Story = { args: { person: { ...GALAL, name: null } } };

/** A name longer than the sidebar, cut at its end; the menu shows the email whole. */
export const LongName: Story = {
	args: {
		person: {
			name: "Abdelrahman Mostafa Abdelaziz",
			email: "abdelrahman.mostafa@xhire.net",
			imageUrl: PHOTO,
		},
		defaultOpen: true,
	},
};

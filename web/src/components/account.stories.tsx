import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { userEvent, waitFor } from "storybook/test";

import type { ReactNode } from "react";

import { AccountMenu, type AccountProps } from "@/components/account";
import type { Person } from "@/components/applicants/person";

/** A photo as an image's address: a blue square, as a JPG of one would show. */
const PHOTO =
	"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20'%3E%3Crect width='20' height='20' fill='%234a6fa5'/%3E%3C/svg%3E";

/** A recruiter with a name and no photo. */
const GALAL: Person = { name: "Galal Qassas", email: "galal@xhire.net", imageUrl: null };

/**
 * The account, as stills, where it sits (Place): in a 192px sidebar's foot, the menu opening above
 * it, or at a page's head.
 */
const meta = {
	title: "Sidebar/Account",
	component: AccountMenu,
	args: { person: GALAL, signOut: async () => {} },
	decorators: [
		(Story, { args }) => (
			<Place place={args.place}>
				<Story />
			</Place>
		),
	],
} satisfies Meta<typeof AccountMenu>;

/**
 * Where the account sits, as the app places it: a 192px sidebar's foot (12px around it), or the
 * end of the waitlist's head (join/header.tsx), as wide as its name, up to 192px.
 */
function Place({ place, children }: { place: AccountProps["place"]; children: ReactNode }) {
	if (place === "head")
		return (
			<div className="flex h-dvh justify-end bg-canvas px-3 pt-2">
				<div className="min-w-0 max-w-48">{children}</div>
			</div>
		);
	return <div className="flex h-dvh w-48 flex-col justify-end bg-app p-3">{children}</div>;
}

export default meta;

/** A story of the account. */
type Story = StoryObj<typeof meta>;

/** No photo: the empty profile, then the name. */
export const Named: Story = {};

/** The menu open: who is signed in, then Sign out. */
export const Open: Story = { args: { defaultOpen: true } };

/**
 * Presses Sign out in the open menu, which is drawn in a portal outside the story, once it is
 * there.
 */
async function pressSignOut(): Promise<void> {
	const item = await waitFor(() => {
		const found = document.querySelector<HTMLElement>('[data-track="sign-out"]');
		if (found === null) throw new Error("Sign out is not drawn");
		return found;
	});
	await userEvent.click(item);
}

/** A sign-out that never answers, as one still on its way. */
function signOutForever(): Promise<void> {
	return new Promise(() => {});
}

/** A sign-out that fails, as one does when the network is down. */
async function failToSignOut(): Promise<void> {
	throw new Error("The network is down");
}

/** Signing out: a spinner where the door was, the item off until the page goes. */
export const SigningOut: Story = {
	args: { defaultOpen: true, signOut: signOutForever },
	play: pressSignOut,
};

/** Signing out failed: the session stays, and a toast says so with Try again. */
export const SignOutFailed: Story = {
	args: { defaultOpen: true, signOut: failToSignOut },
	play: pressSignOut,
};

/** With a photo. */
export const WithPhoto: Story = { args: { person: { ...GALAL, imageUrl: PHOTO } } };

/** No name yet: the email in its place. */
export const NoName: Story = { args: { person: { ...GALAL, name: null } } };

/**
 * At a page's head, the waitlist's, at its end: the menu opens below it, its end lined up with
 * the account's.
 */
export const AtHead: Story = { args: { place: "head", defaultOpen: true } };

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

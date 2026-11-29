import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asUserId, type UserId } from "@xhire/common";
import { MAX_AUTHORS } from "@xhire/db/schemas";
import { useState } from "react";
import { times } from "remeda";
import { userEvent, waitFor } from "storybook/test";

import type { TeamMember } from "@/blog/authors";
import { AuthorsProperty } from "@/components/posts/authors";

/** A photo standing for Galal's: his initials on a blue disc, as an SVG. */
const PHOTO = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#5e6ad2"/><text x="32" y="41" font-family="sans-serif" font-size="26" font-weight="600" fill="#fff" text-anchor="middle">GA</text></svg>',
)}`;

/** Galal, with a photo. */
const GALAL: TeamMember = {
	id: asUserId("9e3b5d71-2a4c-4e6f-b8d0-1c3e5f7a9b2d"),
	name: "Galal Adel",
	email: "galal@xhire.net",
	imageUrl: PHOTO,
};

/** Omar, with none. */
const OMAR: TeamMember = {
	id: asUserId("4c2d8e1f-7a3b-4d5c-9e6f-0a1b2c3d4e5f"),
	name: "Omar Nabil",
	email: "omar@xhire.net",
	imageUrl: null,
};

/** Hesham, with no name yet: his email names him. */
const HESHAM: TeamMember = {
	id: asUserId("1a3c5e7f-9b2d-4f6a-8c0e-2b4d6f8a0c1e"),
	name: null,
	email: "hesham@xhire.net",
	imageUrl: null,
};

/** Youssef, whose name runs long. */
const YOUSSEF: TeamMember = {
	id: asUserId("5b7d9f1a-3c5e-4a7b-9d1f-3a5c7e9b1d2f"),
	name: "Youssef Abdelrahman Mostafa Abdelaziz El-Sayed",
	email: "youssef@xhire.net",
	imageUrl: null,
};

/** An author whose account was deleted since: in no team, named by his id. */
const DELETED = asUserId("7f6e5d4c-3b2a-4190-8f7e-6d5c4b3a2918");

/** The management organization, as the menu lists it. */
const TEAM: TeamMember[] = [GALAL, OMAR, HESHAM, YOUSSEF];

/** A team as large as a byline may be, each a member named by his number: Omar 1, Omar 2, … */
const LARGE_TEAM: TeamMember[] = times(MAX_AUTHORS, (index) => ({
	...OMAR,
	id: asUserId(`00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`),
	name: `Omar ${index + 1}`,
	email: `omar${index + 1}@xhire.net`,
}));

/** The post's authors, changed as the menu changes them, as the editor keeps them. */
function Authors({ initial, team }: { initial: UserId[]; team: TeamMember[] }) {
	const [value, setValue] = useState(initial);
	return <AuthorsProperty id="post-authors" value={value} team={team} onChange={setValue} />;
}

/** Opens the menu with a click on the pills, as an editor does. */
async function openMenu() {
	const trigger = await waitFor(() => {
		const found = document.querySelector<HTMLElement>('[data-track="edit-post-authors"]');
		if (found === null) throw new Error("The authors are not drawn");
		return found;
	});
	await userEvent.click(trigger);
}

/** Opens the menu, then types `text` into its search. */
async function search(text: string) {
	await openMenu();
	const field = await waitFor(() => {
		const found = document.querySelector<HTMLElement>('[role="combobox"]');
		if (found === null) throw new Error("The search is not drawn");
		return found;
	});
	await userEvent.type(field, text);
}

/**
 * A post's authors in its editor's properties: each a pill with his photo and name, in the
 * byline's order, then a +; none yet, Add authors; a name long or missing (the email, or the id of
 * an account deleted since); and the menu, the authors first and checked, filtered as it is typed
 * in, matching no one, and a byline at its most. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Admin/Blog/Authors",
	component: Authors,
	args: { initial: [OMAR.id], team: TEAM },
	decorators: [
		(Story) => (
			<div className="h-96 max-w-md bg-panel p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Authors>;

export default meta;

/** A story of the authors. */
type Story = StoryObj<typeof meta>;

/** One author. */
export const One: Story = {};

/** No author yet: the + says Add authors. */
export const Empty: Story = { args: { initial: [] } };

/** Several, in the byline's order: one named by his email, a long name, a deleted account. */
export const Several: Story = { args: { initial: [GALAL.id, HESHAM.id, YOUSSEF.id, DELETED] } };

/** The menu open: the author checked and first, then the rest of the team. */
export const Open: Story = { play: openMenu };

/** "ga" typed: Galal alone. */
export const Filtered: Story = { play: () => search("ga") };

/** Typed what matches no one. */
export const NoMatch: Story = { play: () => search("zzz") };

/** As many authors as a byline takes: Galal, last, is not added when pressed. */
export const Full: Story = {
	args: { initial: LARGE_TEAM.map((member) => member.id), team: [...LARGE_TEAM, GALAL] },
	play: openMenu,
};

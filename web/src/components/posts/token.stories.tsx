import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asBlogTokenId, asUserId } from "@xhire/common";
import type { BlogToken } from "@xhire/db/schemas";
import { fireEvent, userEvent, waitFor } from "storybook/test";

import { CreateBlogToken, RevokeBlogToken, TokenMade } from "@/components/posts/token";

/** When the token was made, in ms since the epoch: 12 Nov 2026, 18:00 Cairo time. */
const MADE_AT = 1_794_499_200_000;

/** Xsocial's publishing token, made by Galal. */
const TOKEN: BlogToken = {
	id: asBlogTokenId("6c1d8e3f-2a7b-4c9d-8e1f-3a5b7c9d1e2f"),
	name: "Xsocial",
	hint: "xb_Lr7Wq0aP",
	createdBy: asUserId("9e3b5d71-2a4c-4e6f-b8d0-1c3e5f7a9b2d"),
	createdAt: MADE_AT,
	lastUsedAt: null,
	revokedBy: null,
	revokedAt: null,
};

/** A token whose name runs past the dialog's title. */
const LONG: BlogToken = {
	...TOKEN,
	name: "The weekly newsletter's publishing pipeline for every language we write in",
};

/** A token as the server makes it, shown this once. */
const SECRET = "xb_Lr7Wq0aPb5Xc8Vn1Mt4Yh6Ks9Dg2Jf0Ue3Ri7Ty5Op";

/**
 * Presses what is tracked as `track` once it is drawn, in the story or in a dialog over it:
 *   "create-blog-token" → New token
 */
async function press(track: string) {
	const button = await waitFor(() => {
		const found = document.querySelector<HTMLElement>(`[data-track="${track}"]`);
		if (found === null) throw new Error(`Nothing is tracked as ${track}`);
		return found;
	});
	await userEvent.click(button);
}

/**
 * Types `text` into the open dialog's name, its title field: an editable line of plain text
 * (`contenteditable="plaintext-only"`), which user-event cannot type into, so the text is put in
 * and its input fired, as typing it does.
 */
async function typeName(text: string) {
	const field = await waitFor(() => {
		const found = document.querySelector<HTMLElement>('[role="dialog"] [role="textbox"]');
		if (found === null) throw new Error("The dialog's name is not drawn");
		return found;
	});
	field.innerText = text;
	fireEvent.input(field);
}

/**
 * The blog's publishing tokens: New token, at the navbar's size or the empty page's, and the
 * dialog it opens, a name left empty, and making one failing, as Storybook has no server; the
 * token made, shown once; and revoking one (its button shows on its row's hover), asked first,
 * failing too. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Admin/Blog/Token",
	component: CreateBlogToken,
	args: { size: "sm" },
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="group flex justify-center bg-panel p-16">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof CreateBlogToken>;

export default meta;

/** A story of the tokens. */
type Story = StoryObj<typeof meta>;

/** New token in the navbar, at its 24px. */
export const Button: Story = {};

/** New token on the empty page, at the app's 28px. */
export const LargeButton: Story = { args: { size: "md" } };

/** Its dialog open: the name to give, and what a token does. */
export const Open: Story = { play: () => press("create-blog-token") };

/** Created with no name: the dialog asks for one. */
export const NameMissing: Story = {
	play: async () => {
		await press("create-blog-token");
		await press("confirm-create-blog-token");
	},
};

/** Named and created: the server fails, and the dialog says so. */
export const CreateFailed: Story = {
	play: async () => {
		await press("create-blog-token");
		await typeName("Xsocial");
		await press("confirm-create-blog-token");
	},
};

/** The token made, to copy now, as it won't be shown again. */
export const Made: StoryObj<typeof TokenMade> = {
	render: () => <TokenMade open onOpenChange={() => undefined} secret={SECRET} />,
};

/** A row's Revoke, as it shows on hover: hover the story to see it. */
export const Revoke: StoryObj<typeof RevokeBlogToken> = {
	render: () => <RevokeBlogToken token={TOKEN} />,
};

/** Revoking asked first, as it can't be undone. */
export const RevokeAsked: StoryObj<typeof RevokeBlogToken> = {
	render: () => <RevokeBlogToken token={TOKEN} />,
	play: () => press("revoke-blog-token"),
};

/** A long name in the question, wrapping. */
export const RevokeLongName: StoryObj<typeof RevokeBlogToken> = {
	render: () => <RevokeBlogToken token={LONG} />,
	play: () => press("revoke-blog-token"),
};

/** Revoked: the server fails, and the dialog says so. */
export const RevokeFailed: StoryObj<typeof RevokeBlogToken> = {
	render: () => <RevokeBlogToken token={TOKEN} />,
	play: async () => {
		await press("revoke-blog-token");
		await press("confirm-revoke-blog-token");
	},
};

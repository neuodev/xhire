import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asPostId, asRevisionId, msOf } from "@xhire/common";
import { userEvent, waitFor } from "storybook/test";

import { PostMenu } from "@/components/posts/manage";
import type { LivePost } from "@/components/posts/schema";

/** The post the menu is for. */
const POST = asPostId("8d2f4a6c-1b3e-4d5f-9a7c-2e4f6a8b0c1d");

/** The post as the public reads it, published a week ago. */
const LIVE: LivePost = {
	slug: "hiring-in-egypt",
	publishAt: Date.now() - msOf("7d"),
	revisionId: asRevisionId("4b6d8f0a-2c4e-4f6a-8b0c-2d4f6a8c0e1f"),
};

/**
 * Presses what is tracked as `track` once it is drawn, in the story, its menu or its dialog:
 *   "post-menu" → the navbar's …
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
 * A post's menu, behind … in its editor's navbar: its version history, Unpublish while it is
 * live, and Delete post, each of the last two asked in a dialog first. Storybook has no server,
 * so unpublishing or deleting fails, in a toast, the dialog left open to try again. On the new
 * post page, before its first save, there is no menu. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Admin/Blog/Post menu",
	component: PostMenu,
	args: { postId: POST, live: LIVE, onHistory: () => undefined, onUnpublished: () => undefined },
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="flex h-80 justify-end bg-panel p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof PostMenu>;

export default meta;

/** A story of the menu. */
type Story = StoryObj<typeof meta>;

/** The … in the navbar. */
export const Closed: Story = {};

/** A published post's menu: history, Unpublish, then Delete post in red. */
export const Published: Story = { play: () => press("post-menu") };

/** A draft's menu: nothing to unpublish. */
export const Draft: Story = { args: { live: null }, play: () => press("post-menu") };

/** Unpublish asked first. */
export const UnpublishAsked: Story = {
	play: async () => {
		await press("post-menu");
		await press("unpublish-post");
	},
};

/** Unpublishing fails: a toast, the dialog open to try again. */
export const UnpublishFailed: Story = {
	play: async () => {
		await press("post-menu");
		await press("unpublish-post");
		await press("confirm-unpublish-post");
	},
};

/** Delete asked first, its action red. */
export const DeleteAsked: Story = {
	play: async () => {
		await press("post-menu");
		await press("delete-post");
	},
};

/** Deleting fails: a toast, the dialog open to try again. */
export const DeleteFailed: Story = {
	play: async () => {
		await press("post-menu");
		await press("delete-post");
		await press("confirm-delete-post");
	},
};

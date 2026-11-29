import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { NewPost } from "@/components/posts/create";

/**
 * The blog's primary action, New post, which opens the new post page: at the navbar's 24px and the
 * empty page's 28px. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Admin/Blog/New post",
	component: NewPost,
	args: { size: "sm" },
	argTypes: { size: { control: "inline-radio", options: ["sm", "md"] } },
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="flex justify-center bg-panel p-16">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof NewPost>;

export default meta;

/** A story of the button. */
type Story = StoryObj<typeof meta>;

/** In the navbar, at 24px. */
export const Navbar: Story = {};

/** On the blog's empty page, at the app's 28px. */
export const EmptyPage: Story = { args: { size: "md" } };

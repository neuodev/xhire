import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { VideoPlayer } from "@/components/common/player";
import { VIDEO } from "@/components/landing/assets";

/**
 * Our video player, as Linear's (DESIGN.md §9), on the landing page's explainer: framed as a test
 * call's video, or bare as the landing page's card frames it; paused, its controls stay, and
 * playing, they fade until the pointer is back. Its keys: k, m, p, f, > and <. Languages and themes
 * come from the toolbar.
 */
const meta = {
	title: "Common/Player",
	component: VideoPlayer,
	args: { src: VIDEO.src("en", "dark"), download: "xhire.mp4" },
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-3xl p-8">
				<div className="aspect-video">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof VideoPlayer>;

export default meta;

/** A story of the player. */
type Story = StoryObj<typeof meta>;

/** In its own frame, as a test call's video. */
export const Framed: Story = {};

/** Bare, for a page that frames it itself, as the landing page's card does. */
export const Bare: Story = { args: { bare: true } };

/** A video that fails to load: the controls stay, to try again. */
export const Missing: Story = { args: { src: "https://assets.xhire.net/video/missing.mp4" } };

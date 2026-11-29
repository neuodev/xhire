import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { Player } from "@/components/applicants/application/player";
import { VIDEO } from "@/components/landing/assets";

/**
 * An interview's video on an application's Screening and Technical tabs: the browser's own player,
 * framed as the video's place is, in the document's 768px column; paused when its tab hides. One
 * that fails to load keeps its frame and controls. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Applicants/Application/Player",
	component: Player,
	args: { src: VIDEO.src("en", "dark") },
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-3xl p-8">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Player>;

export default meta;

/** A story of the player. */
type Story = StoryObj<typeof meta>;

/** A video to play: the landing page's explainer stands for an interview's. */
export const Playing: Story = {};

/** A video that fails to load: its frame and controls stay. */
export const Missing: Story = { args: { src: "https://assets.xhire.net/video/missing.mp4" } };

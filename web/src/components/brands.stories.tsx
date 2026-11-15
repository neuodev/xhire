import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { GitHub, Google, LinkedIn } from "@/components/brands";

/** The brand marks, each at a 16px icon's size, on the page and on an ink chip. */
function Marks() {
	return (
		<div className="flex flex-col gap-4 text-ink">
			<div className="flex items-center gap-4">
				<LinkedIn className="size-4" />
				<LinkedIn className="size-4" mono />
				<GitHub className="size-4" />
				<Google className="size-4" />
			</div>
			<div className="flex w-fit items-center gap-4 rounded-pill bg-primary px-3 py-2 text-on-primary">
				<LinkedIn className="size-4" mono />
				<GitHub className="size-4" />
			</div>
		</div>
	);
}

/** The brand marks: LinkedIn in its blue and in the text colour, GitHub's, and Google's "G". */
const meta = {
	title: "Brands",
	component: Marks,
	decorators: [
		(Story) => (
			<div className="px-8 py-16">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Marks>;

export default meta;

/** Every mark: on the page, then the one-colour ones on an ink chip, where they turn white. */
export const All: StoryObj<typeof meta> = {};

import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";

import { Divider, type View, ViewSwitch } from "@/components/common/views";

/**
 * The switch between a page's list and its columns, as Linear's, after the hairline that parts it
 * from a toolbar's menus: the list pressed, or the columns; pressing the other switches it.
 * Languages and themes come from the toolbar.
 */
const meta = {
	title: "Common/Views",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="flex justify-end p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the switch. */
type Story = StoryObj<typeof meta>;

/** The switch after its divider, from `initial`, switching as it is pressed. */
function Switch({ initial }: { initial: View }) {
	const [view, setView] = useState(initial);
	return (
		<div className="flex items-center gap-2">
			<Divider />
			<ViewSwitch view={view} onPick={setView} track="story-view" />
		</div>
	);
}

/** The list shown. */
export const List: Story = { render: () => <Switch initial="list" /> };

/** The columns shown. */
export const Columns: Story = { render: () => <Switch initial="columns" /> };

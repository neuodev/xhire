import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { userEvent } from "storybook/test";

import { DisplayPopover, Setting, ShowEmpty } from "@/components/common/display";
import { Select } from "@/components/common/select";

/**
 * A list's or board's display menu, as Linear's: the sliders button, opened, with a setting's row
 * of its label and a select, then the switch for whether empty stages show, off or on. Each story
 * opens the menu as it loads. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Common/Display",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="flex h-96 justify-end p-6">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const button = canvasElement.querySelector<HTMLElement>('[data-track="story-display"]');
		if (button === null) throw new Error("The display button is not drawn");
		await userEvent.click(button);
	},
} satisfies Meta;

export default meta;

/** A story of the menu. */
type Story = StoryObj<typeof meta>;

/** The orders the sample setting picks from, a job's applicants' own. */
const ORDERS = ["newest", "experience", "salary"] as const;

/** The menu: an order to pick, and the empty stages' switch from `empty`, each changing as used. */
function Menu({ empty: initial }: { empty: boolean }) {
	const t = useTranslations("applicants.ordering");
	const id = useId();
	const [order, setOrder] = useState<string | null>("newest");
	const [empty, setEmpty] = useState(initial);
	return (
		<DisplayPopover track="story-display">
			<Setting id={id} label={t("label")}>
				<Select
					id={id}
					value={order}
					options={ORDERS.map((value) => ({ value, label: t(value) }))}
					onChange={setOrder}
					track="story-order"
					className="w-36"
				/>
			</Setting>
			<ShowEmpty checked={empty} onChange={setEmpty} track="story-show-empty" />
		</DisplayPopover>
	);
}

/** Empty stages hidden. */
export const EmptyHidden: Story = { render: () => <Menu empty={false} /> };

/** Empty stages shown. */
export const EmptyShown: Story = { render: () => <Menu empty /> };

/** Only the empty stages' switch, as a candidate's board shows it. */
export const SwitchOnly: Story = {
	render: () => (
		<DisplayPopover track="story-display">
			<ShowEmpty checked={false} onChange={() => undefined} track="story-show-empty" />
		</DisplayPopover>
	),
};

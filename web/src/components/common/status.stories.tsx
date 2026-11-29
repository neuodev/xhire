import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { type Status, StatusIcon } from "@/components/common/status";

/**
 * Where something stands, as Linear marks an issue's status: every status at the 14px of a row
 * and the 16px of a timeline, then each named for screen readers. Themes come from the toolbar.
 */
const meta = {
	title: "Common/Status",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the icon. */
type Story = StoryObj<typeof meta>;

/** Every status, from not started to finished. */
const STATUSES: readonly Status[] = [
	"backlog",
	"todo",
	"in-progress",
	"in-review",
	"done",
	"stopped",
];

/** Every status at `size`, each over its name. */
function Row({ size, label }: { size: "sm" | "md"; label: boolean }) {
	return (
		<ul className="flex items-center gap-6">
			{STATUSES.map((status) => (
				<Item key={status} status={status} size={size} label={label} />
			))}
		</ul>
	);
}

/** A status's icon over its name, named for screen readers with `label`. */
function Item({ status, size, label }: { status: Status; size: "sm" | "md"; label: boolean }) {
	return (
		<li className="flex flex-col items-center gap-2 text-body-sm text-mute">
			<StatusIcon status={status} size={size} label={label ? status : undefined} />
			{status}
		</li>
	);
}

/** At 14px, as in a row, a menu or a property: decoration. */
export const Small: Story = { render: () => <Row size="sm" label={false} /> };

/** At 16px, as on a timeline. */
export const Large: Story = { render: () => <Row size="md" label={false} /> };

/** Named, as an image screen readers hear, where nothing beside it says the status. */
export const Labelled: Story = { render: () => <Row size="sm" label /> };

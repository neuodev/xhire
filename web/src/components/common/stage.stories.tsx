import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { STAGES, type Stage } from "@xhire/common";
import { useTranslations } from "next-intl";

import { StageIcon } from "@/components/common/stage";

/**
 * Each stage's icon, as a group header and a board's lane head it, beside its name: reading the
 * CV, a video call, a task to hand in, code. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Common/Stage",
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

/** A stage's icon beside its name. */
function Item({ stage }: { stage: Stage }) {
	const t = useTranslations("billing.stages");
	return (
		<li className="flex items-center gap-2 text-ui-label text-ink">
			<StageIcon stage={stage} />
			{t(stage)}
		</li>
	);
}

/** Every stage, as they run. */
export const EveryStage: Story = {
	render: () => (
		<ul className="flex flex-col gap-3">
			{STAGES.map((stage) => (
				<Item key={stage} stage={stage} />
			))}
		</ul>
	),
};

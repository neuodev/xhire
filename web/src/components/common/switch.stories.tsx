import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Switch } from "@/components/common/switch";

/** The id the switch's label points at. */
const SWITCH_ID = "story-switch";

/**
 * The switch beside the label it is named by, as a company's early access has it, starting
 * `initial` and flipping as it is clicked or pressed with Space.
 */
function Labeled({ initial }: { initial: boolean }) {
	const t = useTranslations("admin.company");
	const [checked, setChecked] = useState(initial);
	return (
		<div className="flex items-center gap-3">
			<label htmlFor={SWITCH_ID} className="text-ui-label text-ink">
				{t("earlyAccess")}
			</label>
			<Switch id={SWITCH_ID} checked={checked} onChange={setChecked} track="story-switch" />
		</div>
	);
}

/**
 * Linear's on/off switch, off and on, each flipping as it is clicked: the knob slides, widening
 * while it is held, and the track crossfades. Languages (Arabic slides the other way) and themes
 * come from the toolbar.
 */
const meta = {
	title: "Common/Switch",
	component: Labeled,
	args: { initial: false },
	decorators: [
		(Story) => (
			<div className="flex p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Labeled>;

export default meta;

/** A story of the switch. */
type Story = StoryObj<typeof meta>;

/** Off: Linear's grey track, the knob at its start. */
export const Off: Story = {};

/** On: the primary track, the knob at its end. */
export const On: Story = { args: { initial: true } };

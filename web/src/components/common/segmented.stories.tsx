import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import type { SignUpType } from "@xhire/db/schemas";
import { Building2, User } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { type Segment, Segmented } from "@/components/common/segmented";

/** The control as sign-up uses it, in the toolbar's language, its side picked as it is clicked. */
function Picker({ value }: { value: SignUpType }) {
	const t = useTranslations("auth.signUp");
	const [picked, setPicked] = useState(value);
	const segments: Segment<SignUpType>[] = [
		{ value: "recruiter", label: t("types.recruiter"), icon: Building2 },
		{ value: "candidate", label: t("types.candidate"), icon: User },
	];
	return (
		<Segmented
			segments={segments}
			value={picked}
			label={t("type")}
			track="story"
			onChange={(type) => setPicked(type)}
		/>
	);
}

/** Linear's segmented control: one side always picked, the arrow keys moving it. */
const meta = {
	title: "Common/Segmented",
	component: Picker,
	args: { value: "recruiter" },
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-[360px] px-8 py-16">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Picker>;

export default meta;

/** A story of the control. */
type Story = StoryObj<typeof meta>;

/** The first side picked. */
export const FirstPicked: Story = {};

/** The second side picked. */
export const SecondPicked: Story = { args: { value: "candidate" } };

/** Labels long for their sides: the control in a column 192px wide, the app's narrowest sidebar. */
export const Narrow: Story = {
	decorators: [
		(Story) => (
			<div className="w-48">
				<Story />
			</div>
		),
	],
};

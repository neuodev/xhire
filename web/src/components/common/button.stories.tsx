import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";

import { Button } from "@/components/common/button";

/** A button labelled with sign-up's copy, in the toolbar's language. */
function Labelled({ label, ...props }: ComponentProps<typeof Button> & { label: Label }) {
	const t = useTranslations("auth");
	return <Button {...props}>{t(label)}</Button>;
}

/** The copy a story's button reads. */
type Label = "signUp.submit" | "code.resend" | "signUp.confirm.action";

/** DESIGN.md's buttons: each variant and size, idle, busy and disabled. */
const meta = {
	title: "Common/Button",
	component: Labelled,
	args: { label: "signUp.submit", variant: "primary", size: "md", track: "story" },
	argTypes: {
		variant: { control: "inline-radio", options: ["primary", "secondary", "ghost", "danger"] },
		size: { control: "inline-radio", options: ["lg", "md"] },
	},
	decorators: [
		(Story) => (
			<div className="flex items-center gap-3 px-8 py-16">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Labelled>;

export default meta;

/** A story of the button. */
type Story = StoryObj<typeof meta>;

/** The app's button, filled in ink. */
export const Primary: Story = {};

/** On the control's fill, edged by its ring. */
export const Secondary: Story = { args: { variant: "secondary" } };

/** No fill until hovered. */
export const Ghost: Story = { args: { variant: "ghost", label: "code.resend" } };

/** Red, for what cannot be undone. */
export const Danger: Story = { args: { variant: "danger", label: "signUp.confirm.action" } };

/** The marketing pill. */
export const Large: Story = { args: { size: "lg" } };

/** Its action under way: a spinner before the label, at full strength. */
export const Busy: Story = { args: { busy: true } };

/** A ghost button under way, as Send a new code sends. */
export const GhostBusy: Story = { args: { variant: "ghost", busy: true, label: "code.resend" } };

/** Unavailable: faded. */
export const Disabled: Story = { args: { disabled: true } };

/** An icon alone, named for screen readers. */
export const Icon: Story = {
	render: () => (
		<Button size="icon" variant="ghost" aria-label="+" track="story">
			<Plus className="size-4" />
		</Button>
	),
};

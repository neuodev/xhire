import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Shimmer } from "@/components/common/shimmer";

/**
 * A loading verb, shimmering: short, long, and changing from one step to the next. Each says the
 * call's own copy (call.preparing), so the toolbar's language switches it as it does the app.
 */
const meta = {
	title: "Common/Shimmer",
	component: Shimmer,
	args: { children: null, className: "text-body-md" },
	decorators: [
		(Story) => (
			<div className="grid min-h-dvh place-items-center bg-canvas">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Shimmer>;

export default meta;

/** A story of the verb. */
type Story = StoryObj<typeof meta>;

/** The preparing screen's steps, each a key of call.preparing. */
const STEPS = ["assistant", "editor", "question", "repository"] as const;

/** One short verb: the assistant getting ready. */
export const Short: Story = {
	render: ({ className }) => {
		const t = useTranslations("call.preparing");
		return <Shimmer className={className}>{t("assistant")}</Shimmer>;
	},
};

/** A verb on one long line, to see the sweep cross it: the assistant, then how long it can take. */
export const Long: Story = {
	render: ({ className }) => {
		const t = useTranslations("call.preparing");
		return <Shimmer className={className}>{`${t("assistant")} ${t("slow")}`}</Shimmer>;
	},
};

/** How long each step of Changing shows, in ms. */
const STEP_MS = 2_000;

/** The verb of each step in turn, every STEP_MS, keyed by its step so it crossfades. */
function ChangingVerb({ className }: { className?: string }) {
	const t = useTranslations("call.preparing");
	const [index, setIndex] = useState(0);
	useEffect(() => {
		const timer = setInterval(() => setIndex((current) => current + 1), STEP_MS);
		return () => clearInterval(timer);
	}, []);
	const step = STEPS.at(index % STEPS.length);
	if (step === undefined) return null;
	return (
		<Shimmer key={step} className={className}>
			{t(step)}
		</Shimmer>
	);
}

/** The verb crossfading as its step changes. */
export const Changing: Story = {
	render: ({ className }) => <ChangingVerb className={className} />,
};

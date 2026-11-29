import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useTranslations } from "next-intl";

import { AuthCard } from "@/components/auth/card";
import { EmailField } from "@/components/auth/email";
import { AuthScreen } from "@/components/auth/screen";
import { Button } from "@/components/common/button";

/**
 * The screen with a card on it, in the toolbar's language: reset's title and its email field, or,
 * with `description`, onboarding's company step's title and the longer line under it.
 */
function Screen({ description }: { description: boolean }) {
	return (
		<AuthScreen>
			<Card description={description} />
		</AuthScreen>
	);
}

/** The card the screen holds: reset's, or onboarding's company step's with its line. */
function Card({ description }: { description: boolean }) {
	const t = useTranslations();
	if (!description) {
		return (
			<AuthCard title={t("auth.reset.title")}>
				<Form />
			</AuthCard>
		);
	}
	return (
		<AuthCard
			title={t("onboarding.company.title")}
			description={t("onboarding.company.description")}
		>
			<Form />
		</AuthCard>
	);
}

/** The card's form: an empty email, then its button. Typing and sending do nothing. */
function Form() {
	const t = useTranslations("auth");
	return (
		<div className="flex flex-col gap-3">
			<EmailField value="" error={undefined} focused={false} onChange={() => {}} />
			<Button track="story" className="w-full">
				{t("reset.send")}
			</Button>
		</div>
	);
}

/**
 * The page sign-in, sign-up, onboarding and New company lay their card on: the logo leading home
 * at the top, the card under it, both in the middle of the panel. Languages and themes come from
 * the toolbar.
 */
const meta = {
	title: "Auth/Screen",
	component: Screen,
	args: { description: false },
} satisfies Meta<typeof Screen>;

export default meta;

/** A story of the screen. */
type Story = StoryObj<typeof meta>;

/** A card with a title alone: the logo, then the card, in the middle. */
export const WithCard: Story = {};

/** A card with a line under its title, which wraps within the card's width. */
export const WithDescription: Story = { args: { description: true } };

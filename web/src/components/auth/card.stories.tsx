import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { AuthCard, AuthFoot, AuthLink } from "@/components/auth/card";
import { Field } from "@/components/common/field";
import { Input } from "@/components/common/input";

/**
 * The card with sign-up's title and one field, in the toolbar's language; `foot` adds its line,
 * and `description` the line under the title, as onboarding's steps have. The field holds what is
 * typed, as the form's do, so it takes the typed text's direction.
 */
function Card({ foot, description }: { foot: boolean; description: boolean }) {
	const t = useTranslations("auth");
	const nameStepCopy = useTranslations("onboarding.name");
	const [email, setEmail] = useState("");
	const descriptionText = description ? nameStepCopy("description") : undefined;
	return (
		<AuthCard title={t("signUp.title")} description={descriptionText} foot={<Foot show={foot} />}>
			<Field id="email" label={t("email")}>
				<Input
					id="email"
					value={email}
					onChange={(event) => setEmail(event.target.value)}
					placeholder={t("emailSample")}
				/>
			</Field>
		</AuthCard>
	);
}

/** The line under the card, and its link. */
function Foot({ show }: { show: boolean }) {
	const t = useTranslations("auth.signUp");
	if (!show) return null;
	return (
		<AuthFoot text={t("haveAccount")}>
			<AuthLink href="/sign-in" track="sign-in-instead">
				{t("signIn")}
			</AuthLink>
		</AuthFoot>
	);
}

/** A sign-up or sign-in screen's frame: its title, its card, and what goes under it. */
const meta = {
	title: "Auth/Card",
	component: Card,
	args: { foot: false, description: false },
	decorators: [
		(Story) => (
			<div className="flex min-h-dvh items-center justify-center bg-panel px-6 py-12">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Card>;

export default meta;

/** A story of the card. */
type Story = StoryObj<typeof meta>;

/** The title and the card alone. */
export const Plain: Story = {};

/** With a line under the card. */
export const WithFoot: Story = { args: { foot: true } };

/** With a line under the title. */
export const WithDescription: Story = { args: { description: true } };

/** An email longer than the card, as one a code is sent to may be. */
const LONG_EMAIL = "abdelrahman.mostafa.abdelaziz.elsayed@engineering.xhire-technologies.net";

/**
 * The card as the code's screen fills it: the line under the title names a long email, broken
 * where it must to stay in the card's width, and the field holds it, scrolled.
 */
function LongCard() {
	const t = useTranslations("auth");
	const [email, setEmail] = useState(LONG_EMAIL);
	return (
		<AuthCard
			title={t("code.reset-password.title")}
			description={`${t("code.reset-password.sent")} ${LONG_EMAIL}`}
			foot={<Foot show />}
		>
			<Field id="email" label={t("email")}>
				<Input id="email" value={email} onChange={(event) => setEmail(event.target.value)} />
			</Field>
		</AuthCard>
	);
}

/** A long email in the line under the title and in the field, the foot under them. */
export const LongContent: StoryObj<typeof LongCard> = { render: () => <LongCard /> };

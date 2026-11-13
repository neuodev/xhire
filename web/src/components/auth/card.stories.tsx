import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { AuthCard } from "@/components/auth/card";
import { Field } from "@/components/common/field";
import { Input } from "@/components/common/input";

/**
 * The card with sign-up's title and one field, in the toolbar's language; `foot` adds its line.
 * The field holds what is typed, as the form's do, so it takes the typed text's direction.
 */
function Card({ foot }: { foot: boolean }) {
	const t = useTranslations("auth.signUp");
	const [email, setEmail] = useState("");
	return (
		<AuthCard title={t("title")} foot={<Foot show={foot} />}>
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

/** The line under the card. */
function Foot({ show }: { show: boolean }) {
	const t = useTranslations("auth.signUp");
	if (!show) return null;
	return <p className="text-menu text-tertiary">{t("haveAccount")}</p>;
}

/** A sign-up or sign-in screen's frame: its title, its card, and what goes under it. */
const meta = {
	title: "Auth/Card",
	component: Card,
	args: { foot: false },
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

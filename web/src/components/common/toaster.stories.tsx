import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { toast } from "sonner";

import { AuthLink } from "@/components/auth/card";

/** The kinds of toast a story shows. */
type Kind = "success" | "error" | "action" | "long";

/** A toast that stays on screen, as a story shows it. */
const KEPT = { duration: Number.POSITIVE_INFINITY };

/**
 * A toast of `kind`, in the toolbar's language, shown as the story opens, in the Toaster
 * (components/common/toaster.tsx) Storybook's frame renders as the root layout does.
 */
function Toasts({ kind }: { kind: Kind }) {
	const t = useTranslations("auth");
	useEffect(() => {
		if (kind === "success") toast.success(t("code.resent"), KEPT);
		if (kind === "error") toast.error(t("code.wrong"), KEPT);
		if (kind === "long") toast.error(t("errors.email"), KEPT);
		if (kind === "action") {
			const action = (
				<AuthLink href="/sign-in" track="sign-in-taken">
					{t("signUp.signIn")}
				</AuthLink>
			);
			toast.error(t("signUp.errors.taken"), { ...KEPT, action });
		}
	}, [kind, t]);
	return null;
}

/** DESIGN.md's toast, at the page's bottom end: bottom right in English, bottom left in Arabic. */
const meta = {
	title: "Common/Toaster",
	component: Toasts,
	args: { kind: "success" },
} satisfies Meta<typeof Toasts>;

export default meta;

/** A story of the toasts. */
type Story = StoryObj<typeof meta>;

/** A success: a check in ink. */
export const Success: Story = {};

/** An error: an alert in the error's colour. */
export const Failure: Story = { args: { kind: "error" } };

/** An error with a link at its end. */
export const WithAction: Story = { args: { kind: "action" } };

/** A longer message, holding an email in the other direction. */
export const Long: Story = { args: { kind: "long" } };

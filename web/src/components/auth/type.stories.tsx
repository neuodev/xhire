import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { toast } from "sonner";

import { GoogleSignupCard } from "@/components/auth/type";
import { ToastAction } from "@/components/common/toaster";

/** Our failure to make the account, as the page shows it: the toast with Try again, kept on screen. */
function FailedAnswer() {
	const t = useTranslations("auth.google");
	useEffect(() => {
		const action = (
			<ToastAction track="retry-google-signup" onClick={() => {}}>
				{t("retry")}
			</ToastAction>
		);
		toast.error(t("createFailed"), { duration: Number.POSITIVE_INFINITY, action });
	}, [t]);
	return null;
}

/** The question after Google, when sign-in's email has no account yet, in each of its states, as stills. */
const meta = {
	title: "Auth/Google sign-up",
	component: GoogleSignupCard,
	args: {
		email: "galal@xhire.net",
		type: "recruiter",
		busy: false,
		onType: () => {},
		onCreate: () => {},
		onOtherAccount: () => {},
	},
	decorators: [
		(Story) => (
			<div className="flex min-h-dvh items-center justify-center bg-panel px-6 py-12">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof GoogleSignupCard>;

export default meta;

/** A story of the question's card. */
type Story = StoryObj<typeof meta>;

/** From a recruiter's page, or nowhere we can tell: For companies picked. */
export const ForCompanies: Story = {};

/** From a job they applied to: For candidates picked. */
export const ForCandidates: Story = { args: { type: "candidate" } };

/** Creating the account: busy until onboarding shows. */
export const Creating: Story = { args: { busy: true } };

/** Our side failed: the button ready again, and the toast whose Try again sends the same choice. */
export const Failed: Story = {
	decorators: [
		(Story) => (
			<>
				<Story />
				<FailedAnswer />
			</>
		),
	],
};

/** A long email: it wraps under the title rather than widening the card. */
export const LongEmail: Story = {
	args: { email: "abdelrahman.mohamed.elsayed.hassan@engineering.xhire.net" },
};

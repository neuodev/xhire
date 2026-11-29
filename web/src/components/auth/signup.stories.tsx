import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useTranslations } from "next-intl";
import { type ComponentProps, type ReactNode, useEffect } from "react";
import { toast } from "sonner";

import { AuthLink } from "@/components/auth/card";
import type { SignUpForm } from "@/components/auth/schema";
import { SignUpCard, type SignUpFormState } from "@/components/auth/signup";

/** A toast that stays on screen, as a story shows it. */
const KEPT = { duration: Number.POSITIVE_INFINITY };

/** A company's account, typed in, as every state past the empty one has it. */
const TYPED: SignUpForm = {
	type: "recruiter",
	email: "galal@xhire.net",
	password: "correct horse",
};

/**
 * A form drawn as it is in one state: its values and each field's error. Typing and submitting do
 * nothing, as the story is a still.
 */
function buildForm({
	state,
	errors = {},
}: { state: SignUpForm } & Partial<Pick<SignUpFormState, "errors">>): SignUpFormState {
	return { state, errors, set: () => {}, handleSubmit: (event) => event.preventDefault() };
}

/** The server's answers that show as a toast, as the keys of their copy (auth.*). */
type AnswerKey = "signUp.errors.failed" | "limited" | "code.capped";

/** The server's answer, as the page shows it: a toast, kept on screen. */
function Answer({ message }: { message: AnswerKey }) {
	const t = useTranslations("auth");
	useEffect(() => {
		toast.error(t(message), KEPT);
	}, [t, message]);
	return null;
}

/** The answer for an email that has an account: its toast, kept on screen, offering to sign in. */
function TakenAnswer() {
	const t = useTranslations("auth.signUp");
	useEffect(() => {
		const action = (
			<AuthLink href="/sign-in" track="sign-in-taken">
				{t("signIn")}
			</AuthLink>
		);
		toast.error(t("errors.taken"), { ...KEPT, action });
	}, [t]);
	return null;
}

/** The card, For companies, with the line under its title that Google's return leaves when the email is a candidate's. */
function TakenCard(card: ComponentProps<typeof SignUpCard>) {
	const t = useTranslations("auth.google");
	return <SignUpCard {...card} description={t("taken", { type: "recruiter" })} />;
}

/** A story's decorators that show the server's answer, a toast, beside the card. */
function withToast(answer: ReactNode): Story["decorators"] {
	return [
		(Story) => (
			<>
				<Story />
				{answer}
			</>
		),
	];
}

/** The sign-up card in each of its states, as stills (the code screen is Auth/Code's). */
const meta = {
	title: "Auth/Sign up",
	component: SignUpCard,
	args: {
		form: buildForm({ state: { type: "recruiter", email: "", password: "" } }),
		taken: false,
		focused: false,
		back: null,
		leaving: false,
		confirming: false,
		onGoogle: () => {},
		onCreate: async () => true,
		onCancel: () => {},
	},
	decorators: [
		(Story) => (
			<div className="flex min-h-dvh items-center justify-center bg-panel px-6 py-12">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof SignUpCard>;

export default meta;

/** A story of the sign-up card. */
type Story = StoryObj<typeof meta>;

/** As it opens from anywhere but a candidate's page: For companies. */
export const ForCompanies: Story = {};

/** As it opens from a candidate's page, a job's say: For candidates. */
export const ForCandidates: Story = {
	args: { form: buildForm({ state: { type: "candidate", email: "", password: "" } }) },
};

/** Filled in, ready to create the account. */
export const Filled: Story = { args: { form: buildForm({ state: TYPED }) } };

/** Create account pressed with a partial email and a short password: each field's error under it. */
export const Invalid: Story = {
	args: {
		form: buildForm({
			state: { type: "recruiter", email: "galal@xhire", password: "abc" },
			errors: { email: "email", password: "short" },
		}),
	},
};

/** An email and a password longer than their fields, each scrolled within its own. */
export const LongValues: Story = {
	args: {
		form: buildForm({
			state: {
				...TYPED,
				email: "mohamed.abdelrahman.elsayed.hassanein.elmasry@xhire.net",
				password: "correct horse battery staple and a few more words",
			},
		}),
	},
};

/** The dialog that confirms a company's account, as its type cannot change. */
export const ConfirmCompany: Story = {
	args: { form: buildForm({ state: TYPED }), confirming: true },
};

/** The dialog that confirms a candidate's account. */
export const ConfirmCandidate: Story = {
	args: { form: buildForm({ state: { ...TYPED, type: "candidate" } }), confirming: true },
};

/** The code failed to send: the dialog stays open to try again, and the toast. */
export const SendFailed: Story = {
	args: { form: buildForm({ state: TYPED }), confirming: true },
	decorators: withToast(<Answer message="signUp.errors.failed" />),
};

/** The email has an account: the field marked until it changes, and the toast offering to sign in. */
export const Taken: Story = {
	args: { form: buildForm({ state: TYPED }), taken: true },
	decorators: withToast(<TakenAnswer />),
};

/** Too many tries: the toast, the fields kept. */
export const Limited: Story = {
	args: { form: buildForm({ state: TYPED }) },
	decorators: withToast(<Answer message="limited" />),
};

/** The hour's codes for the email all sent: the toast, the fields kept. */
export const Capped: Story = {
	args: { form: buildForm({ state: TYPED }) },
	decorators: withToast(<Answer message="code.capped" />),
};

/** Leaving for Google, as Try again after Google failed does: busy until Google's page opens. */
export const LeavingForGoogle: Story = { args: { leaving: true } };

/** Back from Google as a company, the email a candidate's: the line under the title. */
export const GoogleTaken: Story = { render: (args) => <TakenCard {...args} /> };

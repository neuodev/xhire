import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { SignUp } from "@/components/auth/signup";

/** Signing up's account form, opening on each side (code.stories.tsx shows the code's screen). */
const meta = {
	title: "Auth/Sign up",
	component: SignUp,
	/** The App Router, which the code's screen, a click away, navigates with. */
	parameters: { nextjs: { appDirectory: true } },
	args: {
		type: "recruiter",
		back: null,
		signUp: async () => "sent",
		confirmEmail: async () => ({ status: "wrong" }),
	},
	decorators: [
		(Story) => (
			<div className="flex min-h-dvh items-center justify-center bg-panel px-6 py-12">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof SignUp>;

export default meta;

/** A story of the sign-up. */
type Story = StoryObj<typeof meta>;

/** Opening on For companies. */
export const ForCompanies: Story = {};

/** Opening on For candidates, as from a candidate's page. */
export const ForCandidates: Story = { args: { type: "candidate" } };

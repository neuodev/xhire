import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useTranslations } from "next-intl";

import { Notice, Over } from "@/components/call/endings";

/**
 * The screens a call leaves the candidate on, each as call.tsx shows it for its ending, in the
 * call's own copy, so the toolbar's language switches them as it does the app.
 */
const meta = {
	title: "Call/Endings",
	component: Over,
	args: { message: "", back: "#" },
	decorators: [
		(Story) => (
			<div className="flex h-dvh flex-col">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Over>;

export default meta;

/** A story of an ending. */
type Story = StoryObj<typeof meta>;

/** The endings the candidate cannot go on from, by their copy's key. */
type Final = "finished" | "filled";

/** The endings the candidate can join again from, and the button's key for each. */
type Retryable = { ending: "paused" | "failed" | "unavailable"; action: "rejoin" | "retry" };

/** An ending with only the way back to the application. */
function Final({ ending }: { ending: Final }) {
	const t = useTranslations("call");
	return <Over message={t(ending)} back="#" />;
}

/** An ending with the button that joins again. */
function Retry({ ending, action }: Retryable) {
	const t = useTranslations("call");
	return <Notice message={t(ending)} action={t(action)} onAction={() => undefined} />;
}

/** The agent finished the interview: the way back to the application. */
export const Finished: Story = { render: () => <Final ending="finished" /> };

/** No seat was left in the round as the candidate joined. */
export const Filled: Story = { render: () => <Final ending="filled" /> };

/** The camera stayed off too long: the call ended, and they can rejoin. */
export const Paused: Story = { render: () => <Retry ending="paused" action="rejoin" /> };

/** The connection dropped, or the call could not open: they can try again. */
export const Failed: Story = { render: () => <Retry ending="failed" action="retry" /> };

/** The assistant never joined: they can try again in a few minutes. */
export const Unavailable: Story = { render: () => <Retry ending="unavailable" action="retry" /> };

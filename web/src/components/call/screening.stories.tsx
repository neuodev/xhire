import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { type Duration, sleep, type VoiceSetup } from "@xhire/common";
import { useTranslations } from "next-intl";

import { ScreeningCall } from "@/components/call/screening";
import type { JoinAnswer } from "@/server/calls";

/**
 * The screening interview's page, from the moment it opens to the moment the call would open: its
 * assistant waking (fast, cold, or failing), the lobby with the real camera and microphone, and
 * what a join answers (no seat left, the call failing, or the assistant taking long to wake again).
 * The server is played by the stories: `prepare` and `connect` wait, then answer or fail, as the
 * real ones (server/calls.ts) would. A join that opens the call needs LiveKit, so none does here:
 * the room's own stories show it. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Call/Screening",
	parameters: { nextjs: { appDirectory: true } },
} satisfies Meta;

export default meta;

/** A story of the page. */
type Story = StoryObj<typeof meta>;

/** How long a container already running takes to answer. */
const WARM: Duration = "1s";

/** How long a container starting cold takes: past the 10 s after which the screen says so. */
const COLD: Duration = "15s";

/** A `prepare` that wakes the assistant in `duration`. */
function wakeIn(duration: Duration): () => Promise<void> {
	return () => sleep(duration);
}

/** A `prepare` that fails after `duration`: every container full, as the server would throw. */
function failWakeIn(duration: Duration): () => Promise<void> {
	return async () => {
		await sleep(duration);
		throw new Error("Every agent container is full");
	};
}

/** A `connect` that answers `answer` after `duration`. */
function answerIn(
	duration: Duration,
	answer: JoinAnswer,
): (voice: VoiceSetup) => Promise<JoinAnswer> {
	return async () => {
		await sleep(duration);
		return answer;
	};
}

/** A `connect` that fails after `duration`: no voice agent could be assigned for the call. */
function failJoinIn(duration: Duration): (voice: VoiceSetup) => Promise<JoinAnswer> {
	return async () => {
		await sleep(duration);
		throw new Error("No voice agent for the call: 500 Every agent container is full");
	};
}

/**
 * A `connect` that never answers, so a story's join stays in the room, the agent's disc connecting:
 * as far as a call goes without LiveKit to connect to.
 */
function joinWaiting(_voice: VoiceSetup): Promise<JoinAnswer> {
	return new Promise(() => {});
}

/** The page as the screening interview's route renders it, with the server the story plays. */
function Page({
	prepare,
	connect,
}: {
	prepare: () => Promise<void>;
	connect: (voice: VoiceSetup) => Promise<JoinAnswer>;
}) {
	const t = useTranslations("interviews");
	return (
		<ScreeningCall
			prepare={prepare}
			connect={connect}
			title={t("screening")}
			progress={null}
			back="#"
			userAgent={navigator.userAgent}
		/>
	);
}

/**
 * The assistant wakes in a second, as a running container answers, then the lobby; joining opens the
 * room, the agent's disc connecting.
 */
export const AssistantWarm: Story = {
	render: () => <Page prepare={wakeIn(WARM)} connect={joinWaiting} />,
};

/** The assistant wakes cold: past 10 s, the screen says it can take up to a minute, then the lobby. */
export const AssistantCold: Story = {
	render: () => <Page prepare={wakeIn(COLD)} connect={joinWaiting} />,
};

/** Waking the assistant fails: the lobby shows all the same, as the join tries again. */
export const AssistantFailed: Story = {
	render: () => <Page prepare={failWakeIn(WARM)} connect={failJoinIn(WARM)} />,
};

/** Joining finds no seat left in the round: the call is over, with the way back. */
export const JoinFilled: Story = {
	render: () => <Page prepare={wakeIn(WARM)} connect={answerIn(WARM, "filled")} />,
};

/** Joining fails, no voice agent could be assigned: the way to try again. */
export const JoinFailed: Story = {
	render: () => <Page prepare={wakeIn(WARM)} connect={failJoinIn(WARM)} />,
};

/**
 * Joining after the assistant went to sleep in the lobby: the call shows, the agent's disc
 * connecting while its container wakes again, then the join fails, as none could be woken.
 */
export const JoinSlow: Story = {
	render: () => <Page prepare={wakeIn(WARM)} connect={failJoinIn(COLD)} />,
};

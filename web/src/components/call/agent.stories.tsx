import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useEffect, useState } from "react";

import { AgentConnecting, AgentDisc, type Emphasis } from "@/components/call/agent";
import type { OrbState } from "@/components/call/orb";

/**
 * The agent's disc in each of its states. `Agent` reads these from the call; the disc below takes
 * them as controls, so each can be looked at, and changed, without a call.
 */
const meta = {
	title: "Call/Agent",
	component: AgentDisc,
	args: { size: "large", digesting: false, speaking: false, level: 0, emphasis: "opacity" },
	argTypes: {
		size: { control: "inline-radio", options: ["large", "small"] },
		emphasis: { control: "inline-radio", options: ["opacity", "color", "both"] },
		level: { control: { type: "range", min: 0, max: 1, step: 0.05 } },
	},
	decorators: [
		(Story) => (
			<div className="grid min-h-dvh place-items-center">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof AgentDisc>;

export default meta;

/** A story of the disc. */
type Story = StoryObj<typeof meta>;

/** How often the made-up voice changes, in ms: as often as LiveKit reports a real one. */
const VOICE_STEP_MS = 50;

/** How long one made-up syllable lasts, in steps of VOICE_STEP_MS: 4 × 50 = 200 ms. */
const STEPS_PER_SYLLABLE = 4;

/** How long a made-up phrase runs before its pause, in syllables. */
const SYLLABLES_PER_PHRASE = 12;

/** How many syllables a pause lasts: 2 × 200 ms = 400 ms. */
const SYLLABLES_PER_PAUSE = 2;

/**
 * A made-up voice's loudness at this step, 0 to 1, as Storybook has no call to hear: syllables of
 * changing strength in phrases, each with a short silence after it. Each syllable rises and falls
 * on half a sine.
 */
function fakeLoudness(step: number): number {
	const syllable = Math.floor(step / STEPS_PER_SYLLABLE);
	const place = syllable % (SYLLABLES_PER_PHRASE + SYLLABLES_PER_PAUSE);
	if (place >= SYLLABLES_PER_PHRASE) return 0;
	const within = (step % STEPS_PER_SYLLABLE) / STEPS_PER_SYLLABLE;
	const strength = 0.45 + 0.55 * Math.abs(Math.sin(syllable * 1.7));
	return strength * Math.sin(within * Math.PI);
}

/** The disc as it speaks, following the made-up voice. */
function Dancing({ size }: { size: "large" | "small" }) {
	const [step, setStep] = useState(0);

	/** Moves the voice on, for as long as the story is open. */
	useEffect(() => {
		const timer = setInterval(() => setStep((current) => current + 1), VOICE_STEP_MS);
		return () => clearInterval(timer);
	}, []);

	return <AgentDisc size={size} digesting={false} speaking level={fakeLoudness(step)} />;
}

/** How many steps of VOICE_STEP_MS each state of the cycle lasts: 60 × 50 = 3 seconds. */
const STEPS_PER_STATE = 60;

/** How many states the cycle moves through. */
const STATES_PER_CYCLE = 3;

/** The ways of stepping the colour, side by side, by their control's value. */
const EMPHASES: { emphasis: Emphasis; name: string }[] = [
	{ emphasis: "opacity", name: "Opacity" },
	{ emphasis: "color", name: "Color" },
	{ emphasis: "both", name: "Both" },
];

/** The state of the cycle at this step: waiting, thinking, then talking, 3 seconds each. */
function stateAt(step: number): OrbState {
	const turn = Math.floor(step / STEPS_PER_STATE) % STATES_PER_CYCLE;
	if (turn === 0) return "waiting";
	if (turn === 1) return "thinking";
	return "talking";
}

/** One way of stepping the colour, moved through the cycle's state. */
function Variant({
	name,
	emphasis,
	state,
	level,
}: {
	name: string;
	emphasis: Emphasis;
	state: OrbState;
	level: number;
}) {
	return (
		<figure className="flex flex-col items-center gap-3">
			<AgentDisc
				size="large"
				emphasis={emphasis}
				digesting={state === "thinking"}
				speaking={state === "talking"}
				level={level}
			/>
			<figcaption className="text-body-sm text-mute">{name}</figcaption>
		</figure>
	);
}

/** The three ways side by side, moving through waiting, thinking and talking together. */
function Cycle() {
	const [step, setStep] = useState(0);

	/** Moves the cycle on, for as long as the story is open. */
	useEffect(() => {
		const timer = setInterval(() => setStep((current) => current + 1), VOICE_STEP_MS);
		return () => clearInterval(timer);
	}, []);

	const state = stateAt(step);
	return (
		<div dir="ltr" className="flex flex-col items-center gap-10">
			<p className="text-body-md text-ink">{state}</p>
			<div className="flex gap-14">
				{EMPHASES.map(({ emphasis, name }) => (
					<Variant
						key={emphasis}
						name={name}
						emphasis={emphasis}
						state={state}
						level={fakeLoudness(step)}
					/>
				))}
			</div>
		</div>
	);
}

/** The three ways of stepping the colour, cycling through the states. */
export const ColorThroughStates: Story = { render: () => <Cycle /> };

/** Listening, or waiting for the candidate's answer: a light drift. */
export const Waiting: Story = {};

/** Working on something the candidate cannot hear yet: a medium drift and a pulsing ring. */
export const Thinking: Story = { args: { digesting: true } };

/** The drift at the size of the technical call's pane. */
export const ThinkingSmall: Story = { args: { digesting: true, size: "small" } };

/** Speaking at one loudness: drag `level` to see what it does. */
export const Speaking: Story = { args: { speaking: true, level: 0.5 } };

/** Speaking, following a made-up voice, as there is no call here to hear. */
export const SpeakingWithVoice: Story = {
	render: ({ size }) => <Dancing size={size} />,
};

/** The same at the size of the technical call's pane. */
export const SpeakingWithVoiceSmall: Story = {
	args: { size: "small" },
	render: ({ size }) => <Dancing size={size} />,
};

/** Not in the room yet. */
export const Connecting: Story = { render: ({ size }) => <AgentConnecting size={size} /> };

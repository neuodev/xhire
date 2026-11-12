import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import type { VoiceSetup } from "@xhire/common";
import { useState } from "react";

import { buildStartingSetup, type SetupKind } from "@/components/dev/setup";
import { VoiceFields } from "@/components/voice/fields";

/**
 * What a call talks through, as its fields: each kind with its own parts, starting on that kind's
 * first ones (buildStartingSetup). Picking a part, or another kind, changes them as it would in the
 * playground's form and development's dialog. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Voice/Fields",
	render: ({ kind }) => <Fields kind={kind} />,
	args: { kind: "pipeline" },
	argTypes: {
		kind: {
			control: "select",
			options: ["pipeline", "realtime", "live", "gemini", "gemini-thinking"],
		},
	},
	decorators: [
		(Story) => (
			<div className="mx-auto flex max-w-md flex-col gap-4 p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<{ kind: SetupKind }>;

export default meta;

/** A story of the fields. */
type Story = StoryObj<typeof meta>;

/** The fields, starting on `kind`'s first parts, each pick kept. */
function Fields({ kind }: { kind: SetupKind }) {
	const [setup, setSetup] = useState<VoiceSetup>(() => buildStartingSetup(kind));
	return <VoiceFields setup={setup} onChange={setSetup} />;
}

/** Speech-to-text, an LLM and text-to-speech: the setup every candidate's call runs on. */
export const Pipeline: Story = {};

/** OpenAI's Realtime model and its voice. */
export const Realtime: Story = { args: { kind: "realtime" } };

/** OpenAI's Live model and its voice. */
export const Live: Story = { args: { kind: "live" } };

/** A Gemini Live model and its voice, searchable. */
export const Gemini: Story = { args: { kind: "gemini" } };

/** Gemini's thinking model: its voice and how much it thinks. */
export const GeminiThinking: Story = { args: { kind: "gemini-thinking" } };

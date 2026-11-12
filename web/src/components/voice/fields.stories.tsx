import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import type { VoiceSetup } from "@xhire/common";
import { useState } from "react";

import { buildStartingSetup, type SetupKind } from "@/components/dev/setup";
import { SettingsRows } from "@/components/settings";
import { type FieldLayout, VoiceFields } from "@/components/voice/fields";

/**
 * What a call talks through, as its fields: each kind with its own parts, starting on that kind's
 * first ones (buildStartingSetup), as a settings card's rows (the test call's page) or stacked
 * fields (development's dialog). Picking a part, or another kind, changes them as it would there.
 * Languages and themes come from the toolbar.
 */
const meta = {
	title: "Voice/Fields",
	render: ({ kind, layout }) => <Fields kind={kind} layout={layout} />,
	args: { kind: "pipeline", layout: "rows" },
	argTypes: {
		kind: {
			control: "select",
			options: ["pipeline", "realtime", "live", "gemini", "gemini-thinking"],
		},
		layout: { control: "inline-radio", options: ["rows", "fields"] },
	},
	decorators: [
		(Story) => (
			<div className="mx-auto flex max-w-160 flex-col gap-4 p-8">
				<Story />
			</div>
		),
	],
} satisfies Meta<{ kind: SetupKind; layout: FieldLayout }>;

export default meta;

/** A story of the fields. */
type Story = StoryObj<typeof meta>;

/** The fields, starting on `kind`'s first parts, each pick kept, laid out as `layout`. */
function Fields({ kind, layout }: { kind: SetupKind; layout: FieldLayout }) {
	const [setup, setSetup] = useState<VoiceSetup>(() => buildStartingSetup(kind));
	const fields = <VoiceFields setup={setup} onChange={setSetup} layout={layout} />;
	if (layout === "rows") return <SettingsRows>{fields}</SettingsRows>;
	return fields;
}

/** Speech-to-text, an LLM and text-to-speech: the setup every candidate's call runs on. */
export const Pipeline: Story = {};

/** The same, stacked, as development's dialog shows them. */
export const Stacked: Story = { args: { layout: "fields" } };

/** OpenAI's Realtime model and its voice. */
export const Realtime: Story = { args: { kind: "realtime" } };

/** OpenAI's Live model and its voice. */
export const Live: Story = { args: { kind: "live" } };

/** A Gemini Live model and its voice, searchable. */
export const Gemini: Story = { args: { kind: "gemini" } };

/** Gemini's thinking model: its voice and how much it thinks. */
export const GeminiThinking: Story = { args: { kind: "gemini-thinking" } };

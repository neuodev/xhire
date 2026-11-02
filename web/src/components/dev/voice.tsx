"use client";

import { VOICE_OPTIONS, type VoiceOption } from "@xhire/common";
import { useTranslations } from "next-intl";

import { type Choice, type Choices, type Line, useCommand } from "@/components/dev/commands";
import { markedVoice, modelVoice } from "@/hooks/setup";

/** The translations of the call's strings, which the lines of a model's panel are named from. */
type Translate = ReturnType<typeof useTranslations<"call">>;

/**
 * Development only: the lobby's commands that pick what the call talks through, one per model, the
 * one picked marked as current, with its voice and thinking. Choosing a model picks it at once, in
 * its current or default voice and thinking (modelVoice); its arrow key or chevron opens its panel
 * to pick others. They exist only in the lobby, as a call holds its setup from the moment it joins.
 * Nothing here runs outside development, where there is no palette and the server ignores the choice
 * (server/calls.ts, voiceOf).
 *
 *   Interview on STT (Gemini 3.5 Transcribe) - LLM (Sonnet 5.5) - TTS (Gemini 3.8 Flash TTS)
 *   Interview on OpenAI Realtime (gpt-realtime-2.1) ›
 *   Interview on Gemini Live (…-extended-thinking): puck, Low (current) ›   →  Thinking  Low  Medium  High
 *                                                                               Voice
 *                                                                               puck    Male  ✓
 *                                                                               achird  Male
 */
export function VoiceCommands({
	voice,
	pick,
}: {
	voice: VoiceOption;
	pick(voice: VoiceOption): void;
}) {
	const models = [...Map.groupBy(VOICE_OPTIONS, ({ model }) => model)];
	return models.map(([model, options]) => (
		<ModelCommand key={model} model={model} options={options} voice={voice} pick={pick} />
	));
}

/**
 * How the picked option reads on its model's command:
 *   no voices     → "STT (Scribe v2) - LLM (Haiku 5.5) - TTS (Eleven v4 Turbo)"
 *   a voice       → "OpenAI Live (gpt-live-1): cinder"
 *   and thinking  → "Gemini Live (gemini-3.8-live-extended-thinking): puck, Low"
 */
function setupOf(option: VoiceOption, t: Translate): string {
	if (option.voice === null) return option.model;
	const voiced = `${option.model}: ${option.voice.name}`;
	if (option.thinking === null) return voiced;
	return `${voiced}, ${t(`thinkingLevels.${option.thinking}`)}`;
}

/** One model's command; it renders nothing, as the palette draws it. */
function ModelCommand({
	model,
	options,
	voice,
	pick,
}: {
	model: string;
	options: readonly VoiceOption[];
	voice: VoiceOption;
	pick(voice: VoiceOption): void;
}) {
	const t = useTranslations("call");
	/** The model, or, while it is the one picked, what was picked of it and that it is current. */
	function label(): string {
		if (voice.model === model) return t("voiceCurrent", { setup: setupOf(voice, t) });
		return t("voice", { setup: model });
	}
	/** What choosing the model itself picks, without opening its panel. */
	const chosen = modelVoice(options, voice);
	useCommand({
		id: `call-voice-${model}`,
		section: "interview",
		label: label(),
		choices: choicesOf({ options, chosen, pick, t }),
		run: () => {
			if (chosen !== undefined) pick(chosen);
		},
	});
	return null;
}

/**
 * A model's panel: its voices to mark, and its thinking levels when it has some, starting from what
 * choosing the model would pick; none for a model with no voices to pick from.
 */
function choicesOf({
	options,
	chosen,
	pick,
	t,
}: {
	options: readonly VoiceOption[];
	chosen: VoiceOption | undefined;
	pick(voice: VoiceOption): void;
	t: Translate;
}): Choices | undefined {
	if (chosen?.voice === undefined || chosen.voice === null) return undefined;
	return {
		list: { title: t("voiceOptions"), items: voiceLines(options, t), picked: chosen.voice.name },
		row: thinkingRow(options, chosen, t),
		apply(marked) {
			const option = markedVoice(options, { voice: marked.list, thinking: marked.row });
			if (option !== undefined) pick(option);
		},
	};
}

/**
 * A model's voices, each once however many thinking levels it comes at, marked with how it sounds:
 *   puck-low, puck-medium, puck-high, kore-low, … → puck (Male), kore (Female), …
 */
function voiceLines(options: readonly VoiceOption[], t: Translate): Line[] {
	const voices = new Map(
		options.flatMap(({ voice }) => (voice === null ? [] : [[voice.name, voice] as const])),
	);
	return [...voices.values()].map((voice) => ({
		id: voice.name,
		label: voice.name,
		hint: t(`voiceGenders.${voice.gender}`),
	}));
}

/**
 * A model's thinking levels, each once however many voices it comes in; null for a model with no
 * such choice, which then shows no such row:
 *   puck-low, puck-medium, puck-high, kore-low, … → Low, Medium, High
 */
function thinkingRow(
	options: readonly VoiceOption[],
	chosen: VoiceOption,
	t: Translate,
): Choice | null {
	if (chosen.thinking === null) return null;
	const levels = new Set(options.flatMap(({ thinking }) => (thinking === null ? [] : [thinking])));
	return {
		title: t("thinkingOptions"),
		items: [...levels].map((level) => ({ id: level, label: t(`thinkingLevels.${level}`) })),
		picked: chosen.thinking,
	};
}

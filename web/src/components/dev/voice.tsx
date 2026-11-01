"use client";

import { VOICE_OPTIONS, type VoiceOption } from "@xhire/common";
import { useTranslations } from "next-intl";

import { type Action, useCommand } from "@/components/dev/commands";

/**
 * Development only: the lobby's commands that pick what the call talks through, one per model, the
 * one picked marked as current, with its voice. A model with voices to pick from lists them once
 * chosen. They exist only in the lobby, as a call holds its setup from the moment it joins. Nothing
 * here runs outside development, where there is no palette and the server ignores the choice
 * (server/calls.ts, voiceOf).
 *
 *   Interview on OpenAI Realtime (gpt-realtime-2.1) ›
 *   Interview on STT (Scribe v2) - LLM (Haiku 5.5) - TTS (Eleven v4 Turbo)
 *   Interview on OpenAI Live (gpt-live-1): cinder (current) ›   →  Voice
 *                                                                  cinder (current)   Not yet known
 *                                                                  stone              Not yet known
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

/** How the picked option reads on its model's command: "OpenAI Live (gpt-live-1): cinder". */
function setupOf(option: VoiceOption): string {
	if (option.voice === null) return option.model;
	return `${option.model}: ${option.voice.name}`;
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
		if (voice.model === model) return t("voiceCurrent", { setup: setupOf(voice) });
		return t("voice", { setup: model });
	}
	/** The lines under this model; none for a model with no voices to pick from. */
	const voices = options.flatMap((option) => voiceCommand(option, voice, pick, t));
	/** What picking the model itself picks, when it has no voices to list. */
	const only = options.at(0);
	useCommand({
		id: `call-voice-${model}`,
		section: "interview",
		label: label(),
		options: voices.length > 0 ? { title: t("voiceOptions"), items: voices } : undefined,
		run: () => {
			if (only !== undefined) pick(only);
		},
	});
	return null;
}

/**
 * An option's line under its model, marked with how the voice sounds; none for a model with no
 * voices to pick from.
 */
function voiceCommand(
	option: VoiceOption,
	voice: VoiceOption,
	pick: (voice: VoiceOption) => void,
	t: ReturnType<typeof useTranslations<"call">>,
): Action[] {
	if (option.voice === null) return [];
	const name = option.voice.name;
	/** The voice's name, marked while it is the one picked: "cedar (current)". */
	const label = option.id === voice.id ? t("voiceOptionCurrent", { voice: name }) : name;
	/** How the voice sounds, at the end of its row: "Male". */
	const hint = t(`voiceGenders.${option.voice.gender}`);
	return [{ id: `call-voice-${option.id}`, label, hint, run: () => pick(option) }];
}

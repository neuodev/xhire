"use client";

import { VOICE_OPTIONS, type VoiceOption } from "@xhire/common";
import { useTranslations } from "next-intl";

import { useCommand } from "@/components/dev/commands";

/**
 * Development only: the lobby's commands that pick what the call talks through, one per setup
 * (VOICE_OPTIONS), the one picked marked as current. They exist only in the lobby, as a call holds
 * its setup from the moment it joins. Nothing here runs outside development, where there is no
 * palette and the server ignores the choice (server/calls.ts, voiceOf).
 *
 *   â Interview on STT (Scribe v2) - LLM (Haiku 5.5) - TTS (Eleven v4 Turbo)
 *   Interview on STT (Scribe v2) - LLM (Sonnet 5.5) - TTS (Eleven v4 Turbo)
 *   Interview on OpenAI Realtime (gpt-realtime-2.1)
 *   Interview on OpenAI Live (gpt-live-1)
 */
export function VoiceCommands({
	voice,
	pick,
}: {
	voice: VoiceOption;
	pick(voice: VoiceOption): void;
}) {
	return VOICE_OPTIONS.map((option) => (
		<VoiceCommand
			key={option.id}
			option={option}
			current={option.id === voice.id}
			pick={() => pick(option)}
		/>
	));
}

/** One setup's command; it renders nothing, as the palette draws it. */
function VoiceCommand({
	option,
	current,
	pick,
}: {
	option: VoiceOption;
	current: boolean;
	pick(): void;
}) {
	const t = useTranslations("call");
	const label = current
		? t("voiceCurrent", { setup: option.label })
		: t("voice", { setup: option.label });
	useCommand({ id: `call-voice-${option.id}`, label, run: pick });
	return null;
}

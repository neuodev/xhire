"use client";

import { DEFAULT_SETUP, LOCALES, type Locale, type VoiceSetup } from "@xhire/common";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/common/button";
import { Settings, SettingsSection } from "@/components/settings";
import { ChoiceField, VoiceFields } from "@/components/voice/fields";

/** What a test call is made with: the setup it talks through, and the language it is held in. */
export type PlaygroundSetup = { voice: VoiceSetup; locale: Locale };

/**
 * The test call's page before the call, laid out as Linear's settings (settings.tsx): its title and
 * what it is for, then a card of what the call talks through, part by part, starting on the setup
 * every candidate's call runs on (DEFAULT_SETUP), and a card of the call's language, Arabic as our
 * calls are. "Start call" sits at the navbar's end. `failed` says the last start failed, under the
 * title, so it can be tried again.
 *
 *   Test call                                                        (Start call)
 *   Test call
 *   Talk to the assistant on any setup, then follow the call to its video.
 *   Voice
 *   ╭ Runs on                              [Speech-to-text, LLM and TTS ⌄] ╮
 *   │ Speech-to-text                  [google/gemini-3.5-transcribe-live ⌄] │
 *   │ …                                                                     │
 *   ╰───────────────────────────────────────────────────────────────────────╯
 *   Call
 *   ╭ Language                                                  [Arabic ⌄] ╮
 */
export function PlaygroundForm({
	failed,
	start,
}: {
	failed: boolean;
	start: (setup: PlaygroundSetup) => void;
}) {
	const t = useTranslations("admin.playground.call");
	const [voice, setVoice] = useState<VoiceSetup>(DEFAULT_SETUP);
	const [locale, setLocale] = useState<Locale>("ar");
	return (
		<Settings
			title={t("title")}
			hint={t("intro")}
			actions={
				<Button track="start-playground-call" onClick={() => start({ voice, locale })}>
					{t("start")}
				</Button>
			}
		>
			<StartFailed failed={failed} />
			<SettingsSection title={t("voice")}>
				<VoiceFields setup={voice} onChange={setVoice} layout="rows" />
			</SettingsSection>
			<SettingsSection title={t("call")}>
				<ChoiceField<Locale>
					label={t("language")}
					hint={t("languageHint")}
					layout="rows"
					values={LOCALES}
					value={locale}
					labelValue={(each) => t(`languages.${each}`)}
					onPick={setLocale}
				/>
			</SettingsSection>
		</Settings>
	);
}

/** That the last start failed, read out as it appears; nothing before one has. */
function StartFailed({ failed }: { failed: boolean }) {
	const t = useTranslations("admin.playground.call");
	if (!failed) return null;
	return (
		<p role="alert" className="text-body-md text-error">
			{t("failed")}
		</p>
	);
}

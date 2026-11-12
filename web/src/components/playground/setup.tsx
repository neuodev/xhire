"use client";

import { DEFAULT_SETUP, LOCALES, type Locale, type VoiceSetup } from "@xhire/common";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/common/button";
import { ChoiceField, VoiceFields } from "@/components/voice/fields";

/** What a test call is made with: the setup it talks through, and the language it is held in. */
export type PlaygroundSetup = { voice: VoiceSetup; locale: Locale };

/**
 * The playground's form, before a test call: what it talks through, part by part, starting on the
 * setup every candidate's call runs on (DEFAULT_SETUP), and the language it is held in, Arabic as
 * our calls are; then the button that starts it. `failed` says the last start failed, above the
 * button, so it can be tried again.
 *
 *   Test call
 *   Talk to the assistant on any setup, then follow the call to its video.
 *   Runs on          [Speech-to-text, LLM and TTS ⌄]
 *   …
 *   Language         [Arabic ⌄]
 *   We couldn't wake the assistant. Try again.
 *   (Start a test call)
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
		<section className="mx-auto flex w-full max-w-md flex-col gap-6 px-6 py-10">
			<header className="flex flex-col gap-2">
				<h1 className="text-title text-ink">{t("title")}</h1>
				<p className="text-body-md text-body">{t("intro")}</p>
			</header>
			<div className="flex flex-col gap-4">
				<VoiceFields setup={voice} onChange={setVoice} />
				<ChoiceField<Locale>
					label={t("language")}
					values={LOCALES}
					value={locale}
					labelValue={(each) => t(`languages.${each}`)}
					onPick={setLocale}
				/>
			</div>
			<StartFailed failed={failed} />
			<Button track="start-playground-call" onClick={() => start({ voice, locale })}>
				{t("start")}
			</Button>
		</section>
	);
}

/** That the last start failed, read out as it appears; nothing before one has. */
function StartFailed({ failed }: { failed: boolean }) {
	const t = useTranslations("admin.playground.call");
	if (!failed) return null;
	return (
		<p role="alert" className="text-body-sm text-error">
			{t("failed")}
		</p>
	);
}

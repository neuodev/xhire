"use client";

import { DEFAULT_SETUP, LOCALES, type Locale, type VoiceSetup } from "@xhire/common";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { SLOW_PREPARING } from "@/components/call/preparing";
import { Button } from "@/components/common/button";
import { Modal } from "@/components/common/modal";
import { ChoiceField, VoiceFields } from "@/components/voice/fields";
import { useLater } from "@/hooks/later";

/** What a test call is made with: the setup it talks through, and the language it is held in. */
export type PlaygroundSetup = { voice: VoiceSetup; locale: Locale };

/**
 * Where a start stands: not asked for, its assistant waking (Start spinning), or failed (said
 * above the buttons, to try again).
 */
export type StartState = "idle" | "waking" | "failed";

/**
 * The dialog a test call starts from, opened by the list's "Start call": what the call talks
 * through, part by part, starting on the setup every candidate's call runs on (DEFAULT_SETUP), and
 * the language it is held in, Arabic as our calls are. Start makes the call and wakes its assistant
 * (`start`), spinning meanwhile, and saying once it takes long (a container starting cold: 10 to 60
 * s) that it can take up to a minute; the page then opens the call. `state` says where the start
 * stands.
 *
 *   ╭ Test calls › New test call                                × ╮
 *   │ Runs on          [Speech-to-text, LLM and text-to-speech ⌄] │
 *   │ Speech-to-text   [google/gemini-3.5-transcribe-live ⌄]     │
 *   │ …                                                           │
 *   │ Language         [Arabic ⌄]                                 │
 *   │                                         (Cancel) (◌ Start) │
 *   ╰─────────────────────────────────────────────────────────────╯
 */
export function PlaygroundDialog({
	open,
	onOpenChange,
	state,
	start,
}: {
	open: boolean;
	onOpenChange(open: boolean): void;
	state: StartState;
	start(setup: PlaygroundSetup): void;
}) {
	const t = useTranslations("admin.playground.call");
	const modal = useTranslations("modal");
	const [voice, setVoice] = useState<VoiceSetup>(DEFAULT_SETUP);
	const [locale, setLocale] = useState<Locale>("ar");
	const waking = state === "waking";
	return (
		<Modal
			open={open}
			onOpenChange={onOpenChange}
			crumbs={[t("list"), t("new")]}
			size="narrow"
			footer={
				<>
					<Button
						variant="secondary"
						track="cancel-playground-call"
						disabled={waking}
						onClick={() => onOpenChange(false)}
					>
						{modal("cancel")}
					</Button>
					<Button
						track="start-playground-call"
						busy={waking}
						onClick={() => start({ voice, locale })}
					>
						{t("start")}
					</Button>
				</>
			}
		>
			<VoiceFields setup={voice} onChange={setVoice} layout="fields" />
			<ChoiceField<Locale>
				label={t("language")}
				layout="fields"
				values={LOCALES}
				value={locale}
				labelValue={(each) => t(`languages.${each}`)}
				onPick={setLocale}
			/>
			<StartNote state={state} />
		</Modal>
	);
}

/**
 * What the start says under the fields: that it failed, in red; that waking takes long, once it
 * does; nothing otherwise.
 */
function StartNote({ state }: { state: StartState }) {
	const t = useTranslations("admin.playground.call");
	const preparing = useTranslations("call.preparing");
	const slow = useLater(state === "waking", SLOW_PREPARING);
	if (state === "failed")
		return (
			<p role="alert" className="text-body-sm text-error">
				{t("failed")}
			</p>
		);
	if (state === "waking" && slow)
		return <p className="text-body-sm text-mute">{preparing("slow")}</p>;
	return null;
}

"use client";

import type { VoiceSetup } from "@xhire/common";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/common/button";
import { Modal } from "@/components/common/modal";
import { useCommand } from "@/components/dev/commands";
import { describeSetup } from "@/components/dev/setup";
import { VoiceFields } from "@/components/voice/fields";

/**
 * Development only: one palette command in the lobby, naming what the call talks through, that opens
 * a dialog to pick it, part by part (voice/fields.tsx): what it runs on, then that kind's own parts
 * (the pipeline's three models, or a model's voice and thinking). Nothing changes until "Save"; then
 * the call joins on it, and later calls too (hooks/setup.ts). It exists only in the lobby, as a call
 * holds its setup from the moment it joins; outside development there is no palette, and the server
 * ignores the choice (server/calls.ts, chooseVoiceSetup).
 *
 *   Choose the model the call uses   google/gemini-3.5-transcribe-live · claude-haiku-5-5 · …
 *   ╭ Interview › The model the call uses            × ╮
 *   │ Runs on          [Speech-to-text, LLM and TTS ⌄] │
 *   │ Speech-to-text   [google/gemini-3.5-transcr… ⌄]  │
 *   │ LLM              [claude-haiku-5-5          ⌄]  │
 *   │ Text-to-speech   [google/gemini-3.8-flash-tts ⌄] │
 *   │                                (Cancel) (Save)   │
 *   ╰──────────────────────────────────────────────────╯
 */
export function VoiceCommand({
	setup,
	pick,
}: {
	setup: VoiceSetup;
	pick(setup: VoiceSetup): void;
}) {
	const t = useTranslations("call.voiceSetup");
	const modal = useTranslations("modal");
	const [open, setOpen] = useState(false);
	/** What the dialog shows: the setup as it stood when it opened, then each change made in it. */
	const [draft, setDraft] = useState(setup);

	useCommand({
		id: "call-voice",
		section: "interview",
		label: t("command"),
		hint: describeSetup(setup),
		run: () => {
			setDraft(setup);
			setOpen(true);
		},
	});

	/** Joins on the setup drafted from now on, and closes. */
	function saveDraft() {
		pick(draft);
		setOpen(false);
	}

	return (
		<Modal
			open={open}
			onOpenChange={setOpen}
			crumbs={[t("crumb"), t("title")]}
			size="narrow"
			footer={
				<>
					<Button variant="secondary" track="cancel-voice-setup" onClick={() => setOpen(false)}>
						{modal("cancel")}
					</Button>
					<Button track="use-voice-setup" onClick={saveDraft}>
						{t("use")}
					</Button>
				</>
			}
		>
			<VoiceFields setup={draft} onChange={setDraft} layout="fields" />
		</Modal>
	);
}

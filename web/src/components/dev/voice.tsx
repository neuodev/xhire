"use client";

import {
	GEMINI_THINKING,
	GEMINI_THINKING_MODEL,
	GEMINI_VOICES,
	LIVE_VOICES,
	LLM_MODELS,
	REALTIME_VOICES,
	STT_MODELS,
	TTS_MODELS,
	type VoiceSetup,
} from "@xhire/common";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";

import { Button } from "@/components/common/button";
import { Field } from "@/components/common/field";
import { Modal } from "@/components/common/modal";
import { Select } from "@/components/common/select";
import { useCommand } from "@/components/dev/commands";
import {
	buildStartingSetup,
	describeSetup,
	MODEL_BY_KIND,
	readSetupKind,
	SETUP_KINDS,
	type SetupKind,
} from "@/components/dev/setup";

/**
 * Development only: one palette command in the lobby, naming what the call talks through, that opens
 * a dialog to pick it, part by part: what it runs on, then that kind's own parts (the pipeline's
 * three models, or a model's voice and thinking). Nothing changes until "Save"; then the call joins
 * on it, and later calls too (hooks/setup.ts). It exists only in the lobby, as a call holds its setup
 * from the moment it joins; outside development there is no palette, and the server ignores the
 * choice (server/calls.ts, chooseVoiceSetup).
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
			<KindField setup={draft} onChange={setDraft} />
			<PartFields setup={draft} onChange={setDraft} />
		</Modal>
	);
}

/** What a part of the setup is given: the setup drafted, and how to change it. */
type PartProps = { setup: VoiceSetup; onChange(setup: VoiceSetup): void };

/** What the call runs on; switching starts the kind on its own first parts (buildStartingSetup). */
function KindField({ setup, onChange }: PartProps) {
	const t = useTranslations("call.voiceSetup");
	/** A kind as the field lists it, with the model it runs on: "OpenAI Live (gpt-live-1)". */
	function labelKind(kind: SetupKind): string {
		if (kind === "pipeline") return t("kinds.pipeline");
		return t(`kinds.${kind}`, { model: MODEL_BY_KIND[kind] });
	}
	return (
		<ChoiceField
			label={t("kind")}
			values={SETUP_KINDS}
			value={readSetupKind(setup)}
			labelValue={labelKind}
			onPick={(kind) => onChange(buildStartingSetup(kind))}
		/>
	);
}

/**
 * The parts of the kind picked: a model per pipeline slot; a voice for OpenAI's models and Gemini's;
 * a voice and how much it thinks for Gemini's thinking model.
 */
function PartFields({ setup, onChange }: PartProps) {
	const t = useTranslations("call.voiceSetup");
	if (setup.kind === "pipeline")
		return (
			<>
				<ChoiceField
					label={t("stt")}
					values={STT_MODELS}
					value={setup.stt}
					onPick={(stt) => onChange({ ...setup, stt })}
				/>
				<ChoiceField
					label={t("llm")}
					values={LLM_MODELS}
					value={setup.llm}
					searchable
					onPick={(llm) => onChange({ ...setup, llm })}
				/>
				<ChoiceField
					label={t("tts")}
					values={TTS_MODELS}
					value={setup.tts}
					onPick={(tts) => onChange({ ...setup, tts })}
				/>
			</>
		);
	if (setup.kind === "realtime")
		return (
			<ChoiceField
				label={t("voice")}
				values={REALTIME_VOICES}
				value={setup.voice}
				onPick={(voice) => onChange({ ...setup, voice })}
			/>
		);
	if (setup.kind === "live")
		return (
			<ChoiceField
				label={t("voice")}
				values={LIVE_VOICES}
				value={setup.voice}
				onPick={(voice) => onChange({ ...setup, voice })}
			/>
		);
	if (setup.model === GEMINI_THINKING_MODEL)
		return (
			<>
				<ChoiceField
					label={t("voice")}
					values={GEMINI_VOICES}
					value={setup.voice}
					searchable
					onPick={(voice) => onChange({ ...setup, voice })}
				/>
				<ChoiceField
					label={t("thinking")}
					values={GEMINI_THINKING}
					value={setup.thinking}
					labelValue={(level) => t(`thinkingLevels.${level}`)}
					onPick={(thinking) => onChange({ ...setup, thinking })}
				/>
			</>
		);
	return (
		<ChoiceField
			label={t("voice")}
			values={GEMINI_VOICES}
			value={setup.voice}
			searchable
			onPick={(voice) => onChange({ ...setup, voice })}
		/>
	);
}

/**
 * One part of the setup as a labelled select of its values, each shown as it is unless `labelValue`
 * names it; picking tells the value itself, typed as the list's, not the select's string.
 */
function ChoiceField<Value extends string>({
	label,
	values,
	value,
	labelValue = (each) => each,
	searchable = false,
	onPick,
}: {
	label: string;
	values: readonly Value[];
	value: Value;
	labelValue?(value: Value): string;
	/** Adds a search box, for a list too long to scan: the LLMs, Gemini's 30 voices. */
	searchable?: boolean;
	onPick(value: Value): void;
}) {
	const id = useId();
	const options = values.map((each) => ({ value: each, label: labelValue(each) }));
	/** The value picked, found in the list so its type is the list's; nothing for none. */
	function pickById(picked: string | null) {
		const found = values.find((each) => each === picked);
		if (found !== undefined) onPick(found);
	}
	return (
		<Field id={id} label={label}>
			<Select
				id={id}
				value={value}
				options={options}
				onChange={pickById}
				searchable={searchable}
				fit
			/>
		</Field>
	);
}

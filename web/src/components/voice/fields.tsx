"use client";

/**
 * What a call talks through, as fields to pick it part by part (VoiceFields): what it runs on, then
 * that kind's own parts, the pipeline's three models or a model's voice and thinking. Development's
 * voice dialog shows them in the lobby (dev/voice.tsx), and the admin's playground before its test
 * call (playground/setup.tsx).
 *
 *   Runs on          [Speech-to-text, LLM and TTS ⌄]
 *   Speech-to-text   [google/gemini-3.5-transcribe-live ⌄]
 *   LLM              [claude-haiku-5-5 ⌄]
 *   Text-to-speech   [google/gemini-3.8-flash-tts ⌄]
 */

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
import { useId } from "react";

import { Field } from "@/components/common/field";
import { Select } from "@/components/common/select";
import {
	buildStartingSetup,
	MODEL_BY_KIND,
	readSetupKind,
	SETUP_KINDS,
	type SetupKind,
} from "@/components/dev/setup";

/** What the fields are given: the setup picked so far, and how to change it. */
type PartProps = { setup: VoiceSetup; onChange(setup: VoiceSetup): void };

/** The setup's fields: what it runs on, then the parts of that kind. */
export function VoiceFields({ setup, onChange }: PartProps) {
	return (
		<>
			<KindField setup={setup} onChange={onChange} />
			<PartFields setup={setup} onChange={onChange} />
		</>
	);
}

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
export function ChoiceField<Value extends string>({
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

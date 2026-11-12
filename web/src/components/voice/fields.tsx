"use client";

/**
 * What a call talks through, as fields to pick it part by part (VoiceFields): what it runs on, then
 * that kind's own parts, the pipeline's three models or a model's voice and thinking. Development's
 * voice dialog stacks them in the lobby (dev/voice.tsx, "fields"); the admin's test call lists them
 * as a settings card's rows, as Linear's preferences (playground/setup.tsx, "rows"):
 *
 *   ╭───────────────────────────────────────────────────────────────────────────╮
 *   │ Runs on                                 [Speech-to-text, LLM and TTS ⌄] │
 *   │ Three models, or one live model.                                          │
 *   │ ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄ │
 *   │ Speech-to-text                    [google/gemini-3.5-transcribe-live ⌄] │
 *   │ LLM                                              [claude-haiku-5-5 ⌄] │
 *   │ Text-to-speech                         [google/gemini-3.8-flash-tts ⌄] │
 *   ╰───────────────────────────────────────────────────────────────────────────╯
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
import { SettingRow } from "@/components/settings";

/**
 * How the fields are laid out: stacked, each label over its select, in a dialog (`fields`); or as
 * a settings card's rows, each label at the start and its select at the end, as Linear's
 * preferences are (`rows`, settings.tsx).
 */
export type FieldLayout = "fields" | "rows";

/** What the fields are given: the setup picked so far, how to change it, and their layout. */
type PartProps = { setup: VoiceSetup; onChange(setup: VoiceSetup): void; layout: FieldLayout };

/** The setup's fields: what it runs on, then the parts of that kind. */
export function VoiceFields({ setup, onChange, layout }: PartProps) {
	return (
		<>
			<KindField setup={setup} onChange={onChange} layout={layout} />
			<PartFields setup={setup} onChange={onChange} layout={layout} />
		</>
	);
}

/** What the call runs on; switching starts the kind on its own first parts (buildStartingSetup). */
function KindField({ setup, onChange, layout }: PartProps) {
	const t = useTranslations("call.voiceSetup");
	/** A kind as the field lists it, with the model it runs on: "OpenAI Live (gpt-live-1)". */
	function labelKind(kind: SetupKind): string {
		if (kind === "pipeline") return t("kinds.pipeline");
		return t(`kinds.${kind}`, { model: MODEL_BY_KIND[kind] });
	}
	return (
		<ChoiceField
			label={t("kind")}
			hint={t("kindHint")}
			layout={layout}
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
function PartFields({ setup, onChange, layout }: PartProps) {
	const t = useTranslations("call.voiceSetup");
	if (setup.kind === "pipeline")
		return (
			<>
				<ChoiceField
					label={t("stt")}
					layout={layout}
					values={STT_MODELS}
					value={setup.stt}
					onPick={(stt) => onChange({ ...setup, stt })}
				/>
				<ChoiceField
					label={t("llm")}
					layout={layout}
					values={LLM_MODELS}
					value={setup.llm}
					searchable
					onPick={(llm) => onChange({ ...setup, llm })}
				/>
				<ChoiceField
					label={t("tts")}
					layout={layout}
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
				layout={layout}
				values={REALTIME_VOICES}
				value={setup.voice}
				onPick={(voice) => onChange({ ...setup, voice })}
			/>
		);
	if (setup.kind === "live")
		return (
			<ChoiceField
				label={t("voice")}
				layout={layout}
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
					layout={layout}
					values={GEMINI_VOICES}
					value={setup.voice}
					searchable
					onPick={(voice) => onChange({ ...setup, voice })}
				/>
				<ChoiceField
					label={t("thinking")}
					layout={layout}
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
			layout={layout}
			values={GEMINI_VOICES}
			value={setup.voice}
			searchable
			onPick={(voice) => onChange({ ...setup, voice })}
		/>
	);
}

/**
 * One part of the setup as a labelled select of its values, each shown as it is unless `labelValue`
 * names it; picking tells the value itself, typed as the list's, not the select's string. Laid out
 * as `layout` says: a field, or a settings row with `hint` under its name and the select at its end.
 */
export function ChoiceField<Value extends string>({
	label,
	hint,
	layout,
	values,
	value,
	labelValue = (each) => each,
	searchable = false,
	onPick,
}: {
	label: string;
	/** What the part is, under its name in a row; a field shows none. */
	hint?: string;
	layout: FieldLayout;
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
	const select = (
		<Select
			id={id}
			value={value}
			options={options}
			onChange={pickById}
			searchable={searchable}
			fit
			className="shrink-0"
		/>
	);
	if (layout === "rows")
		return (
			<SettingRow id={id} label={label} hint={hint}>
				{select}
			</SettingRow>
		);
	return (
		<Field id={id} label={label}>
			{select}
		</Field>
	);
}

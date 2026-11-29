"use client";

/**
 * How everything that saves itself says where it stands, the same everywhere: a spinner while it
 * saves, a check once it has, both grey and their words for screen readers and on hover; and,
 * once a save failed, the words in red, as the writer must act. A form's note in its navbar
 * (SaveNote) and a field's mark inside its input (SaveMark) alike.
 */
import { Check } from "lucide-react";
import { useTranslations } from "next-intl";

import { Spinner } from "@/components/common/spinner";
import type { SaveStatus } from "@/hooks/autosave";

/**
 * Where a form saving itself stands (useFormAutosave), in its page's navbar, 24px square as the
 * navbar's buttons are: quiet until there is something to say.
 *   "idle" → nothing;  "saving" → ⟳;  "saved" → ✓;  "failed" → "Couldn't save"
 */
export function SaveNote({
	status,
}: {
	/** Where the form's save stands. */
	status: SaveStatus;
}) {
	const t = useTranslations("autosave.note");
	if (status === "idle") return null;
	if (status === "failed")
		return (
			<span role="status" className="text-body-sm text-error">
				{t("failed")}
			</span>
		);
	return (
		<span role="status" title={t(status)} className="flex size-6 items-center justify-center">
			<SaveIcon saving={status === "saving"} />
			<span className="sr-only">{t(status)}</span>
		</span>
	);
}

/** The icon of a save: the spinner while it runs, the check once it is done; 14px, grey. */
function SaveIcon({
	saving,
}: {
	/** Whether the save is running; false once done. */
	saving: boolean;
}) {
	if (saving) return <Spinner className="size-3.5 text-mute" />;
	return <Check className="size-3.5 text-mute" aria-hidden />;
}

/**
 * The mark inside an input whose value saves itself (see useAutosave), at the end of the text: the
 * spinner while it saves, then the check for a moment once it has (`saved`, see SAVED_SHOWN_MS);
 * nothing otherwise. The input holding it is `relative`, with room at its end (pe-9). It sits on
 * the input's first line, so an input that grows (a list of skills) keeps it at the top.
 */
export function SaveMark({
	saving,
	saved,
}: {
	/** Whether the value is saving. */
	saving: boolean;
	/** Whether it saved a moment ago. */
	saved: boolean;
}) {
	const t = useTranslations("autosave.note");
	if (!saving && !saved) return null;
	/** What it says to screen readers and on hover: "Saving…" while it runs, "Saved" after. */
	const words = t(saving ? "saving" : "saved");
	return (
		<span role="status" title={words} className="pointer-events-none absolute end-3 top-2.5">
			<SaveIcon saving={saving} />
			<span className="sr-only">{words}</span>
		</span>
	);
}

/**
 * Which way an input's text runs, for its spinner to sit at the text's end: the input's own
 * direction when it sets one (a phone is always "ltr"), else that of the text's first letter, as
 * the browser reads dir="auto". A name in Arabic letters runs right to left even on the English
 * page, so its spinner goes on the left. Text with no letter runs left to right, as dir="auto"
 * takes it, even on the Arabic page: "3" sits on the left, so its spinner goes on the right. An
 * empty input follows the page (undefined).
 */
export function textSide(dir: string | undefined, text: unknown): "ltr" | "rtl" | undefined {
	if (dir === "ltr" || dir === "rtl") return dir;
	if (typeof text !== "string" || text.trim() === "") return undefined;
	/** The text's first letter, of any script: "3 years" → "y"; "3" → undefined. */
	const letter = text.match(/\p{L}/u)?.at(0);
	if (letter === undefined) return "ltr";
	return /\p{Script=Arabic}/u.test(letter) ? "rtl" : "ltr";
}

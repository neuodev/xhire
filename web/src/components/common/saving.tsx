"use client";

import { LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";

import type { SaveStatus } from "@/hooks/autosave";

/**
 * Where a form saving itself stands (useFormAutosave), in its page's navbar: quiet until there is
 * something to say, and red once a save failed, as it needs the writer to act.
 *   "idle" → nothing;  "saving" → "Saving";  "saved" → "Saved";  "failed" → "Couldn't save"
 */
export function SaveNote({ status }: { status: SaveStatus }) {
	const t = useTranslations("autosave.note");
	if (status === "idle") return null;
	return (
		<span
			role="status"
			data-status={status}
			className="text-body-sm text-mute data-[status=failed]:text-error"
		>
			{t(status)}
		</span>
	);
}

/**
 * The spinner inside an input whose value saves itself (see useAutosave), at the end of the
 * text, while it saves. The input holding it is `relative`, with room at its end (pe-9). It sits
 * on the input's first line, so an input that grows (a list of skills) keeps it at the top.
 */
export function SavingSpinner({ show }: { show: boolean }) {
	const t = useTranslations("autosave");
	if (!show) return null;
	return (
		<span role="status" className="pointer-events-none absolute end-3 top-2.5">
			<LoaderCircle className="size-4 animate-spin text-mute" aria-hidden />
			<span className="sr-only">{t("saving")}</span>
		</span>
	);
}

/**
 * Which way an input's text runs, for its spinner to sit at the text's end: the input's own
 * direction when it sets one (a phone is always "ltr"), else that of the text's first letter, as
 * the browser reads dir="auto". "احمد غيط" runs right to left even on the English page, so its
 * spinner goes on the left; an empty input follows the page (undefined).
 */
export function textSide(dir: string | undefined, text: unknown): "ltr" | "rtl" | undefined {
	if (dir === "ltr" || dir === "rtl") return dir;
	if (typeof text !== "string") return undefined;
	const letter = text.match(/\p{L}/u)?.at(0);
	if (letter === undefined) return undefined;
	return /\p{Script=Arabic}/u.test(letter) ? "rtl" : "ltr";
}

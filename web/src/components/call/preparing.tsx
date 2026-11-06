import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Button } from "@/components/common/button";
import { Spinner } from "@/components/common/spinner";

/**
 * The technical interview getting ready, before its lobby: one screen, centred, saying what is
 * loading now, the line changing as each step is done. The page loads first (its route's
 * loading.tsx), then, in the browser, the rest (preparation.ts, technical.tsx), the line saying the
 * first still under way:
 *
 *   assessment → "Loading the assessment…"   the page: the interview, its question's text
 *   repository → "Loading your repository…"  the candidate's repository, downloaded once
 *   question   → "Loading the question…"     the question's images
 *   editor     → "Loading the editor…"       CodeMirror, and the colourings the code needs
 *
 * A step that fails says so in its place, with the way to try it again (PreparationFailed).
 */
export type PreparingStep = "assessment" | "repository" | "question" | "editor";

/** The screen both states fill: the page, its one line centred in it. */
function Frame({ children }: { children: ReactNode }) {
	return (
		<div className="flex h-dvh flex-col items-center justify-center gap-4 bg-canvas p-6 text-ink">
			{children}
		</div>
	);
}

/** What is loading now, under a spinner, read out to screen readers as it changes. */
export function Preparing({ step }: { step: PreparingStep }) {
	const t = useTranslations("call.preparing");
	return (
		<Frame>
			<div role="status" className="flex flex-col items-center gap-3">
				<Spinner className="size-5 text-mute" />
				<p className="text-body-md text-body">{t(step)}</p>
			</div>
		</Frame>
	);
}

/** A step that failed: what failed, and "Try again", which starts it again. */
export function PreparationFailed({
	message,
	retry,
	track,
}: {
	/** What failed: "We couldn't download it." */
	message: string;
	/** Starts the step again. */
	retry: () => void;
	/** The button's analytics id. */
	track: string;
}) {
	const t = useTranslations("call");
	return (
		<Frame>
			<p role="alert" className="text-body-md text-body">
				{message}
			</p>
			<Button variant="secondary" track={track} onClick={retry}>
				{t("retry")}
			</Button>
		</Frame>
	);
}

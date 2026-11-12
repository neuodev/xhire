"use client";

import type { Duration } from "@xhire/common";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect } from "react";

import { track } from "@/analytics/client";
import type { EditorsLoad } from "@/components/call/preparation";
import type { RepositoryDownload } from "@/components/call/repository/download";
import { Button, ButtonLink } from "@/components/common/button";
import { Shimmer } from "@/components/common/shimmer";

/**
 * A call getting ready: one screen, centred, saying what is under way now, the line crossfading as
 * each step is done (DESIGN.md §11's loading verb, shimmering). Both interviews prepare before
 * their lobby: the technical interview's page loads first (its route's loading.tsx), then, in the
 * browser, the rest (preparation.ts, technical.tsx); the screening interview only wakes its
 * assistant (screening.tsx), as the containers Worker starts the voice agent's container:
 *
 *   assessment → "Loading the assessment…"        the page: the interview, its question's text
 *   repository → "Loading your repository…"       the candidate's repository, downloaded once
 *   question   → "Loading the DSA question…"      the question's images
 *   editor     → "Loading the editor…"            CodeMirror, and the colourings the code needs
 *   assistant  → "Getting the assistant ready…"   the voice agent, woken for the call
 *
 * A step that takes long says so under its line (`slow`), and one that fails says so in its place,
 * with the way to try it again (PreparationFailed).
 */
export type PreparingStep = "assessment" | "repository" | "question" | "editor" | "assistant";

/**
 * How long the assistant may take to get ready before the screen says it can take up to a minute:
 * a container already running answers in a second; one starting cold, in 10 to 60.
 */
export const SLOW_PREPARING: Duration = "10s";

/** The screen both states fill: the page, its one line centred in it. */
function Frame({ children }: { children: ReactNode }) {
	return (
		<div className="flex h-dvh flex-col items-center justify-center gap-4 bg-canvas p-6 text-ink">
			{children}
		</div>
	);
}

/**
 * What is under way now, shimmering, read out to screen readers as it changes; `slow` adds that it
 * can take up to a minute, once it has taken a while (call.tsx).
 */
export function Preparing({ step, slow = false }: { step: PreparingStep; slow?: boolean }) {
	const t = useTranslations("call.preparing");
	return (
		<Frame>
			<div role="status" className="flex flex-col items-center gap-2 text-center">
				<Shimmer key={step} className="text-body-md">
					{t(step)}
				</Shimmer>
				<SlowNote slow={slow} />
			</div>
		</Frame>
	);
}

/** That the step can take up to a minute, fading in under it once it has taken a while. */
function SlowNote({ slow }: { slow: boolean }) {
	const t = useTranslations("call.preparing");
	if (!slow) return null;
	return (
		<p className="animate-appear text-body-sm text-mute motion-reduce:animate-none">{t("slow")}</p>
	);
}

/**
 * The technical interview's screen while it gets ready (technical.tsx): the first step that failed,
 * with the way to try it again; otherwise the first still under way, in the order they come (the
 * editors wait on the repository, whose files say which colourings to fetch; the assistant wakes
 * beside them all).
 *
 *   repository downloading                       → "Loading your repository…"
 *   repository here, images on their way          → "Loading the DSA question…"
 *   repository and images here, editors loading   → "Loading the editor…"
 *   all of them here, the assistant still waking  → "Getting the assistant ready…" (and, once
 *                                                   `slow`, that it can take up to a minute)
 *   repository failed                             → "We couldn't download your repository." (Try again)
 *   editors failed                                → "We couldn't load the editor." (Try again)
 *   repository missing, its review still to hold  → "We couldn't find your assessment's repository,
 *                                                   so the interview can't start." (the way `back`)
 */
export function TechnicalPreparation({
	download,
	pictured,
	load,
	slow,
	retry,
	reload,
	back,
}: {
	download: RepositoryDownload;
	/** Whether the question's images are here. */
	pictured: boolean;
	load: EditorsLoad;
	/** Whether the assistant, the last step, has taken a while. */
	slow: boolean;
	/** Downloads the repository again. */
	retry: () => void;
	/** Fetches the editors again. */
	reload: () => void;
	/** The application's page, the way back from an interview that cannot start. */
	back: string;
}) {
	const t = useTranslations("call");
	if (download.kind === "missing") return <RepositoryMissing back={back} />;
	if (download.kind === "failed")
		return (
			<PreparationFailed message={t("repository.failed")} retry={retry} track="repository-retry" />
		);
	if (load.kind === "failed")
		return (
			<PreparationFailed message={t("preparing.failed")} retry={reload} track="editor-retry" />
		);
	if (download.kind === "downloading") return <Preparing step="repository" />;
	if (!pictured) return <Preparing step="question" />;
	if (load.kind === "loading") return <Preparing step="editor" />;
	return <Preparing step="assistant" slow={slow} />;
}

/**
 * The assessment's repository is not there, though its review is still to hold: the interview
 * cannot start, and trying again brings nothing back, so the screen says so with the way back to
 * the application, and reports it once, as it is ours to fix.
 */
function RepositoryMissing({ back }: { back: string }) {
	const t = useTranslations("call");
	useEffect(() => track("repository-missing", {}), []);
	return (
		<Frame>
			<p role="alert" className="max-w-sm text-center text-body-md text-body">
				{t("repository.missing")}
			</p>
			<ButtonLink href={back} variant="secondary" track="back-to-application">
				{t("backToApplication")}
			</ButtonLink>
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

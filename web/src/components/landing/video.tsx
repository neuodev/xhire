"use client";

/**
 * The landing page's video: a cover until the visitor presses play, then our player
 * (common/player.tsx) on the render in the page's language and theme, each watch reported.
 */

import { Play } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { track } from "@/analytics/client";
import { VideoPlayer } from "@/components/common/player";
import { type Scheme, VIDEO } from "@/components/landing/assets";
import { Mesh } from "@/components/landing/mesh";
import { Logo } from "@/components/logo";
import { toLocale } from "@/i18n/config";
import { toTheme } from "@/theme/config";

/**
 * The video in a lifted card. Until the visitor presses play it is only a cover, so the page
 * fetches none of it. Every press counts as a request to play, the cover's or any link to
 * #video (the hero's "watch"), so pressing the link again plays the video again.
 */
export function Video() {
	const t = useTranslations("video");
	const [requests, setRequests] = useState(0);
	const request = () => setRequests((count) => count + 1);

	/** Counts each click on a link to #video, anywhere on the page, as a request to play. */
	useEffect(() => {
		const watch = (event: MouseEvent) => {
			const link = event.target instanceof Element && event.target.closest('a[href="#video"]');
			if (link) setRequests((count) => count + 1);
		};
		document.addEventListener("click", watch);
		return () => document.removeEventListener("click", watch);
	}, []);

	return (
		<section id="video" aria-label={t("label")} className="scroll-mt-24 px-6 pb-32">
			<div className="relative isolate mx-auto max-w-5xl">
				<div
					aria-hidden
					className="absolute inset-x-[6%] top-[8%] -bottom-[6%] -z-10 rounded-[40px] bg-[radial-gradient(40%_60%_at_25%_50%,var(--cyan),transparent),radial-gradient(40%_60%_at_50%_40%,var(--develop),transparent),radial-gradient(40%_60%_at_75%_55%,var(--violet),transparent)] opacity-30 blur-[70px]"
				/>
				<div className="aspect-video overflow-hidden rounded-lg border border-hairline bg-canvas-elevated shadow-float">
					<Screen requests={requests} onStart={request} />
				</div>
			</div>
		</section>
	);
}

/** The cover until the first request to play, the player after it. */
function Screen({ requests, onStart }: { requests: number; onStart(): void }) {
	if (requests === 0) return <Cover onStart={onStart} />;
	return <Player requests={requests} />;
}

/**
 * What the card shows before play: the end card's logo and bloom, and a play button that
 * beckons.
 */
function Cover({ onStart }: { onStart(): void }) {
	const t = useTranslations("video");
	const locale = toLocale(useLocale());

	return (
		<button
			type="button"
			onClick={onStart}
			aria-label={t("play")}
			data-track="play-video"
			className="group relative isolate flex size-full flex-col items-center justify-center gap-6 sm:gap-8"
		>
			<Mesh className="inset-[18%]" />
			<Logo className="text-4xl sm:text-6xl" />
			<span className="relative grid size-16 place-items-center rounded-full bg-primary text-on-primary shadow-float transition-transform duration-300 group-hover:scale-105 before:absolute before:-inset-2.5 before:animate-beckon before:rounded-full before:border before:border-ink/20 sm:size-22">
				<Play className="ms-1 size-6 fill-current sm:size-7" aria-hidden />
			</span>
			<span className="absolute end-4 bottom-4 rounded-pill border border-hairline bg-canvas-elevated/90 px-3 py-1 font-mono text-body-sm text-body sm:end-5 sm:bottom-5">
				{VIDEO.length[locale]}
			</span>
		</button>
	);
}

/**
 * The render in the page's language and, as of the first press, its theme, in our player, bare
 * inside the card that frames it, each request playing it; it keeps playing if either changes.
 * Each watch is reported (useReport).
 */
function Player({ requests }: { requests: number }) {
	const t = useTranslations("video");
	const locale = toLocale(useLocale());
	const [src] = useState(() => VIDEO.src(locale, scheme()));
	const report = useReport();
	return (
		<VideoPlayer
			src={src}
			download={t("file")}
			requests={requests}
			bare
			onPlay={report.played}
			onEnded={report.ended}
			onProgress={report.progressed}
		/>
	);
}

/** The marks a watch is reported at, in percent of the video. */
const MARKS = [25, 50, 75] as const;

/**
 * Reports each watch of the video: its start, every mark it passes (25, 50 and 75%), and its
 * end. Each counts once per watch through: resuming after a pause is not a new play, and
 * seeking back past a mark does not count it again, until the video ends.
 */
function useReport() {
	const started = useRef(false);
	const reached = useRef(new Set<number>());

	return {
		played() {
			if (started.current) return;
			started.current = true;
			track("video-played", { section: "video" });
		},
		progressed(element: HTMLVideoElement) {
			const percent = (element.currentTime / element.duration) * 100;
			for (const mark of MARKS.filter((mark) => percent >= mark && !reached.current.has(mark))) {
				reached.current.add(mark);
				track("video-progress", { section: "video", percent: mark });
			}
		},
		ended() {
			started.current = false;
			reached.current.clear();
			track("video-completed", { section: "video" });
		},
	};
}

/**
 * The page's theme as drawn: <html>'s data-theme, or the device's under "system". Client only,
 * since Player mounts after a press.
 */
function scheme(): Scheme {
	const theme = toTheme(document.documentElement.dataset.theme);
	if (theme !== "system") return theme;
	if (matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
	return "light";
}

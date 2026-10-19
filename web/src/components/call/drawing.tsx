import { cx } from "class-variance-authority";
import Image, { type StaticImageData } from "next/image";
import { useLocale } from "next-intl";

import access from "@/components/call/drawings/ltr/access.svg";
import busy from "@/components/call/drawings/ltr/busy.svg";
import failed from "@/components/call/drawings/ltr/failed.svg";
import missing from "@/components/call/drawings/ltr/missing.svg";
import mobile from "@/components/call/drawings/ltr/mobile.svg";
import paused from "@/components/call/drawings/ltr/paused.svg";
import refused from "@/components/call/drawings/ltr/refused.svg";
import system from "@/components/call/drawings/ltr/system.svg";
import unsupported from "@/components/call/drawings/ltr/unsupported.svg";
import accessRtl from "@/components/call/drawings/rtl/access.svg";
import busyRtl from "@/components/call/drawings/rtl/busy.svg";
import failedRtl from "@/components/call/drawings/rtl/failed.svg";
import missingRtl from "@/components/call/drawings/rtl/missing.svg";
import mobileRtl from "@/components/call/drawings/rtl/mobile.svg";
import pausedRtl from "@/components/call/drawings/rtl/paused.svg";
import refusedRtl from "@/components/call/drawings/rtl/refused.svg";
import systemRtl from "@/components/call/drawings/rtl/system.svg";
import unsupportedRtl from "@/components/call/drawings/rtl/unsupported.svg";
import type { Problem, Reason } from "@/components/call/problems";
import { direction, toLocale } from "@/i18n/config";

/**
 * A drawing in each reading direction: `ltr/` for English, and its mirror in `rtl/` for Arabic,
 * so it leads from the start side either way.
 */
type Drawn = { ltr: StaticImageData; rtl: StaticImageData };

/**
 * Isometric line drawings in DESIGN.md's ink and greys, ink marking the fix; each moves one part
 * slowly, and holds still under reduced motion. All share one scale, so a laptop is the same size
 * in every one. A closed prompt and a block share one drawing, as they share one message.
 */
const PROBLEMS: Record<Reason, Drawn> = {
	mobile: { ltr: mobile, rtl: mobileRtl },
	unsupported: { ltr: unsupported, rtl: unsupportedRtl },
	dismissed: { ltr: refused, rtl: refusedRtl },
	blocked: { ltr: refused, rtl: refusedRtl },
	system: { ltr: system, rtl: systemRtl },
	missing: { ltr: missing, rtl: missingRtl },
	"in-use": { ltr: busy, rtl: busyRtl },
	other: { ltr: failed, rtl: failedRtl },
};

/** The problem's drawing. */
export function Drawing({ problem }: { problem: Problem }) {
	return <Picture drawn={PROBLEMS[problem.reason]} />;
}

/** The laptop beside its webcam and a pause badge, for the call while the camera is off. */
export function Paused() {
	return <Picture drawn={{ ltr: paused, rtl: pausedRtl }} />;
}

/** The laptop with the camera and mic it asks access for. */
export function Access() {
	return <Picture drawn={{ ltr: access, rtl: accessRtl }} />;
}

/**
 * The drawings are drawn light; on a dark page, inverting them turns white faces black and ink
 * lines white. The theme is <html>'s data-theme, or the device's under "system".
 */
const THEMED = "in-data-[theme=dark]:invert dark:in-data-[theme=system]:invert";

/** A drawing at its own size, shrinking only on a narrow screen; decorative, so hidden from screen readers. */
function Picture({ drawn }: { drawn: Drawn }) {
	const src = drawn[direction(toLocale(useLocale()))];
	return <Image src={src} alt="" className={cx("h-auto max-w-full", THEMED)} />;
}

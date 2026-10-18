import { cx } from "class-variance-authority";
import Image, { type StaticImageData } from "next/image";

import access from "@/components/call/drawings/access.svg";
import blocked from "@/components/call/drawings/blocked.svg";
import busy from "@/components/call/drawings/busy.svg";
import devices from "@/components/call/drawings/devices.svg";
import missing from "@/components/call/drawings/missing.svg";
import mobile from "@/components/call/drawings/mobile.svg";
import paused from "@/components/call/drawings/paused.svg";
import system from "@/components/call/drawings/system.svg";
import unsupported from "@/components/call/drawings/unsupported.svg";
import type { Problem, Reason } from "@/components/call/problems";

/**
 * Line drawings, 16:9 like the camera they stand in for: ink for the subject, faint for the
 * scenery, link blue for what the candidate clicks or changes.
 */
const PROBLEMS: Record<Reason, StaticImageData> = {
	mobile,
	unsupported,
	dismissed: blocked,
	blocked,
	system,
	missing,
	"in-use": busy,
	other: devices,
};

/** The problem's drawing. */
export function Drawing({ problem }: { problem: Problem }) {
	return <Picture src={PROBLEMS[problem.reason]} />;
}

/** A camera with pause bars, for the call while the camera is off. */
export function Paused() {
	return <Picture src={paused} />;
}

/**
 * The drawings are drawn in dark colours; on a light page, inverting them keeps the greys and
 * turning the hue back keeps the blue. The theme is <html>'s data-theme, or the device's under
 * "system".
 */
const THEMED =
	"invert hue-rotate-180 in-data-[theme=dark]:invert-0 in-data-[theme=dark]:hue-rotate-0 dark:in-data-[theme=system]:invert-0 dark:in-data-[theme=system]:hue-rotate-0";

/** Our mark with the camera and the mic it asks for in orbit around it. */
export function Access() {
	return <Image src={access} alt="" className={cx("w-56", THEMED)} />;
}

/** A drawing as wide as its place allows; decorative, so hidden from screen readers. */
function Picture({ src }: { src: StaticImageData }) {
	return <Image src={src} alt="" className={cx("w-full", THEMED)} />;
}

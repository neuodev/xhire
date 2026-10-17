"use client";

import { Lock, MicOff, SlidersHorizontal, VideoOff } from "lucide-react";
import { useTranslations } from "next-intl";

import { type Browser, browserName, platform, type System } from "@/components/call/browser";
import type { Problem } from "@/components/call/problems";

/** Where a block is lifted: a browser's site settings, or a system's privacy settings. */
type Guide = "chromium" | "firefox" | Exclude<System, "other">;

/** What went wrong, as a problem's heading. */
export function Title({ problem }: { problem: Problem }) {
	const t = useTranslations("call.help.title");
	return t(problem.reason, { device: problem.device });
}

/** What to do: two steps where we know where the block is lifted, one line otherwise. */
export function Remedy({ problem }: { problem: Problem }) {
	const t = useTranslations("call.help");
	const where = guide(problem);
	const values = { device: problem.device, browser: name(platform().browser) };
	if (where === null)
		return <p className="text-body-md text-body">{t(`hint.${problem.reason}`, values)}</p>;
	const rich = { ...values, icon: () => <Icon problem={problem} /> };
	return (
		<ol className="list-decimal space-y-1 ps-5 text-body-md text-body">
			<li>{t.rich(`steps.${where}.first`, rich)}</li>
			<li>{t.rich(`steps.${where}.second`, rich)}</li>
		</ol>
	);
}

/** Where `problem` is fixed, or null when we have no steps for it. */
function guide({ reason }: Problem): Guide | null {
	const { browser, system } = platform();
	if (reason !== "blocked" && reason !== "system") return null;
	if (system === "ios") return "ios";
	if (reason === "blocked") return browser === "firefox" ? "firefox" : "chromium";
	if (system === "other") return null;
	return system;
}

/** The address bar icon to click: Edge's lock, Firefox's crossed device, Chrome's sliders. */
function Icon({ problem }: { problem: Problem }) {
	const { browser } = platform();
	const className = "inline size-4 align-text-bottom text-ink";
	if (browser === "edge") return <Lock className={className} aria-hidden />;
	if (browser !== "firefox") return <SlidersHorizontal className={className} aria-hidden />;
	if (problem.device === "microphone") return <MicOff className={className} aria-hidden />;
	return <VideoOff className={className} aria-hidden />;
}

/** The browser's name, or Chrome's, the one we point an unsupported browser to. */
function name(browser: Browser | null): string {
	if (browser === null) return browserName("chrome");
	return browserName(browser);
}

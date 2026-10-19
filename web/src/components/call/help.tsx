"use client";

import { useTranslations } from "next-intl";

import { type Browser, browserName, platform } from "@/components/call/browser";
import { type Problem, refused } from "@/components/call/problems";

/** What went wrong, as a problem's heading. */
export function Title({ problem }: { problem: Problem }) {
	const t = useTranslations("call.help.title");
	return t(message(problem), { device: problem.device });
}

/** What to do, in one line. */
export function Remedy({ problem }: { problem: Problem }) {
	const t = useTranslations("call.help.hint");
	return (
		<p className="text-pretty text-body-lg text-body">{t(message(problem), values(problem))}</p>
	);
}

/** The hint's values. Only a system block names the browser, read in the browser alone. */
function values({ reason, device }: Problem): Record<string, string> {
	if (reason !== "system") return { device };
	return { device, browser: name(platform().browser) };
}

/** The problem's message; a closed prompt and a block read the same. */
function message(problem: Problem): string {
	if (refused(problem)) return "refused";
	return problem.reason;
}

/** The browser's name, or Chrome's, the one we point an unsupported browser to. */
function name(browser: Browser | null): string {
	if (browser === null) return browserName("chrome");
	return browserName(browser);
}

"use client";

import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";

import { Access, Drawing } from "@/components/call/drawing";
import { Remedy, Title } from "@/components/call/help";
import type { Problem, Reason } from "@/components/call/problems";
import { Scene } from "@/components/call/scene";
import { Button } from "@/components/common/button";
import { useCopy } from "@/hooks/copy";

/** While the browser's prompt is open: what it asks for. */
export function Asking() {
	const t = useTranslations("call.lobby");
	return (
		<Page drawing={<Access />}>
			<h1 className="text-balance text-heading-md text-ink">{t("ask")}</h1>
			<p className="text-pretty text-body-lg text-body">{t("asking")}</p>
		</Page>
	);
}

/** A problem's drawing, then what happened, and the button that fixes it. */
export function Trouble({ problem, retry }: { problem: Problem; retry: () => void }) {
	return (
		<Page drawing={<Drawing problem={problem} />} actions={<Fix problem={problem} retry={retry} />}>
			<h1 className="text-balance text-heading-md text-ink">
				<Title problem={problem} />
			</h1>
			<Remedy problem={problem} />
		</Page>
	);
}

/** A scene at the page's centre. */
function Page(props: ComponentProps<typeof Scene>) {
	return (
		<main className="grid flex-1 place-items-center overflow-y-auto p-6">
			<Scene {...props} />
		</main>
	);
}

/**
 * Allow brings a closed prompt back, Copy link moves the interview to a computer or another browser,
 * and Try again covers what no event tells us has cleared. A block has no button: only the
 * browser's settings lift it.
 */
function Fix({ problem, retry }: { problem: Problem; retry: () => void }) {
	const t = useTranslations("call");
	if (problem.reason === "blocked") return null;
	if (problem.reason === "dismissed")
		return (
			<Button size="lg" track="allow-devices" onClick={retry}>
				{t("lobby.allow")}
			</Button>
		);
	if (ELSEWHERE.includes(problem.reason)) return <CopyLink />;
	return (
		<Button size="lg" variant="secondary" track="retry-devices" onClick={retry}>
			{t("retry")}
		</Button>
	);
}

/** Problems no retry fixes on this device: the interview moves to a computer or another browser. */
const ELSEWHERE: Reason[] = ["mobile", "unsupported", "missing"];

/** Copies this page's link, to open the interview elsewhere. */
function CopyLink() {
	const t = useTranslations("call.lobby");
	const { copied, copy } = useCopy();
	const label = copied ? t("copied") : t("copyLink");
	return (
		<Button
			size="lg"
			variant="secondary"
			track="copy-call-link"
			onClick={() => void copy(window.location.href)}
		>
			{label}
		</Button>
	);
}

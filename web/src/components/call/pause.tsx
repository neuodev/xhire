"use client";

import { useLocalParticipant } from "@livekit/components-react";
import { safePromise } from "@xhire/common";
import { Video } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";

import type { Ending } from "@/components/call/call";
import { Drawing, Paused } from "@/components/call/drawing";
import { Remedy, Title } from "@/components/call/help";
import { diagnose, type Problem, trouble, watch } from "@/components/call/problems";
import { Button } from "@/components/common/button";
import { useEver } from "@/hooks/ever";

/** How long the camera can be off in all during a call, in milliseconds, before the call ends. */
const PAUSE_BUDGET_MS = 120_000;

/** Seconds in a minute. */
const SECONDS_PER_MINUTE = 60;

/** Milliseconds in a second. */
const MS_PER_SECOND = 1000;

/**
 * Covers the call while the camera is off, once it has been on; the agent waits too. Pauses
 * share one budget, so turning the camera on for a moment does not refill it. Example: off for
 * 1:30, on, then off again, the call ends 30 s later.
 */
export function Pause({ end }: { end: (ending: Ending) => Promise<void> }) {
	const { isCameraEnabled } = useLocalParticipant();
	const paused = useEver(isCameraEnabled) && !isCameraEnabled;
	const left = useBudget(paused);
	useEffect(() => {
		if (left === 0) void end("paused");
	}, [left, end]);
	if (!paused) return null;
	return <Cover left={left} />;
}

/**
 * The paused call, or what stopped the camera; the camera comes back by itself once fixed. A
 * region, not a dialog: the controls around it stay usable.
 */
function Cover({ left }: { left: number }) {
	const t = useTranslations("call.pause");
	const title = useId();
	const { localParticipant } = useLocalParticipant();
	const [problem, setProblem] = useState<Problem | null>(null);
	const [turning, setTurning] = useState(false);

	useEffect(() => {
		void trouble("camera").then(setProblem);
	}, []);
	useEffect(() => {
		if (problem === null) return;
		return watch(problem, () => void safePromise(localParticipant.setCameraEnabled(true)));
	}, [problem, localParticipant]);

	async function turnOn() {
		setTurning(true);
		const turned = await safePromise(localParticipant.setCameraEnabled(true));
		setTurning(false);
		if (turned.errored()) setProblem(await diagnose({ error: turned.error(), elapsed: 0 }));
	}

	return (
		<section
			aria-labelledby={title}
			className="absolute inset-0 z-20 grid place-items-center overflow-y-auto bg-canvas p-6"
		>
			<div className="flex w-full max-w-sm flex-col items-start">
				<div className="mb-7">
					<Picture problem={problem} />
				</div>
				<div aria-live="assertive" className="flex flex-col items-start gap-2">
					<h2 id={title} className="text-balance text-heading-md text-ink">
						<Heading problem={problem} />
					</h2>
					<Advice problem={problem} />
				</div>
				<div className="mt-5 flex flex-col items-start gap-3">
					<Button size="lg" track="resume-camera" disabled={turning} onClick={turnOn}>
						<Video className="size-5" aria-hidden />
						{t("resume")}
					</Button>
					<p className="text-body-sm text-mute">{t("ends", { time: clock(left) })}</p>
				</div>
			</div>
		</section>
	);
}

/** The pause drawing, or the problem's. */
function Picture({ problem }: { problem: Problem | null }) {
	if (problem === null) return <Paused />;
	return <Drawing problem={problem} />;
}

/** "The interview is paused", or what stopped the camera. */
function Heading({ problem }: { problem: Problem | null }) {
	const t = useTranslations("call.pause");
	if (problem === null) return t("title");
	return <Title problem={problem} />;
}

/** Turn the camera on, or what fixes the problem. */
function Advice({ problem }: { problem: Problem | null }) {
	const t = useTranslations("call.pause");
	if (problem === null) return <p className="text-pretty text-body-lg text-body">{t("hint")}</p>;
	return <Remedy problem={problem} />;
}

/** Whole seconds left of the pause budget, spent only while `paused`. */
function useBudget(paused: boolean): number {
	const spent = useRef(0);
	const [left, setLeft] = useState(PAUSE_BUDGET_MS);
	useEffect(() => {
		if (!paused) return;
		const started = Date.now();
		const tick = () =>
			setLeft(Math.max(0, PAUSE_BUDGET_MS - spent.current - (Date.now() - started)));
		const timer = setInterval(tick, MS_PER_SECOND);
		return () => {
			clearInterval(timer);
			spent.current += Date.now() - started;
		};
	}, [paused]);
	return Math.ceil(left / MS_PER_SECOND);
}

/** `seconds` as minutes and seconds. Example: 65 is "1:05". */
function clock(seconds: number): string {
	const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
	return `${minutes}:${String(seconds % SECONDS_PER_MINUTE).padStart(2, "0")}`;
}

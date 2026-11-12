"use client";

/** The pause that covers the call while the candidate's camera is off (Pause). */

import { safe } from "@xhire/common";
import { Video } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";

import type { Ending } from "@/components/call/call";
import { Drawing, Paused } from "@/components/call/drawing";
import { Remedy, Title } from "@/components/call/help";
import { useLive } from "@/components/call/live";
import { diagnose, type Problem, trouble, watch } from "@/components/call/problems";
import { Scene } from "@/components/call/scene";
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
	const on = useLive("candidate").camera.on;
	const paused = useEver(on) && !on;
	const left = useBudget(paused);

	/** Ends the call once the budget is spent. */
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
	const enable = useLive("candidate").camera.enable;
	const [problem, setProblem] = useState<Problem | null>(null);
	const [turning, setTurning] = useState(false);

	/** Why the camera went off, if the browser says: blocked or unplugged; null when turned off. */
	useEffect(() => {
		void trouble("camera").then(setProblem);
	}, []);

	/** Turns the camera back on each time the problem may have cleared. */
	useEffect(() => {
		if (problem === null) return;
		return watch(problem, () => void safe(enable()));
	}, [problem, enable]);

	/** Turns the camera on as asked, or says why it would not. */
	async function turnOn() {
		setTurning(true);
		const turned = await safe(enable());
		setTurning(false);
		if (turned.errored()) setProblem(await diagnose({ error: turned.error(), elapsed: 0 }));
	}

	return (
		<section
			aria-labelledby={title}
			className="absolute inset-0 z-20 grid place-items-center overflow-y-auto bg-canvas p-6"
		>
			<Scene
				live="assertive"
				drawing={<Picture problem={problem} />}
				actions={
					<>
						<Button track="resume-camera" disabled={turning} onClick={turnOn}>
							<Video className="size-4" aria-hidden />
							{t("resume")}
						</Button>
						<p className="text-body-sm text-mute">{t("ends", { time: clock(left) })}</p>
					</>
				}
			>
				<h2 id={title} className="text-balance text-heading-md text-ink">
					<Heading problem={problem} />
				</h2>
				<Advice problem={problem} />
			</Scene>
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

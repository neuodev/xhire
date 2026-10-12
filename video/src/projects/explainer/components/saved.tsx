import type { ReactNode } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { clamp, glide, progress } from "@/projects/explainer/components/motion";
import { beat, RETURN, STEP } from "@/projects/explainer/components/saved/beats";
import { WEEK } from "@/projects/explainer/components/saved/layout";
import { Stage } from "@/projects/explainer/components/stage";
import { clashOf, type Hire, scheduleOf, TEAM } from "@/projects/explainer/components/week/data";
import { Label } from "@/projects/explainer/components/week/label";
import { type Looks, Week } from "@/projects/explainer/components/week/week";
import { useFormat, type VersionProps } from "@/projects/explainer/format";
import { pick } from "@/projects/explainer/language";

/**
 * "من غير ما فريقك يضيع وقته على حد مش مناسب": the mirror of the team scene, and one idea only,
 * the team's time. The same week comes back, now the whole team's; its red interviews lift off
 * one by one, the work they pushed aside slides back, and the clean week holds still.
 */
export function Saved({ format, theme, language }: VersionProps) {
	return (
		<Stage
			format={format}
			theme={theme}
			language={language}
		>
			<Fade>
				<TeamWeek />
			</Fade>
		</Stage>
	);
}

/** The same week as the team scene's first, now the whole team's. */
const schedule = scheduleOf(0);

/** When an interview starts lifting off: in the order they landed in the team scene. */
function lifting(hire: Hire): number {
	return beat.lift + hire.order * STEP;
}

function TeamWeek() {
	const frame = useCurrentFrame();
	const enter = progress({ frame, at: 0, frames: 10 });
	const still = WEEK[useFormat()];
	const place = { ...still, y: still.y + 16 * (1 - enter) };

	const looks: Looks = {
		fine: 1,
		work: (work) => {
			const clash = clashOf({ work, hires: schedule.hires });
			if (!clash) return { shown: 1, aside: 0, declined: 0 };
			// It widens back and its strike lifts once the interview on it has gone.
			const at = lifting(clash) + RETURN;
			return {
				shown: 1,
				aside: interpolate(frame, [at, at + 10], [1, 0], { ...clamp, easing: glide }),
				declined: 1 - progress({ frame, at, frames: 8 }),
			};
		},
		hire: (hire) => ({
			shown: 1 - progress({ frame, at: lifting(hire), frames: 8 }),
			red: 1,
		}),
		final: () => ({ shown: 0, ring: 0 }),
	};

	return (
		<>
			<Week
				schedule={schedule}
				place={place}
				opacity={enter}
				looks={looks}
			/>
			<Label
				people={TEAM}
				name={pick({ ar: "الفريق", en: "The team" })}
				place={place}
				opacity={enter}
			/>
		</>
	);
}

/** Clears the scene to the plain canvas over its last frames. */
function Fade({ children }: { children: ReactNode }) {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{ opacity: interpolate(frame, [beat.end - 6, beat.end], [1, 0], clamp) }}>
			{children}
		</AbsoluteFill>
	);
}

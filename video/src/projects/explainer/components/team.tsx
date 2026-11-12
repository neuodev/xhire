import type { ReactNode } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { clamp, glide, progress } from "@/projects/explainer/components/motion";
import { Stage } from "@/projects/explainer/components/stage";
import { beat } from "@/projects/explainer/components/team/beats";
import { ahmed, entrance, teammate } from "@/projects/explainer/components/team/camera";
import {
	clashOf,
	type Hire,
	type Person,
	type Schedule,
	scheduleOf,
	TEAM,
	type Work,
} from "@/projects/explainer/components/week/data";
import { Heading } from "@/projects/explainer/components/week/heading";
import { useColumns } from "@/projects/explainer/components/week/layout";
import { type Looks, shownWidth, Week } from "@/projects/explainer/components/week/week";
import { useFormat, type VersionProps } from "@/projects/explainer/format";

/**
 * "أربعة من الفريق وقّفوا شغلهم، عشان يقابلوا ناس مش مناسبين": أحمد's week fills with
 * interviews and screening calls that push his work aside and get it declined; the camera pulls
 * back to four weeks just like it, and every candidate they met turns red.
 */
export function Team({ format, theme, language }: VersionProps) {
	return (
		<Stage
			format={format}
			theme={theme}
			language={language}
		>
			<Fade>
				<Teammate person={1} />
				<Teammate person={2} />
				<Teammate person={3} />
				<Ahmed />
			</Fade>
		</Stage>
	);
}

const schedules = TEAM.map((_, person) => scheduleOf(person));

function scheduleFor(person: number): Schedule {
	const schedule = schedules.at(person);
	if (!schedule) throw new Error(`no schedule for person ${person}`);
	return schedule;
}

/** When a hiring event lands on أحمد's week: one every `beat.step` frames, in landing order. */
function landing(hire: Hire): number {
	return beat.land + hire.order * beat.step;
}

/**
 * When a person's hiring events turn red: person by person, Sunday to Thursday, 1 frame per
 * day and 2 per person, so the red sweeps the grid in 10 frames and lands on "مناسبين".
 */
function redAt({ person, hire }: { person: number; hire: Hire }): number {
	return beat.unfit + 2 * person + hire.day;
}

/** أحمد's week: full size first, filling up, then pulled back into its quarter. */
function Ahmed() {
	const frame = useCurrentFrame();
	const schedule = scheduleFor(0);
	const format = useFormat();
	const columns = useColumns();
	const enter = progress({ frame, at: 0, frames: 10 });
	// The small type goes once the card is under about three quarters of its size.
	const fine = 1 - progress({ frame, at: beat.pull + 6, frames: 8 });
	const place = ahmed({ format, t: frame - beat.pull, fine });
	const shifted = { ...place, y: place.y + 16 * (1 - enter) };

	const work = (entry: Work) => {
		const clash = clashOf({ work: entry, hires: schedule.hires });
		const shown = progress({ frame, at: entry.day + (entry.from - 9) / 2, frames: 8 });
		if (!clash) return { shown, aside: 0, declined: 0 };
		const at = landing(clash);
		return {
			shown,
			aside: interpolate(frame, [at, at + 8], [0, 1], { ...clamp, easing: glide }),
			declined: progress({ frame, at: beat.stop + 2 * entry.day, frames: 8 }),
		};
	};

	const looks: Looks = {
		fine,
		work,
		hire: (hire) => ({
			shown: progress({ frame, at: landing(hire) + 4, frames: 8 }),
			red: progress({ frame, at: redAt({ person: 0, hire }), frames: 6 }),
		}),
		final: () => ({ shown: 0, ring: 0 }),
	};

	return (
		<>
			<Week
				schedule={schedule}
				place={shifted}
				opacity={enter}
				looks={looks}
				gutter={looks.fine}
				bar={looks.fine}
			/>
			<Heading
				person={personOf(0)}
				place={shifted}
				width={shownWidth({ columns, gutter: fine })}
				opacity={progress({ frame, at: 4, frames: 10 })}
			/>
		</>
	);
}

/** جلال, عمر or نادر: already overrun when they come in, as the camera settles. */
function Teammate({ person }: { person: number }) {
	const frame = useCurrentFrame();
	const format = useFormat();
	const columns = useColumns();
	const schedule = scheduleFor(person);
	const place = teammate({ format, person, t: frame - beat.pull });
	const enter = progress({ frame, at: beat.pull + entrance({ format, person }), frames: 10 });
	const shifted = { ...place, y: place.y + 16 * (1 - enter) };

	const looks: Looks = {
		fine: 0,
		work: (entry) => {
			const busy = clashOf({ work: entry, hires: schedule.hires }) ? 1 : 0;
			return { shown: 1, aside: busy, declined: busy };
		},
		hire: (hire) => ({
			shown: 1,
			red: progress({ frame, at: redAt({ person, hire }), frames: 6 }),
		}),
		final: () => ({ shown: 0, ring: 0 }),
	};

	return (
		<>
			<Week
				schedule={schedule}
				place={shifted}
				opacity={enter}
				looks={looks}
				gutter={0}
				bar={0}
			/>
			<Heading
				person={personOf(person)}
				place={shifted}
				width={shownWidth({ columns, gutter: 0 })}
				opacity={enter}
			/>
		</>
	);
}

function personOf(person: number): Person {
	const found = TEAM.at(person);
	if (!found) throw new Error(`no teammate ${person}`);
	return found;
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

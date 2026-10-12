import { useCurrentFrame } from "remotion";
import { advance, calls } from "@/projects/explainer/components/calls/beats";
import { DRAWN, seen, standing } from "@/projects/explainer/components/calls/layout";
import { type Applicant, applicants, arrival } from "@/projects/explainer/components/line/layout";
import { Person } from "@/projects/explainer/components/line/person";
import { useFormat } from "@/projects/explainer/format";

/** The frame the line starts coming in, front first. */
const ENTER = 2;

/**
 * The front of the line of 300, waiting for the call card. Whoever is called leaves the line
 * (the seat draws them from then on) and everyone behind moves up a place.
 */
export function Line() {
	const frame = useCurrentFrame();
	const waiting = applicants.slice(0, DRAWN).filter((applicant) => !called({ frame, applicant }));

	return (
		<>
			{waiting.map((applicant) => (
				<Waiting
					key={applicant.position}
					applicant={applicant}
				/>
			))}
		</>
	);
}

/** Whether this person has already left the line for their call. */
function called({ frame, applicant }: { frame: number; applicant: Applicant }): boolean {
	const call = calls.at(applicant.position);
	if (!call) return false;
	return frame >= call.start;
}

/**
 * One person in line, one place further up for every call ahead of them. In portrait the tail
 * of the wound line shows faintly, so they sit inside a layer at that strength.
 */
function Waiting({ applicant }: { applicant: Applicant }) {
	const frame = useCurrentFrame();
	const format = useFormat();
	const where = standing({
		format,
		position: applicant.position - advance({ frame, position: applicant.position }),
	});
	if (!seen(where)) return null;

	return (
		<div style={{ opacity: where.shown }}>
			<Person
				spot={where.spot}
				y={where.y}
				shade={applicant.shade}
				shown={arrival({ frame, at: ENTER, position: applicant.position })}
			/>
		</div>
	);
}

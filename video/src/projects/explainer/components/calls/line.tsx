import { useCurrentFrame } from "remotion";
import { advance, calls } from "@/projects/explainer/components/calls/beats";
import { DRAWN, view } from "@/projects/explainer/components/calls/layout";
import {
	type Applicant,
	applicants,
	arrival,
	LINE,
	onScreen,
	place,
} from "@/projects/explainer/components/line/layout";
import { Person } from "@/projects/explainer/components/line/person";

// The frame the line starts coming in, front first.
const ENTER = 2;

// The front of the line of 300, waiting for the call card. Whoever is called leaves the line
// (the seat draws them from then on) and everyone behind moves up a place.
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

// Whether this person has already left the line for their call.
function called({ frame, applicant }: { frame: number; applicant: Applicant }): boolean {
	const call = calls.at(applicant.position);
	if (!call) return false;
	return frame >= call.start;
}

// One person in line, one place further up for every call ahead of them.
function Waiting({ applicant }: { applicant: Applicant }) {
	const frame = useCurrentFrame();
	const spot = place({
		view,
		position: applicant.position - advance({ frame, position: applicant.position }),
	});
	if (!onScreen(spot)) return null;

	return (
		<Person
			spot={spot}
			y={LINE.y}
			shade={applicant.shade}
			shown={arrival({ frame, at: ENTER, position: applicant.position })}
		/>
	);
}

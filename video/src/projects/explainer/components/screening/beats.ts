import { type Source, STREAM } from "@/projects/explainer/components/screening/layout";
import { word } from "@/projects/explainer/timeline";

// Where a word starts, in frames from the scene's first frame.
function at(text: string): number {
	return word({ scene: "screening", text }).from;
}

// The scene's beats, each landing just before Ahmed's word.
export const beats = {
	lens: at("XHire") - 2,
	stream: at("بيقرا") - 2,
	count: at("بيقرا"),
	done: at("portfolio") - 2,
};

// When each source node appears.
export const appear: Record<Source, number> = {
	github: at("جيت") - 2,
	linkedin: at("ولينكد") - 2,
	portfolio: at("portfolio") - 2,
};

// The frame the CV in position `order` enters from the right edge.
export function entry(order: number): number {
	return beats.stream + order * STREAM.interval;
}

// The frame that CV reaches the lens centre, and its profile starts on its way out.
export function arrival(order: number): number {
	return entry(order) + STREAM.travel;
}

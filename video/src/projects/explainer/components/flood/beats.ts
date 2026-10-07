import { scenes, word } from "@/projects/explainer/timeline";

function at(text: string) {
	return word({ scene: "flood", text });
}

const flood = at("ال300");

// The frames the scene moves on, each a few frames ahead of the word it lands on.
export const beats = {
	// "سينيور software engineer": the title, one word each.
	title: {
		senior: at("سينيور").from - 2,
		software: at("software").from - 2,
		engineer: at("engineer").from - 2,
	},
	// "لينكد إن": the post goes public.
	linkedin: at("لينكد").from - 2,
	// "والمتقدمين عدوا ال300": the count races from nothing to 300 as Ahmed says it.
	applicants: at("والمتقدمين").from - 4,
	// The post leaves the centre for the pile just before the applicants arrive.
	aside: at("والمتقدمين").from - 12,
	count: at("والمتقدمين").from,
	full: flood.from + 6,
	plus: flood.to - 2,
	// "بس المشكلة ماكانتش في العدد": the post and its pile step back.
	back: at("بس").from - 2,
	// "المشكلة في الحسبة": the post and pile clear away, the headline rises onto the empty
	// canvas, then the sum is marked.
	clear: word({ scene: "flood", text: "المشكلة", nth: 2 }).from - 8,
	headline: word({ scene: "flood", text: "المشكلة", nth: 2 }).from,
	sum: at("الحسبة").from - 2,
	end: scenes.flood.duration,
};

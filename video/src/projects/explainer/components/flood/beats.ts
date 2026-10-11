import { scenes, word } from "@/projects/explainer/timeline";

function at(text: string) {
	return word({ scene: "flood", text });
}

const flood = at("التلتمية");

// The frames the scene moves on, each a few frames ahead of the word it lands on.
export const beats = {
	// "senior software engineer": the title, one word each.
	title: {
		senior: at("senior").from - 2,
		software: at("software").from - 2,
		engineer: at("engineer").from - 2,
	},
	// "على LinkedIn": the post goes public.
	linkedin: at("LinkedIn").from - 2,
	// "والمتقدمين عدّوا التلتمية": the count races from nothing to 300 as Ahmed says it.
	applicants: at("والمتقدمين").from - 4,
	// The post leaves the centre for the pile just before the applicants arrive.
	aside: at("والمتقدمين").from - 12,
	count: at("والمتقدمين").from,
	full: flood.from + 6,
	// "عدّوا التلتمية" is "passed 300": the plus opens the moment the count lands on 300, while
	// "التلتمية" is still being said (frames 175 to 185 of the word's 169 to 192).
	plus: flood.from + 6,
	end: scenes.flood.duration,
};

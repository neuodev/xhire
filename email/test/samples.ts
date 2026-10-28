import type { EmailProps } from "@/templates";

/** One email per template, by name: a new template fails to compile until it has one here. */
export const SAMPLES: { [Email in EmailProps as Email["template"]]: Email } = {
	interview: {
		template: "interview",
		locale: "en",
		name: "Galal",
		role: "Senior Backend Engineer",
		company: "Xhire",
		link: "https://xhire.net/c/applications/01JZ8Q3K7M/interview/screening",
	},
	assessment: {
		template: "assessment",
		locale: "en",
		name: "Galal",
		role: "Senior Backend Engineer",
		company: "Xhire",
		link: "https://xhire.net/c/applications/01JZ8Q3K7M/assessment",
	},
	reminder: {
		template: "reminder",
		locale: "en",
		name: "Galal",
		role: "Senior Backend Engineer",
		company: "Xhire",
		line: "submit",
		link: "https://xhire.net/c/applications/01JZ8Q3K7M/assessment",
	},
	submission: {
		template: "submission",
		locale: "en",
		name: "Galal",
		role: "Senior Backend Engineer",
		company: "Xhire",
		link: "https://xhire.net/c/applications/01JZ8Q3K7M/assessment",
	},
};

import type { EmailProps } from "@/templates";

/** One email per template, by name: a new template fails to compile until it has one here. */
export const SAMPLES: { [Email in EmailProps as Email["template"]]: Email } = {
	"screening-invitation": {
		template: "screening-invitation",
		locale: "en",
		name: "Galal",
		role: "Senior Backend Engineer",
		company: "Xhire",
		link: "https://xhire.net/c/applications/01JZ8Q3K7M/interview/screening",
	},
	"technical-invitation": {
		template: "technical-invitation",
		locale: "en",
		name: "Galal",
		role: "Senior Backend Engineer",
		company: "Xhire",
		link: "https://xhire.net/c/applications/01JZ8Q3K7M/interview/technical",
	},
	"assessment-invitation": {
		template: "assessment-invitation",
		locale: "en",
		name: "Galal",
		role: "Senior Backend Engineer",
		company: "Xhire",
		link: "https://xhire.net/c/applications/01JZ8Q3K7M/assessment",
	},
	"assessment-reminder": {
		template: "assessment-reminder",
		locale: "en",
		name: "Galal",
		role: "Senior Backend Engineer",
		company: "Xhire",
		line: "submit",
		link: "https://xhire.net/c/applications/01JZ8Q3K7M/assessment",
	},
	"assessment-submission": {
		template: "assessment-submission",
		locale: "en",
		name: "Galal",
		role: "Senior Backend Engineer",
		company: "Xhire",
		link: "https://xhire.net/c/applications/01JZ8Q3K7M/assessment",
	},
};

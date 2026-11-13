import type { EmailProps } from "@/templates";

/** One email per template, by name: a new template fails to compile until it has one here. */
export const SAMPLES: { [Email in EmailProps as Email["template"]]: Email } = {
	"interview-invitation": {
		template: "interview-invitation",
		locale: "en",
		name: "Galal",
		role: "Senior Backend Engineer",
		company: "Xhire",
		kind: "screening",
		link: "https://xhire.net/c/applications/01JZ8Q3K7M/interview/screening",
	},
	"interview-reminder": {
		template: "interview-reminder",
		locale: "en",
		name: "Galal",
		role: "Senior Backend Engineer",
		company: "Xhire",
		kind: "screening",
		type: "resume",
		link: "https://xhire.net/c/applications/01JZ8Q3K7M/interview/screening",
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
		type: "submit",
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
	"auth-verify-email": { template: "auth-verify-email", locale: "en", code: "048213" },
	"auth-login": { template: "auth-login", locale: "en", code: "048213" },
	"auth-reset-password": { template: "auth-reset-password", locale: "en", code: "048213" },
};

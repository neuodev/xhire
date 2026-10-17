import type { EmailProps } from "@/templates";

/** One email per template, by name: a new template fails to compile until it has one here. */
export const SAMPLES: { [Email in EmailProps as Email["template"]]: Email } = {
	hello: { template: "hello", locale: "en", name: "Sara" },
	interview: {
		template: "interview",
		locale: "en",
		name: "Sara",
		link: "https://xhire.net/c/applications/01JZ8Q3K7M/interview",
	},
};

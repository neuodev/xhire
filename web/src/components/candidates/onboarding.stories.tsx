import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { LocationIdSchema, SkillIdSchema } from "@xhire/common";
import { fireEvent, userEvent } from "storybook/test";

import { OnboardingForm } from "@/components/candidates/onboarding";
import { buildNewProfileForm, type ProfileForm } from "@/components/candidates/schema";

/** A new candidate's blanks: his name from signing up, nothing else yet. */
const BLANK: ProfileForm = buildNewProfileForm({ firstName: "Galal", lastName: "Mohamed" });

/** Galal's profile with every step but the CV saved. */
const GALAL: ProfileForm = {
	firstName: "Galal",
	lastName: "Mohamed",
	phone: "01001234567",
	location: {
		text: "Nasr City, Cairo",
		picked: {
			id: LocationIdSchema.parse("4c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f"),
			name: { ar: null, en: "Nasr City" },
			parent: { name: { ar: null, en: "Cairo" } },
		},
	},
	experience: "4",
	skills: [
		{
			id: SkillIdSchema.parse("7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b0001"),
			name: { ar: null, en: "TypeScript" },
			iconUrl: null,
		},
		{
			id: SkillIdSchema.parse("7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b0002"),
			name: { ar: null, en: "PostgreSQL" },
			iconUrl: null,
		},
	],
	github: "galal-mohamed",
	linkedin: "galal-mohamed",
	portfolio: "https://galal.dev",
};

/** A drawn element of the step, by a selector, or why the story can't go on. */
function find(canvasElement: HTMLElement, selector: string): HTMLElement {
	const found = canvasElement.querySelector<HTMLElement>(selector);
	if (found === null) throw new Error(`${selector} is not drawn`);
	return found;
}

/** Sends the step, as its Continue (or its last step's finish) does. */
async function submit(canvasElement: HTMLElement) {
	await userEvent.click(find(canvasElement, 'button[type="submit"]'));
}

/** Hands the CV step's file input a file, as picking one in the system's dialog would. */
function pickCv(canvasElement: HTMLElement, file: File) {
	const input = find(canvasElement, "input#cv");
	const picked = new DataTransfer();
	picked.items.add(file);
	fireEvent.change(input, { target: { files: picked.files } });
}

/**
 * A new candidate's onboarding, one step to a screen, as its page centres it on the panel: who they
 * are, their experience, their work online, then their first CV, each starting where the saved
 * profile leaves off. Sent blank, a step marks what it needs; sent filled in, its save runs on the
 * server, which Storybook has none of, so it fails as it would offline. Languages and themes come
 * from the toolbar.
 */
const meta = {
	title: "Candidates/Onboarding",
	component: OnboardingForm,
	args: { next: "/c/jobs", defaults: BLANK, photo: null, start: "about" },
	argTypes: {
		start: { control: "inline-radio", options: ["about", "experience", "links", "cv"] },
	},
	/** The App Router, which finishing replaces the page with. */
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<main className="flex min-h-dvh flex-col items-center justify-center bg-panel py-12">
				<Story />
			</main>
		),
	],
} satisfies Meta<typeof OnboardingForm>;

export default meta;

/** A story of onboarding. */
type Story = StoryObj<typeof meta>;

/** The first step, about them: their name from signing up, the rest blank, and no way back. */
export const About: Story = {};

/** The second step, their experience and skills, with the way back. */
export const Experience: Story = { args: { defaults: GALAL, start: "experience" } };

/** The third step, their work online, filled in as saved. */
export const Links: Story = { args: { defaults: GALAL, start: "links" } };

/** The last step, their first CV, which finishes onboarding. */
export const Cv: Story = { args: { defaults: GALAL, start: "cv" } };

/** The first step sent blank: each field it needs says so. */
export const AboutRequired: Story = { play: ({ canvasElement }) => submit(canvasElement) };

/** The second step sent blank: the years and the skills say so. */
export const ExperienceRequired: Story = {
	args: { defaults: { ...GALAL, experience: "", skills: [] }, start: "experience" },
	play: ({ canvasElement }) => submit(canvasElement),
};

/**
 * The third step sent with its usernames blank and a GitHub link as the portfolio, which has its
 * own field: each says what is wrong.
 */
export const LinksInvalid: Story = {
	args: {
		defaults: { ...GALAL, github: "", linkedin: "", portfolio: "https://github.com/galal" },
		start: "links",
	},
	play: ({ canvasElement }) => submit(canvasElement),
};

/** The first step changed and sent, which fails to save: it says so over its buttons. */
export const SaveFailed: Story = {
	args: { defaults: GALAL },
	play: async ({ canvasElement }) => {
		await userEvent.type(find(canvasElement, "input#firstName"), "o");
		await submit(canvasElement);
	},
};

/** Finishing with no CV picked: the zone says one is needed. */
export const CvRequired: Story = {
	args: { defaults: GALAL, start: "cv" },
	play: ({ canvasElement }) => submit(canvasElement),
};

/** A Word file picked as the CV: the zone takes only a PDF, and says so. */
export const CvWrongType: Story = {
	args: { defaults: GALAL, start: "cv" },
	play: ({ canvasElement }) =>
		pickCv(
			canvasElement,
			new File(["x"], "Galal Mohamed CV.docx", {
				type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
			}),
		),
};

/** A PDF picked and sent, which fails to save: it says so over its buttons. */
export const CvFailed: Story = {
	args: { defaults: GALAL, start: "cv" },
	play: async ({ canvasElement }) => {
		pickCv(canvasElement, new File(["x"], "Galal Mohamed CV.pdf", { type: "application/pdf" }));
		await submit(canvasElement);
	},
};

/** A long name in the first step's fields. */
export const LongName: Story = {
	args: {
		defaults: { ...GALAL, firstName: "Abdelrahman Mostafa", lastName: "Abdelaziz El-Sayed" },
	},
};

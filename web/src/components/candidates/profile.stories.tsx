import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { LocationIdSchema, SkillIdSchema } from "@xhire/common";
import type { ChosenSkill } from "@xhire/db/schemas";
import { useState } from "react";

import {
	type FieldsLayout,
	type ProfileFieldStates,
	ProfileFields,
} from "@/components/candidates/profile";
import {
	buildNewProfileForm,
	type ProfileError,
	type ProfileForm,
} from "@/components/candidates/schema";
import { COLUMN_WIDTH } from "@/components/settings";

/** A skill from our catalogue, by its place in the list and its name. */
function skillOf(n: number, name: string): ChosenSkill {
	return {
		id: SkillIdSchema.parse(`7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b${String(n).padStart(4, "0")}`),
		name: { ar: null, en: name },
		iconUrl: null,
	};
}

/** Galal's profile, filled in: Nasr City, four years, three skills, and his work online. */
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
	skills: [skillOf(1, "TypeScript"), skillOf(2, "PostgreSQL"), skillOf(3, "Docker")],
	github: "galal-mohamed",
	linkedin: "galal-mohamed",
	portfolio: "https://galal.dev",
};

/** A new candidate's blanks: their name from signing up, nothing else yet. */
const BLANK: ProfileForm = buildNewProfileForm({ firstName: "Galal", lastName: "Mohamed" });

/** What a field shows of itself beyond its value: its error, and whether it saves or just saved. */
type Marks = {
	/** Each field's error, as the key of its message (profile.errors.*). */
	errors?: Partial<Record<keyof ProfileForm, ProfileError>>;
	/** The fields saving right now. */
	saving?: (keyof ProfileForm)[];
	/** The fields that have just saved, their check showing. */
	saved?: (keyof ProfileForm)[];
};

/**
 * The fields, each typed into as on the page, starting from `values` and showing `marks`; a
 * stand-in for the form or autosave each binds to in the app, which Storybook has no server for.
 */
function Fields({
	values,
	layout,
	marks,
}: {
	values: ProfileForm;
	layout: FieldsLayout;
	marks: Marks;
}) {
	const [state, setState] = useState(values);

	/** One field's state: its value as typed, and the marks the story gives it. */
	function stateOf<K extends keyof ProfileForm>(field: K) {
		return {
			value: state[field],
			onChange: (value: ProfileForm[K]) => setState((current) => ({ ...current, [field]: value })),
			error: marks.errors?.[field],
			saving: marks.saving?.includes(field) === true,
			saved: marks.saved?.includes(field) === true,
		};
	}

	const fields: ProfileFieldStates = {
		firstName: stateOf("firstName"),
		lastName: stateOf("lastName"),
		phone: stateOf("phone"),
		location: stateOf("location"),
		experience: stateOf("experience"),
		skills: stateOf("skills"),
		github: stateOf("github"),
		linkedin: stateOf("linkedin"),
		portfolio: stateOf("portfolio"),
	};
	return (
		<div className={`flex flex-col gap-8 py-12 ${COLUMN_WIDTH}`}>
			<ProfileFields fields={fields} photo={null} layout={layout} />
		</div>
	);
}

/**
 * A candidate's profile as fields, a settings row each: under headings on their profile page,
 * as bare cards in onboarding's steps; blank, filled in, each field's errors, saving and just
 * saved, and long content. The skills and places suggested as they type come from the server,
 * which Storybook has none of. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Candidates/Profile fields",
	component: Fields,
	args: { values: GALAL, layout: "settings", marks: {} },
	argTypes: { layout: { control: "inline-radio", options: ["settings", "step"] } },
	/** The App Router, which the photo's row reads the page again with. */
	parameters: { nextjs: { appDirectory: true } },
} satisfies Meta<typeof Fields>;

export default meta;

/** A story of the fields. */
type Story = StoryObj<typeof meta>;

/** On the profile page, filled in: each part a heading over its card. */
export const Filled: Story = {};

/** In onboarding, a new candidate's blanks: cards alone, the steps' titles saying what they are. */
export const Blank: Story = { args: { values: BLANK, layout: "step" } };

/** Sent blank: every required field says so. */
export const Required: Story = {
	args: {
		values: { ...BLANK, firstName: "", lastName: "" },
		layout: "step",
		marks: {
			errors: {
				firstName: "required",
				lastName: "required",
				phone: "required",
				location: "required",
				experience: "required",
				skills: "required",
				github: "required",
				linkedin: "required",
			},
		},
	},
};

/** Each field filled in wrong, saying how. */
export const Invalid: Story = {
	args: {
		values: {
			...GALAL,
			phone: "0100",
			location: { text: "Atlantis", picked: null },
			experience: "3.5",
			github: "galal mohamed",
			linkedin: "galal mohamed",
			portfolio: "https://github.com/galal-mohamed",
		},
		marks: {
			errors: {
				phone: "phone",
				location: "place",
				experience: "years",
				github: "github",
				linkedin: "linkedin",
				portfolio: "portfolio",
			},
		},
	},
};

/** The phone saving as the profile page autosaves it, and the location just saved. */
export const Saving: Story = { args: { marks: { saving: ["phone"], saved: ["location"] } } };

/** A long name, a long portfolio link and many skills, each wrapping or cut in its row. */
export const LongContent: Story = {
	args: {
		values: {
			...GALAL,
			firstName: "Abdelrahman Mostafa",
			lastName: "Abdelaziz El-Sayed",
			portfolio: "https://abdelrahman-mostafa-abdelaziz.engineering/portfolio/backend/2026",
			skills: [
				"TypeScript",
				"PostgreSQL",
				"Docker",
				"Kubernetes",
				"Go",
				"Redis",
				"Kafka",
				"GraphQL",
				"Terraform",
				"Next.js",
			].map((name, index) => skillOf(index + 1, name)),
		},
	},
};

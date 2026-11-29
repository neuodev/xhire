import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { Avatar } from "@/components/applicants/avatar";
import type { Person } from "@/components/applicants/person";

/** The sizes the size control slides through, in px: 12 to 96, 2 at a time. */
const SIZE_RANGE = { min: 12, max: 96, step: 2 };

/**
 * A candidate's photo, round, with its 0.5px ring: the photo they uploaded, or a person icon for
 * one with none or a deleted account, at a list line's 18px and a profile's 32px, or any size from
 * the control. The photo is drawn here, as Storybook reaches no bucket. Themes come from the
 * toolbar.
 */
const meta = {
	title: "Applicants/Avatar",
	component: Avatar,
	parameters: { nextjs: { appDirectory: true } },
	argTypes: { size: { control: { type: "range", ...SIZE_RANGE } } },
	decorators: [
		(Story) => (
			<div className="flex p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Avatar>;

export default meta;

/** A story of the avatar. */
type Story = StoryObj<typeof meta>;

/** A photo standing for a candidate's: their initials on a blue disc, as an SVG. */
const PHOTO = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#5e6ad2"/><text x="32" y="41" font-family="sans-serif" font-size="26" font-weight="600" fill="#fff" text-anchor="middle">GA</text></svg>',
)}`;

/** A candidate with a photo. */
const GALAL: Person = { name: "Galal Ahmed", email: "galal@example.com", imageUrl: PHOTO };

/** The size of a list line's or a card's avatar, in px. */
const LINE_SIZE = 18;

/** The size of a profile's avatar, in px. */
const PROFILE_SIZE = 32;

/** Their photo, on a list's line. */
export const Photo: Story = { args: { person: GALAL, size: LINE_SIZE } };

/** Their photo, on their profile. */
export const LargePhoto: Story = { args: { person: GALAL, size: PROFILE_SIZE } };

/** A candidate who uploaded no photo: a person icon in its place, on a list's line. */
export const Unset: Story = {
	args: { person: { ...GALAL, imageUrl: null }, size: LINE_SIZE },
};

/** A deleted account: a person icon in the photo's place, on a list's line. */
export const NoPhoto: Story = { args: { person: null, size: LINE_SIZE } };

/** A deleted account on a profile. */
export const LargeNoPhoto: Story = { args: { person: null, size: PROFILE_SIZE } };

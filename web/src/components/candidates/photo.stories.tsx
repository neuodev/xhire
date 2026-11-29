import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fireEvent } from "storybook/test";

import { Photo } from "@/components/candidates/photo";

/**
 * A photo's key in our private bucket, as the profile row is given it. The app serves it at its
 * key (app/photos), which Storybook has no server for, so the photo itself does not load: these
 * stills show what goes around it, the bin beside it and the pencil over it.
 */
const KEY = "photos/3f9a8b7c-6d5e-4f4a-9b3c-2d1e0f9a8b7c/8c2e4d6f-1a3b-4c5d-9e7f-0a1b2c3d4e5f.jpg";

/** A byte of a file, enough for the picker to hand on: what is checked is its type and size. */
const BYTES = ["x"];

/**
 * Hands the hidden file input a file, as picking one in the system's dialog would: its change
 * fires with the file, which the row checks, then saves or turns down.
 */
function pickFile(canvasElement: HTMLElement, file: File) {
	const input = canvasElement.querySelector<HTMLInputElement>('input[type="file"]');
	if (input === null) throw new Error("The photo's file input is not drawn");
	const picked = new DataTransfer();
	picked.items.add(file);
	fireEvent.change(input, { target: { files: picked.files } });
}

/**
 * The candidate's photo at a settings row's end, as their profile and onboarding show it: the
 * empty profile with no photo, a photo with its bin, a file it can't take with the error under it,
 * and a change that fails outright in a toast whose Try again makes it again. Saving runs on the
 * server, which Storybook has none of, so every change made here fails as it would offline.
 * Languages and themes come from the toolbar.
 */
const meta = {
	title: "Candidates/Photo",
	component: Photo,
	args: { photo: null },
	/** The App Router, which a saved change reads the page again with. */
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="flex justify-end p-12">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Photo>;

export default meta;

/** A story of the photo. */
type Story = StoryObj<typeof meta>;

/** No photo yet: the empty profile, which picks one, and no bin. */
export const Empty: Story = {};

/** A photo: the bin beside it removes it, and hovering it shows the pencil. */
export const WithPhoto: Story = { args: { photo: KEY } };

/** A WebP picked: the row takes only a JPG or a PNG, and says so under it. */
export const WrongType: Story = {
	play: ({ canvasElement }) =>
		pickFile(canvasElement, new File(BYTES, "galal.webp", { type: "image/webp" })),
};

/** A photo past the 10 MB a photo may be: 11 MB, 11 × 1024 × 1024 = 11,534,336 bytes. */
const TOO_LARGE_BYTES = 11 * 1024 * 1024;

/** A JPG of 11 MB picked: past the 10 MB a photo may be, which the error under it says. */
export const TooLarge: Story = {
	play: ({ canvasElement }) =>
		pickFile(
			canvasElement,
			new File([new Uint8Array(TOO_LARGE_BYTES)], "galal.jpg", { type: "image/jpeg" }),
		),
};

/** A PNG picked, which fails to save: a toast says so, its Try again sending it again. */
export const SaveFailed: Story = {
	play: ({ canvasElement }) =>
		pickFile(canvasElement, new File(BYTES, "galal.png", { type: "image/png" })),
};

/** Removing the photo fails: a toast says so, its Try again removing it again. */
export const RemoveFailed: Story = {
	args: { photo: KEY },
	play: ({ canvasElement }) => {
		const bin = canvasElement.querySelector<HTMLElement>('[data-track="remove-photo"]');
		if (bin === null) throw new Error("The photo's bin is not drawn");
		bin.click();
	},
};

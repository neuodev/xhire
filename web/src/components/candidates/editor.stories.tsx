import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { CvIdSchema, LocationIdSchema, SkillIdSchema, UserIdSchema } from "@xhire/common";
import type { Cv } from "@xhire/db/schemas";
import { useTranslations } from "next-intl";
import { fireEvent, userEvent } from "storybook/test";

import { CvList, ProfileEditor } from "@/components/candidates/editor";
import type { ProfileForm } from "@/components/candidates/schema";
import { Settings } from "@/components/settings";

/** Whose profile the stories show. */
const GALAL = UserIdSchema.parse("3f9a8b7c-6d5e-4f4a-9b3c-2d1e0f9a8b7c");

/** Galal's profile, as the page reads it from D1. */
const PROFILE: ProfileForm = {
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
	],
	github: "galal-mohamed",
	linkedin: "galal-mohamed",
	portfolio: "",
};

/** A day, in milliseconds: 24 × 60 × 60 × 1000 = 86,400,000. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** A CV of Galal's, by its id, name, size in bytes and how many days ago he added it. */
function cvOf({ id, name, size, days }: { id: string; name: string; size: number; days: number }) {
	const cv: Cv = {
		id: CvIdSchema.parse(id),
		userId: GALAL,
		key: `cvs/${GALAL}/${id}.pdf`,
		name,
		size,
		sha256: null,
		createdAt: Date.now() - days * DAY_MS,
		removedAt: null,
	};
	return cv;
}

/** His CV of this year: 120 kB, added two days ago. */
const CV = cvOf({
	id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
	name: "Galal Mohamed CV.pdf",
	size: 120_000,
	days: 2,
});

/** His older CV: 2.4 MB, added months ago. */
const OLD_CV = cvOf({
	id: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e",
	name: "Galal Mohamed CV 2025.pdf",
	size: 2_500_000,
	days: 140,
});

/** A CV whose name runs past its row, cut at its end. */
const LONG_CV = cvOf({
	id: "3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f",
	name: "Galal Mohamed - Senior Backend Engineer - Distributed Systems and Payments - 2026 final version.pdf",
	size: 300,
	days: 0,
});

/**
 * The candidate's profile page: the profile, each field saving itself a moment after it changes,
 * then the CVs. Saving runs on the server, which Storybook has none of, so every change made here
 * fails as it would offline.
 */
function ProfilePage({ cvs, photo }: { cvs: Cv[]; photo: string | null }) {
	const t = useTranslations("profile");
	return (
		<Settings title={t("title")}>
			<ProfileEditor defaults={PROFILE} photo={photo} />
			<CvList cvs={cvs} />
		</Settings>
	);
}

/** Hands the CV zone's file input a file, as picking one in the system's dialog would. */
function pickCv(canvasElement: HTMLElement, file: File) {
	const input = canvasElement.querySelector<HTMLInputElement>("input#cv");
	if (input === null) throw new Error("The CV's file input is not drawn");
	const picked = new DataTransfer();
	picked.items.add(file);
	fireEvent.change(input, { target: { files: picked.files } });
}

/**
 * The candidate's profile page, as Linear's account profile: their fields, a settings row each,
 * saving themselves with no Save button; then their CVs, a row each, removable while another
 * remains, and the zone adding one. With one CV, several, a long name, a file the zone turns
 * down, and an autosave that fails. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Candidates/Profile",
	component: ProfilePage,
	args: { cvs: [CV, OLD_CV], photo: null },
	/** The App Router, which the navbar's crumbs and a saved photo read the page with. */
	parameters: { nextjs: { appDirectory: true } },
} satisfies Meta<typeof ProfilePage>;

export default meta;

/** A story of the page. */
type Story = StoryObj<typeof meta>;

/** Filled in, with two CVs, each removable. */
export const TwoCvs: Story = {};

/** One CV: its bin disabled, as there must be one to apply with. */
export const OneCv: Story = { args: { cvs: [CV] } };

/** A CV whose name runs past its row; a 300-byte PDF reads 1 kB. */
export const LongCvName: Story = { args: { cvs: [LONG_CV, CV] } };

/** A Word file picked as a CV: the zone takes only a PDF, and says so. */
export const WrongCvType: Story = {
	play: ({ canvasElement }) =>
		pickCv(
			canvasElement,
			new File(["x"], "Galal Mohamed CV.docx", {
				type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
			}),
		),
};

/** A PDF past the 5 MB a CV may be: 6 MB, 6 × 1024 × 1024 = 6,291,456 bytes. */
const TOO_LARGE_BYTES = 6 * 1024 * 1024;

/** A 6 MB PDF picked: past the 5 MB a CV may be, which the zone says. */
export const TooLargeCv: Story = {
	play: ({ canvasElement }) =>
		pickCv(
			canvasElement,
			new File([new Uint8Array(TOO_LARGE_BYTES)], "Galal Mohamed CV.pdf", {
				type: "application/pdf",
			}),
		),
};

/** A field changed, whose save fails: a toast says so, its Try again saving it again. */
export const SaveFailed: Story = {
	play: async ({ canvasElement }) => {
		const input = canvasElement.querySelector<HTMLInputElement>("input#firstName");
		if (input === null) throw new Error("The first name's field is not drawn");
		await userEvent.type(input, "o");
	},
};

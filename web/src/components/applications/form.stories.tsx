import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { CvIdSchema, UserIdSchema } from "@xhire/common";
import { CV_MAX_BYTES, CV_TYPE, type Cv } from "@xhire/db/schemas";
import { userEvent, waitFor } from "storybook/test";

import { ApplyDialog } from "@/components/applications/form";
import { Navbar } from "@/components/navbar";

/** Galal, whose CVs these are. */
const GALAL = UserIdSchema.parse("3f9a8b7c-6d5e-4f4a-9b3c-2d1e0f9a8b7c");

/** When the newest CV was added: 14 October 2026, in ms. */
const ADDED_AT = Date.UTC(2026, 9, 14);

/** A CV's content's hash, as stored. */
const SHA256 = "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08";

/** Galal's newest CV, 80 kB, which the dialog picks to start with. */
const NEWEST: Cv = {
	id: CvIdSchema.parse("1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d"),
	userId: GALAL,
	key: "cvs/galal/cv-galal-2026.pdf",
	name: "cv-galal-2026.pdf",
	size: 80_000,
	sha256: SHA256,
	createdAt: ADDED_AT,
	removedAt: null,
};

/** An older CV of his, 1.2 MB, uploaded before CVs were hashed. */
const OLDER: Cv = {
	...NEWEST,
	id: CvIdSchema.parse("2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e"),
	key: "cvs/galal/cv-galal-2025.pdf",
	name: "cv-galal-2025.pdf",
	size: 1_200_000,
	sha256: null,
	createdAt: Date.UTC(2025, 2, 3),
};

/** A CV whose name runs past its row. */
const LONG_NAMED: Cv = {
	...NEWEST,
	id: CvIdSchema.parse("3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f"),
	name: "galal-ahmed-senior-backend-engineer-distributed-systems-cv-final-version-2026.pdf",
};

/** The job's public code, which the application is for. */
const CODE = "senior-backend";

/** The job's title, the dialog's first crumb. */
const TITLE = "Senior Backend Engineer";

/** A salary range as typed: 30,000 to 20,000 EGP, the wrong way round. */
const BACKWARDS = { min: "30000", max: "20000" };

/** The job's navbar, its Apply at the end, as the job's page has it. */
function JobNavbar({ cvs, title }: { cvs: Cv[]; title: string }) {
	return (
		<Navbar crumbs={[{ label: title }]}>
			<ApplyDialog code={CODE} title={title} cvs={cvs} />
		</Navbar>
	);
}

/**
 * Applying to a job: Apply in its navbar, and the dialog it opens, the CV to send (the newest
 * picked) or one to upload, and the monthly salary asked for. The salary and the file picked are
 * checked here as on the page; Storybook has no server, so nothing is uploaded or sent. Languages
 * and themes come from the toolbar.
 */
const meta = {
	title: "Applications/Apply",
	component: JobNavbar,
	args: { cvs: [NEWEST, OLDER], title: TITLE },
	/** The App Router, which a CV's link opens it over the page with. */
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="min-h-dvh bg-panel">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof JobNavbar>;

export default meta;

/** A story of the application. */
type Story = StoryObj<typeof meta>;

/** The element `selector` finds on the page, the dialog's portal included, once it is drawn. */
async function findElement(selector: string): Promise<HTMLElement> {
	return waitFor(() => {
		const element = document.querySelector<HTMLElement>(selector);
		if (element === null) throw new Error(`${selector} is not drawn`);
		return element;
	});
}

/** Opens the dialog from the navbar's Apply. */
async function openDialog() {
	await userEvent.click(await findElement('[data-track="open-apply"]'));
}

/** Types the salary given, each end when it has one, then applies. */
async function applyWith({ min, max }: { min: string; max: string }) {
	await openDialog();
	if (min !== "") await userEvent.type(await findElement("#salary-min"), min);
	if (max !== "") await userEvent.type(await findElement("#salary-max"), max);
	await userEvent.click(await findElement('[data-track="apply"]'));
}

/** The navbar's Apply, closed. */
export const Closed: Story = {};

/** The dialog open: two CVs, the newest picked, and the salary empty. */
export const Open: Story = { play: openDialog };

/** No CVs on the candidate's list yet: only the drop zone, and Apply disabled. */
export const NoCvs: Story = { args: { cvs: [] }, play: openDialog };

/** Applied with no salary: it asks for both amounts. */
export const SalaryRequired: Story = { play: () => applyWith({ min: "", max: "" }) };

/** A salary the wrong way round: "To" lower than "From". */
export const SalaryBackwards: Story = { play: () => applyWith(BACKWARDS) };

/** A CV picked over the 5 MB a CV may be: the zone says so, and nothing is uploaded. */
export const CvTooLarge: Story = {
	play: async () => {
		await openDialog();
		const file = new File([new Uint8Array(CV_MAX_BYTES + 1)], "cv-galal-scan.pdf", {
			type: CV_TYPE,
		});
		await userEvent.upload(await findElement("#cv"), file);
	},
};

/** A CV whose name runs past its row, and a job's title past the crumbs. */
export const LongContent: Story = {
	args: {
		cvs: [LONG_NAMED, OLDER],
		title: "Senior Backend Engineer, Payments and Distributed Ledger Infrastructure",
	},
	play: openDialog,
};

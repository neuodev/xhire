import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { route } from "@xhire/common";
import { useTranslations } from "next-intl";
import { userEvent, waitFor } from "storybook/test";

import {
	OrganizationCard,
	OrganizationForm,
	type OrganizationFormState,
} from "@/components/organizations/form";

/** A company's form, filled in. */
const FILLED: OrganizationFormState["state"] = {
	name: "Xhire",
	website: "xhire.net",
	size: "11-50",
};

/**
 * A form drawn as it is in one state: its values and each field's error. Typing and submitting do
 * nothing, as the story is a still.
 */
function buildForm({
	state,
	errors = {},
}: Pick<OrganizationFormState, "state"> &
	Partial<Pick<OrganizationFormState, "errors">>): OrganizationFormState {
	return { state, errors, set: () => {}, handleSubmit: (event) => event.preventDefault() };
}

/** The page the card is on, which gives its copy: onboarding's step, or New company. */
type Page = "onboarding" | "new-company";

/** The card as its page draws it, its copy in the toolbar's language. */
function Card({ page, ...state }: { page: Page; form: OrganizationFormState; busy: boolean }) {
	const onboardingCopy = useTranslations("onboarding.company");
	const newCompanyCopy = useTranslations("newCompany");
	if (page === "new-company")
		return (
			<OrganizationCard
				title={newCompanyCopy("title")}
				submit={newCompanyCopy("submit")}
				{...state}
			/>
		);
	return (
		<OrganizationCard
			title={onboardingCopy("title")}
			description={onboardingCopy("description")}
			submit={onboardingCopy("submit")}
			{...state}
		/>
	);
}

/** A company's form in each of its states, as stills. */
const meta = {
	title: "Organizations/Form",
	component: Card,
	args: {
		page: "onboarding",
		form: buildForm({ state: { name: "", website: "", size: null } }),
		busy: false,
	},
	decorators: [
		(Story) => (
			<div className="flex min-h-dvh items-center justify-center bg-panel px-6 py-12">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Card>;

export default meta;

/** A story of the form. */
type Story = StoryObj<typeof meta>;

/** At onboarding, nothing typed yet. */
export const Onboarding: Story = {};

/** Filled in, ready to save. */
export const Filled: Story = { args: { form: buildForm({ state: FILLED }) } };

/** Saved with nothing typed: the name and size each say they are required. */
export const Missing: Story = {
	args: {
		form: buildForm({
			state: { name: "", website: "", size: null },
			errors: { name: "nameRequired", size: "sizeRequired" },
		}),
	},
};

/** A website that is not one: its error under it. */
export const BadWebsite: Story = {
	args: {
		form: buildForm({ state: { ...FILLED, website: "xhire" }, errors: { website: "url" } }),
	},
};

/** Saving: the button spins, and the form cannot be sent twice. */
export const Saving: Story = { args: { form: buildForm({ state: FILLED }), busy: true } };
/** A long name, as typed. */
export const LongName: Story = {
	args: {
		form: buildForm({ state: { ...FILLED, name: "Xhire Engineering Talent Partners" } }),
	},
};

/** New company, from the switcher: its own title and button. */
export const NewCompany: Story = { args: { page: "new-company" } };

/** Setting the company up, failing as one does when the network is down. */
async function failToCreate(): Promise<void> {
	throw new Error("The network is down");
}

/** The form that sends itself, at onboarding, its setting up failing. */
function FailingForm() {
	const t = useTranslations("onboarding.company");
	return (
		<OrganizationForm
			title={t("title")}
			description={t("description")}
			submit={t("submit")}
			next={route("rJobs")}
			createOrganization={failToCreate}
		/>
	);
}

/** Finds an element once it is drawn, in the story or in a menu's portal. */
async function find(selector: string): Promise<HTMLElement> {
	return waitFor(() => {
		const found = document.querySelector<HTMLElement>(selector);
		if (found === null) throw new Error(`Nothing matches ${selector}`);
		return found;
	});
}

/**
 * Filled in and sent, the server failing: the button spins, then a toast says so with Try again,
 * which sends the form again, its values kept.
 */
export const SaveFailed: StoryObj<typeof FailingForm> = {
	render: () => <FailingForm />,
	parameters: { nextjs: { appDirectory: true } },
	play: async () => {
		await userEvent.type(await find("#name"), FILLED.name);
		await userEvent.type(await find("#website"), "https://xhire.net");
		await userEvent.click(await find("#size"));
		await userEvent.click(await find('[role="option"]'));
		await userEvent.click(await find('[data-track="create-company"]'));
	},
};

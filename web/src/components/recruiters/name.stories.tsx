import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { userEvent } from "storybook/test";

import { NameCard, NameForm, type NameFormState } from "@/components/recruiters/name";

/** The name, filled in. */
const FILLED: NameFormState["state"] = { firstName: "Galal", lastName: "Mohamed" };

/**
 * A form drawn as it is in one state: its values and each field's error. Typing and submitting do
 * nothing, as the story is a still.
 */
function buildForm({
	state,
	errors = {},
}: Pick<NameFormState, "state"> & Partial<Pick<NameFormState, "errors">>): NameFormState {
	return { state, errors, set: () => {}, handleSubmit: (event) => event.preventDefault() };
}

/** A recruiter's name at onboarding, in each of its states, as stills. */
const meta = {
	title: "Recruiters/Name",
	component: NameCard,
	args: {
		form: buildForm({ state: { firstName: "", lastName: "" } }),
		busy: false,
	},
	decorators: [
		(Story) => (
			<div className="flex min-h-dvh items-center justify-center bg-panel px-6 py-12">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof NameCard>;

export default meta;

/** A story of the name. */
type Story = StoryObj<typeof meta>;

/** Nothing typed yet. */
export const Empty: Story = {};

/** Typed in, ready to continue. */
export const Filled: Story = { args: { form: buildForm({ state: FILLED }) } };

/** Continue pressed with the last name empty: its error under it. */
export const Missing: Story = {
	args: {
		form: buildForm({
			state: { firstName: "Galal", lastName: "" },
			errors: { lastName: "lastRequired" },
		}),
	},
};

/** Saving: the button spins. */
export const Saving: Story = { args: { form: buildForm({ state: FILLED }), busy: true } };

/** Long names, each cut at its field's end, the two fields keeping their halves. */
export const LongNames: Story = {
	args: {
		form: buildForm({
			state: { firstName: "Abdelrahman Mostafa", lastName: "Abdelaziz Elsayed Elgendy" },
		}),
	},
};

/** Saving the name, failing as one does when the network is down. */
async function failToSave(): Promise<void> {
	throw new Error("The network is down");
}

/** Types `text` into the field with `id`. */
async function typeInto(canvas: HTMLElement, id: string, text: string): Promise<void> {
	const field = canvas.querySelector<HTMLElement>(`#${id}`);
	if (field === null) throw new Error(`The ${id} field is not drawn`);
	await userEvent.type(field, text);
}

/**
 * Typed in and sent, the server failing: the button spins, then a toast says so with Try again,
 * which sends the form again, its values kept.
 */
export const SaveFailed: StoryObj<typeof NameForm> = {
	render: () => <NameForm saveName={failToSave} />,
	parameters: { nextjs: { appDirectory: true } },
	play: async ({ canvasElement }) => {
		await typeInto(canvasElement, "firstName", FILLED.firstName);
		await typeInto(canvasElement, "lastName", FILLED.lastName);
		const button = canvasElement.querySelector<HTMLElement>('[data-track="save-name"]');
		if (button === null) throw new Error("Continue is not drawn");
		await userEvent.click(button);
	},
};

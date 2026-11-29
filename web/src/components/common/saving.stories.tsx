import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Input } from "@/components/common/input";
import { SaveNote } from "@/components/common/saving";
import { Navbar } from "@/components/navbar";
import type { SaveStatus } from "@/hooks/autosave";

/** A note in the navbar of an assessment being edited, as the curated editor shows it. */
function NavbarNote({ status }: { status: SaveStatus }) {
	const t = useTranslations("admin.assessments");
	return (
		<Navbar crumbs={[{ label: t("title") }, { label: "Rate limiter" }]}>
			<SaveNote status={status} />
		</Navbar>
	);
}

/**
 * How what saves itself says where it stands: a form's note in its navbar (SaveNote), quiet while
 * idle, a spinner while it saves, a check once it has, red words once it failed; and a field's
 * mark inside its input (SaveMark), a spinner then a check. Languages and themes come from the
 * toolbar.
 */
const meta = {
	title: "Common/Saving",
	component: NavbarNote,
	args: { status: "saving" },
	argTypes: {
		status: { control: "inline-radio", options: ["idle", "saving", "saved", "failed"] },
	},
} satisfies Meta<typeof NavbarNote>;

export default meta;

/** A story of the saving marks. */
type Story = StoryObj<typeof meta>;

/** Nothing to say yet: the navbar alone. */
export const Idle: Story = { args: { status: "idle" } };

/** Saving: a grey spinner at the navbar's end. */
export const Saving: Story = {};

/** Saved: a grey check in the spinner's place. */
export const Saved: Story = { args: { status: "saved" } };

/** The save failed: the words in red, as the writer must act. */
export const Failed: Story = { args: { status: "failed" } };

/** A field's value saving: the spinner inside the input, at its text's end. */
export const FieldSaving: StoryObj<typeof Field> = {
	render: () => <Field saving saved={false} />,
};

/** A field's value just saved: the check in the spinner's place. */
export const FieldSaved: StoryObj<typeof Field> = {
	render: () => <Field saving={false} saved />,
};

/** A candidate's first name in a profile's field, saving or saved as given. */
function Field({ saving, saved }: { saving: boolean; saved: boolean }) {
	const t = useTranslations("profile.fields");
	const [name, setName] = useState("Galal");
	return (
		<div className="flex w-72 flex-col gap-1 p-6">
			<label htmlFor="first-name" className="text-label-sm text-ink">
				{t("firstName")}
			</label>
			<Input
				id="first-name"
				value={name}
				onChange={(event) => setName(event.target.value)}
				saving={saving}
				saved={saved}
			/>
		</div>
	);
}

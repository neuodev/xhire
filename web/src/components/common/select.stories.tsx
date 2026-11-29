import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { DIFFICULTIES, SENIORITIES, WORKPLACES } from "@xhire/db/schemas";
import { Building2, Globe, House, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { userEvent } from "storybook/test";

import { type Option, Select } from "@/components/common/select";

/**
 * DESIGN.md's select, a field opening a floating list: a choice made, nothing chosen with a sample
 * shown faintly, at 28px and 36px, options with icons, clearable by its ×, "any" as the menu's
 * first option, searchable, its options still arriving, invalid, saving, a property's bare value,
 * a menu widened to fit long options, and the menu open. Each choice applies as it is picked.
 * Languages and themes come from the toolbar.
 */
const meta = {
	title: "Common/Select",
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="flex h-96 flex-col items-start bg-panel p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta;

export default meta;

/** A story of the select. */
type Story = StoryObj<typeof meta>;

/** Each workplace's icon: an office, a home, the world. */
const ICON_BY_WORKPLACE: Record<(typeof WORKPLACES)[number], LucideIcon> = {
	"on-site": Building2,
	hybrid: House,
	remote: Globe,
};

/** The seniorities as options. */
function useSeniorities(): Option[] {
	const t = useTranslations("job.form.seniorities");
	return SENIORITIES.map((value) => ({ value, label: t(value) }));
}

/** The workplaces as options, each with its icon. */
function useWorkplaces(): Option[] {
	const t = useTranslations("job.form.workplaces");
	return WORKPLACES.map((value) => ({ value, label: t(value), icon: ICON_BY_WORKPLACE[value] }));
}

/** The select's settings a story varies; the rest are Select's own. */
type Shown = Omit<Parameters<typeof Select>[0], "value" | "onChange" | "options">;

/** A seniority select from `initial`, changing as it is picked, with `shown` set. */
function Seniority({ initial, ...shown }: Shown & { initial: string | null }) {
	const t = useTranslations("job.form");
	const options = useSeniorities();
	const [value, setValue] = useState(initial);
	return (
		<Select
			aria-label={t("seniority")}
			className="w-56"
			track="story-select"
			{...shown}
			value={value}
			options={options}
			onChange={setValue}
		/>
	);
}

/** A choice made. */
export const Chosen: Story = { render: () => <Seniority initial="senior" /> };

/** Nothing chosen: a sample choice shown faintly. */
export const Placeholder: Story = { render: () => <SampledSeniority /> };

/** A seniority select with nothing chosen, a seniority as its sample. */
function SampledSeniority() {
	const t = useTranslations("job.form.seniorities");
	return <Seniority initial={null} placeholder={{ label: t("senior") }} />;
}

/** 36px, as a field among text inputs. */
export const Medium: Story = { render: () => <Seniority initial="mid" size="md" /> };

/** A long list made searchable. */
export const Searchable: Story = { render: () => <Seniority initial="lead" searchable /> };

/** Options still arriving, from a search on the server. */
export const Loading: Story = {
	render: () => <Seniority initial={null} loading onSearch={() => undefined} />,
};

/** Edged in the error colour. */
export const Invalid: Story = { render: () => <Seniority initial={null} invalid /> };

/** Saving the choice: a spinner in the chevron's place, the field waiting. */
export const Busy: Story = { render: () => <Seniority initial="senior" busy /> };

/** Clearable: a × on the field once something is chosen. */
export const Clearable: Story = { render: () => <Seniority initial="junior" clearable /> };

/** Opened from the keyboard, as each story with its menu open is. */
async function openSelect({ canvasElement }: { canvasElement: HTMLElement }) {
	const trigger = canvasElement.querySelector<HTMLElement>('[data-track="story-select"]');
	if (trigger === null) throw new Error("The select is not drawn");
	trigger.focus();
	await userEvent.keyboard("{ArrowDown}");
}

/** The menu open, the choice checked. */
export const Open: Story = { render: () => <Seniority initial="senior" />, play: openSelect };

/** Workplaces, each with its icon, in the list and on the field. */
function Workplace({ look }: { look: "field" | "property" }) {
	const t = useTranslations("job.form");
	const options = useWorkplaces();
	const [value, setValue] = useState<string | null>("hybrid");
	return (
		<Select
			aria-label={t("workplace")}
			className="w-56"
			track="story-select"
			look={look}
			value={value}
			options={options}
			onChange={setValue}
		/>
	);
}

/** Options with icons. */
export const WithIcons: Story = { render: () => <Workplace look="field" /> };

/** A property's bare value, as Linear shows an issue's status: filled only on hover or open. */
export const Property: Story = { render: () => <Workplace look="property" /> };

/** A question's difficulty, "any" the menu's first option. */
function Difficulty() {
	const t = useTranslations("question");
	const [value, setValue] = useState<string | null>(null);
	return (
		<Select
			aria-label={t("difficulty")}
			className="w-44"
			track="story-select"
			any={t("library.anyDifficulty")}
			value={value}
			options={DIFFICULTIES.map((each) => ({ value: each, label: t(`difficulties.${each}`) }))}
			onChange={setValue}
		/>
	);
}

/** "Any" picked, standing for none chosen. */
export const Any: Story = { render: () => <Difficulty /> };

/** The menu open, "any" first. */
export const AnyOpen: Story = { render: () => <Difficulty />, play: openSelect };

/** Device names, longer than the field. */
const DEVICES: Option[] = [
	{ value: "default", label: "Default - MacBook Pro Microphone (Built-in)" },
	{ value: "usb", label: "Shure MV7+ Podcast Microphone with USB-C and XLR Outputs" },
	{ value: "airpods", label: "Galal's AirPods Pro (Bluetooth)" },
];

/** The microphones, a menu wider than its field. */
function Microphone() {
	const t = useTranslations("call.lobby");
	return (
		<Select
			aria-label={t("microphone")}
			className="w-44"
			track="story-select"
			fit
			value="default"
			options={DEVICES}
			onChange={() => undefined}
		/>
	);
}

/** A menu widened to fit long options, up to 20rem, opened. */
export const Fitted: Story = { render: () => <Microphone />, play: openSelect };

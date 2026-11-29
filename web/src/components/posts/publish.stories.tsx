import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asRevisionId, msOf } from "@xhire/common";
import { useState } from "react";
import { userEvent, waitFor } from "storybook/test";

import type { PostProblems } from "@/blog/publish";
import { PublishButton, PublishProblems, ViewPost } from "@/components/posts/publish";
import { EMPTY_TEXT, type LivePost, type PostForm } from "@/components/posts/schema";

/** The post's id once saved. */
const POST_ID = "8d2f4a6c-1b3e-4d5f-9a7c-2e4f6a8b0c1d";

/** The post as the public reads it, published a week ago. */
const PUBLISHED: LivePost = {
	slug: "hiring-in-egypt",
	publishAt: Date.now() - msOf("7d"),
	revisionId: asRevisionId("4b6d8f0a-2c4e-4f6a-8b0c-2d4f6a8c0e1f"),
};

/** The post scheduled for tomorrow. */
const SCHEDULED: LivePost = { ...PUBLISHED, publishAt: Date.now() + msOf("1d") };

/** A new post with nothing written yet, in English. */
const EMPTY_TEXTS: PostForm["texts"] = { en: EMPTY_TEXT };

/** A post written in English, ready to publish. */
const TEXTS: PostForm["texts"] = {
	en: {
		title: "Hiring in Egypt",
		description: "What we learned hiring engineers in Cairo.",
		tags: [],
		image: null,
		body: "## Why Cairo\n\nIt has the engineers.",
	},
};

/** Arabic lacking its title, preview image and body, English with its MDX wrong in every way it can be. */
const EVERY_PROBLEM: PostProblems = {
	ar: { missing: ["title", "image", "body"], mdx: [] },
	en: {
		missing: ["image"],
		mdx: [
			{ kind: "syntax", line: 3, column: 9, detail: "Unexpected end of file in expression." },
			{ kind: "expression", line: 5, column: 1, detail: "props.name" },
			{ kind: "import", line: 1, column: 1, detail: "" },
			{ kind: "element", line: 8, column: 1, detail: "Chart" },
			{ kind: "attribute", line: 10, column: 1, detail: "Callout" },
			{ kind: "placement", line: 12, column: 4, detail: "Callout" },
			{ kind: "heading", line: 2, column: 1, detail: "" },
		],
	},
};

/** An MDX problem whose detail runs over several lines. */
const LONG_PROBLEM: PostProblems = {
	en: {
		missing: [],
		mdx: [
			{
				kind: "syntax",
				line: 42,
				column: 7,
				detail:
					"Could not parse expression with acorn: Unexpected content after expression, expected a closing brace before the end of the paragraph that opened it on line 40.",
			},
		],
	},
};

/** A save that goes through at once. */
async function save(): Promise<boolean> {
	return true;
}

/** A save that never answers, so Publish stays busy. */
function saveForever(): Promise<boolean> {
	return new Promise(() => undefined);
}

/** The post's id once saved. */
async function savedId(): Promise<string | null> {
	return POST_ID;
}

/** A new post's id while it is still empty: none. */
async function noId(): Promise<string | null> {
	return null;
}

/**
 * Publish as the editor holds it: its button in the navbar, and what stopped it above the title,
 * shown once onProblems tells of it.
 */
function Editor({
	live,
	texts,
	busy,
	empty,
}: {
	live: LivePost | null;
	texts: PostForm["texts"];
	/** Whether saving never answers, so the button stays busy. */
	busy: boolean;
	/** Whether the post is new and still empty, with no id to publish. */
	empty: boolean;
}) {
	const [problems, setProblems] = useState<PostProblems | null>(null);
	return (
		<div className="flex flex-col gap-6">
			<div className="flex items-center justify-end gap-2">
				<ViewPost live={live} />
				<PublishButton
					live={live}
					texts={texts}
					save={busy ? saveForever : save}
					savedId={empty ? noId : savedId}
					onProblems={setProblems}
					onPublished={() => undefined}
				/>
			</div>
			<PublishProblems problems={problems} />
		</div>
	);
}

/**
 * Presses what is tracked as `track` once it is drawn, in the story, its menu or its dialog:
 *   "publish-post" → Publish
 */
async function press(track: string) {
	const button = await waitFor(() => {
		const found = document.querySelector<HTMLElement>(`[data-track="${track}"]`);
		if (found === null) throw new Error(`Nothing is tracked as ${track}`);
		return found;
	});
	await userEvent.click(button);
}

/**
 * Publishing a post, in its editor's navbar: Publish for a draft, its chevron to schedule it;
 * Publish now for a scheduled post, its chevron to reschedule it; Publish changes for a public
 * one, beside the way to view it, with no chevron. Publishing spins while it saves; then fails,
 * as Storybook has no server, and says so beside the button; a new post still empty is stopped,
 * and what is missing shows above its title. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Admin/Blog/Publish",
	component: Editor,
	args: { live: null, texts: TEXTS, busy: false, empty: false },
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<div className="h-[36rem] bg-panel p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Editor>;

export default meta;

/** A story of publishing. */
type Story = StoryObj<typeof meta>;

/** A draft: Publish, and its chevron. */
export const Draft: Story = {};

/** Scheduled for tomorrow: Publish now, and its chevron. */
export const Scheduled: Story = { args: { live: SCHEDULED } };

/** Public: View post, then Publish changes, with no chevron. */
export const Published: Story = { args: { live: PUBLISHED } };

/** A draft's chevron open: Schedule…. */
export const ScheduleMenu: Story = { play: () => press("publish-options") };

/** A scheduled post's chevron open: Reschedule…. */
export const RescheduleMenu: Story = {
	args: { live: SCHEDULED },
	play: () => press("publish-options"),
};

/** Scheduling a draft: the dialog to pick when. */
export const Scheduling: Story = {
	play: async () => {
		await press("publish-options");
		await press("schedule");
	},
};

/** Rescheduling: the dialog, at the time it is scheduled for. */
export const Rescheduling: Story = {
	args: { live: SCHEDULED },
	play: async () => {
		await press("publish-options");
		await press("reschedule");
	},
};

/** Publishing, while it saves: Publish spins, the chevron held. */
export const Busy: Story = { args: { busy: true }, play: () => press("publish-post") };

/** Publishing fails on the server: it says so beside the button. */
export const Failed: Story = { play: () => press("publish-post") };

/** A new post with nothing in it, published: what it lacks, above its title. */
export const Stopped: Story = {
	args: { texts: EMPTY_TEXTS, empty: true },
	play: () => press("publish-post"),
};

/** What stopped a Publish in each language: fields missing, and every kind of MDX problem. */
export const EveryProblem: StoryObj<typeof PublishProblems> = {
	render: () => <PublishProblems problems={EVERY_PROBLEM} />,
};

/** An MDX problem whose detail runs long, wrapping. */
export const LongProblem: StoryObj<typeof PublishProblems> = {
	render: () => <PublishProblems problems={LONG_PROBLEM} />,
};

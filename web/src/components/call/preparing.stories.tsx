import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useEffect, useState } from "react";

import * as editors from "@/components/call/editors";
import type { EditorsLoad } from "@/components/call/preparation";
import { Preparing, TechnicalPreparation } from "@/components/call/preparing";
import type { RepositoryDownload } from "@/components/call/repository/download";

/**
 * A call getting ready, one story per screen: each step's line, the assistant's once it has taken
 * a while, the technical interview's two failures, each with the way to try again, and its steps
 * played through in order (TechnicalPreparation). Each of its steps is the same screen as the
 * step's own story, so it has none of its own. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Call/Preparing",
	component: Preparing,
	args: { step: "assistant", slow: false },
	argTypes: {
		step: {
			control: "inline-radio",
			options: ["assessment", "repository", "question", "editor", "assistant"],
		},
	},
} satisfies Meta<typeof Preparing>;

export default meta;

/** A story of the screen. */
type Story = StoryObj<typeof meta>;

/** The assistant being woken for the call, as the page opens or the candidate joins. */
export const Assistant: Story = {};

/** The assistant taking a while, as a container starting cold does. */
export const AssistantSlow: Story = { args: { slow: true } };

/** The technical interview loading its assessment, before its lobby. */
export const Assessment: Story = { args: { step: "assessment" } };

/** The candidate's repository downloading. */
export const Repository: Story = { args: { step: "repository" } };

/** The question's images loading. */
export const Question: Story = { args: { step: "question" } };

/** The editor and its colourings loading. */
export const Editor: Story = { args: { step: "editor" } };

/** Where each of the technical interview's steps stands, as TechnicalPreparation reads them. */
type Progress = {
	download: RepositoryDownload;
	pictured: boolean;
	load: EditorsLoad;
	slow: boolean;
};

/** Nothing here yet: the repository still downloading. */
const DOWNLOADING: Progress = {
	download: { kind: "downloading" },
	pictured: false,
	load: { kind: "loading" },
	slow: false,
};

/** The repository here, the question's images on their way. */
const PICTURING: Progress = { ...DOWNLOADING, download: { kind: "ready", files: [] } };

/** The repository and the images here, the editors loading. */
const LOADING_EDITORS: Progress = { ...PICTURING, pictured: true };

/** Everything here but the assistant, still waking. */
const WAKING: Progress = { ...LOADING_EDITORS, load: { kind: "ready", editors } };

/** The technical interview's screen with its steps where `progress` says they stand. */
function Technical({ progress }: { progress: Progress }) {
	return (
		<TechnicalPreparation
			download={progress.download}
			pictured={progress.pictured}
			load={progress.load}
			slow={progress.slow}
			retry={() => undefined}
			reload={() => undefined}
			back="#"
		/>
	);
}

/** The repository is not there, though its review is still to hold: the way back. */
export const RepositoryMissing: Story = {
	render: () => <Technical progress={{ ...DOWNLOADING, download: { kind: "missing" } }} />,
};

/** The repository's download failed: the way to download it again. */
export const RepositoryFailed: Story = {
	render: () => <Technical progress={{ ...DOWNLOADING, download: { kind: "failed" } }} />,
};

/** The editors failed to load: the way to fetch them again. */
export const EditorFailed: Story = {
	render: () => <Technical progress={{ ...LOADING_EDITORS, load: { kind: "failed" } }} />,
};

/** How long each step of the walkthrough shows, in ms. */
const STEP_MS = 2_000;

/**
 * The technical interview's steps in the order they come, each STEP_MS, the assistant's twice,
 * the second time slow, then again from the start.
 */
const WALKTHROUGH: Progress[] = [
	DOWNLOADING,
	PICTURING,
	LOADING_EDITORS,
	WAKING,
	{ ...WAKING, slow: true },
];

/** The technical interview's screen played through its steps, each crossfading into the next. */
function Walkthrough() {
	const [index, setIndex] = useState(0);
	useEffect(() => {
		const timer = setInterval(() => setIndex((current) => current + 1), STEP_MS);
		return () => clearInterval(timer);
	}, []);
	const progress = WALKTHROUGH.at(index % WALKTHROUGH.length);
	if (progress === undefined) return null;
	return <Technical progress={progress} />;
}

/** The technical interview's steps, played through in order. */
export const TechnicalWalkthrough: Story = { render: () => <Walkthrough /> };

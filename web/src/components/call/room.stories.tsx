import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import {
	ApplicationIdSchema,
	HIGHLIGHT_TOPIC,
	INTERVIEW_TOPIC,
	InterviewIdSchema,
	type InterviewProgress,
	type InterviewUpdate,
	type RepositoryFile,
	type RepositoryHighlight,
} from "@xhire/common";
import { ConnectionQuality, Room as LiveKitRoom } from "livekit-client";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { fn } from "storybook/test";

import { browserStorage } from "@/browser/storage";
import { Autosave, type Drafts, type Send } from "@/components/call/autosave";
import type { Ending } from "@/components/call/call";
import captions from "@/components/call/captions.json";
import * as editors from "@/components/call/editors";
import { emitData, FakeCall, fakeLoudness, type Level } from "@/components/call/fake";
import type { AgentState, Line } from "@/components/call/live";
import { Room } from "@/components/call/room";
import { buildTechnicalPanel } from "@/components/call/technical";

/**
 * The call's room once the candidate joined, in each of its states, on a fake call (fake.tsx): no
 * LiveKit server. The screening's stage (the agent, its captions, the camera and the dock), and the
 * technical interview's panes (the coding question beside the code, or the assessment review of the
 * candidate's repository) around the call's own pane. The agent, the candidate's devices, the
 * connection and what the agent sends (the topics, the time left, a highlight) are the story's
 * controls; the mic and camera buttons work, and a broken mic opens its help. Languages and themes
 * come from the toolbar.
 */
const meta = {
	title: "Call/Room",
	parameters: { nextjs: { appDirectory: true } },
	args: {
		layout: "screening",
		agent: "listening",
		voice: false,
		exchange: "short",
		speaking: false,
		microphone: true,
		camera: true,
		webcam: false,
		broken: false,
		quality: ConnectionQuality.Excellent,
		recording: true,
		progress: true,
		minutes: null,
	},
	argTypes: {
		layout: { control: "inline-radio", options: ["screening", "question", "review"] },
		agent: {
			control: "select",
			options: ["connecting", "failed", "listening", "thinking", "speaking"],
		},
		exchange: {
			control: "select",
			options: ["none", "short", "long", "arabic", "mixed", "review"],
		},
		quality: {
			control: "inline-radio",
			options: [
				ConnectionQuality.Excellent,
				ConnectionQuality.Good,
				ConnectionQuality.Poor,
				ConnectionQuality.Lost,
			],
		},
		minutes: { control: { type: "number", min: 0, max: 60 } },
	},
	render: (args) => <Scene {...args} />,
	decorators: [
		/** The call's screen, as Call draws it: the viewport's height, in the page's colours. */
		(Story) => (
			<div className="flex h-dvh flex-col bg-canvas text-ink">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Scene>;

export default meta;

/** A story of the room. */
type Story = StoryObj<typeof meta>;

/** A minute, in ms: the agent tells the time left in ms. */
const MINUTE_MS = 60_000;

/**
 * The screening's topics, as the agent marks them, by the names the page translates
 * (interviews.topics): the first done, the second under way.
 */
const PROGRESS: InterviewProgress = {
	sections: [
		{ name: "resume-walkthrough", status: "done" },
		{ name: "technical-skills", status: "in-progress" },
		{ name: "ai-in-daily-work", status: "pending" },
		{ name: "culture-fit", status: "pending" },
		{ name: "past-situations", status: "pending" },
	],
};

/** The technical interview's application and interview, which its code is kept under. */
const APPLICATION = ApplicationIdSchema.parse("5a2e9c1d-3b7f-4d6a-8e0c-1f4b7d2a9e63");
const INTERVIEW = InterviewIdSchema.parse("8e3b1f6a-2c9d-4a7e-b5f0-6d1c3e8a2b94");

/** The code the editor opens with: TypeScript, nothing written yet. */
const SAVED: Drafts = { language: "typescript", code: {} };

/** A `save` that keeps every change, as the server does while the interview is open. */
const keep: Send = async () => "kept";

/** Writes the repository's files as the bytes the download hands the review. */
const encoder = new TextEncoder();

/** The candidate's repository the review holds: a small rate limiter. */
const REPOSITORY: RepositoryFile[] = [
	{
		path: "README.md",
		text: "# Rate limiter\n\nA token bucket per client, refilled every second.\n",
	},
	{
		path: "src/limiter.ts",
		text: [
			"export class Limiter {",
			"\tprivate tokens = new Map<string, number>();",
			"",
			"\tconstructor(private readonly capacity: number) {}",
			"",
			"\ttake(client: string): boolean {",
			"\t\tconst left = this.tokens.get(client) ?? this.capacity;",
			"\t\tif (left === 0) return false;",
			"\t\tthis.tokens.set(client, left - 1);",
			"\t\treturn true;",
			"\t}",
			"}",
			"",
		].join("\n"),
	},
].map((file) => ({ path: file.path, bytes: encoder.encode(file.text) }));

/** The lines the agent highlights in the review: the `take` method, lines 6 to 10. */
const HIGHLIGHT: RepositoryHighlight = { path: "src/limiter.ts", start: 6, end: 10 };

/** A question and its answer, by the story's `exchange`; none says nothing yet. */
type Exchange = keyof typeof captions | "none";

/**
 * What was said, as the transcript has it: the agent's question, then the candidate's answer.
 *   "short" → [agent "[warmly] Tell me about your last role.", candidate "Sure. I led …"]
 *   "none"  → []
 */
function readLines(exchange: Exchange): Line[] {
	if (exchange === "none") return [];
	const turn = captions[exchange];
	return [
		{ speaker: "agent", text: turn.question },
		{ speaker: "candidate", text: turn.answer },
	];
}

/** What the call ends with and leaves to, shown in the actions panel. */
const end = fn(async (_ending: Ending) => undefined).mockName("end");
const leave = fn().mockName("leave");

/** The room's state, each a control. */
type SceneProps = {
	/** The screening's stage, or the technical interview's coding question or assessment review. */
	layout: "screening" | "question" | "review";
	agent: AgentState;
	/** Whether the agent's disc follows a made-up voice while it speaks. */
	voice: boolean;
	exchange: Exchange;
	/** Whether LiveKit hears the candidate. */
	speaking: boolean;
	/** Whether their mic and camera start on. */
	microphone: boolean;
	camera: boolean;
	/** Whether the camera shows the real webcam, rather than their photo. */
	webcam: boolean;
	/** Whether turning the mic on or off fails, as an unplugged one does, which opens its help. */
	broken: boolean;
	quality: ConnectionQuality;
	recording: boolean;
	/** Whether the agent has told the topics (screening only). */
	progress: boolean;
	/** The time left the agent last told, in minutes; null before it tells any. */
	minutes: number | null;
};

/** The room on a fake call, laid out as `layout`, in the state the controls give. */
function Scene(props: SceneProps) {
	const [room] = useState(() => new LiveKitRoom());
	const webcam = useWebcam(props.webcam);
	return (
		<FakeCall
			room={room}
			agent={props.agent}
			level={readLevel(props.voice)}
			lines={readLines(props.exchange)}
			speaking={props.speaking}
			microphone={props.microphone}
			camera={props.camera}
			webcam={webcam}
			quality={props.quality}
			recording={props.recording}
			failure={readFailure(props.broken)}
		>
			<Layout layout={props.layout} progress={props.progress} />
			<Told room={room} layout={props.layout} minutes={props.minutes} />
		</FakeCall>
	);
}

/** The agent's loudness: a made-up voice, or silence. */
function readLevel(voice: boolean): Level {
	if (voice) return fakeLoudness;
	return 0;
}

/** What toggling the mic fails with: a mic unplugged, as the browser says it, or nothing. */
function readFailure(broken: boolean): Error | null {
	if (broken) return new DOMException("Requested device not found", "NotFoundError");
	return null;
}

/** The room as the page lays it out: the screening's stage, or the technical interview's panes. */
function Layout({ layout, progress }: { layout: SceneProps["layout"]; progress: boolean }) {
	const t = useTranslations("interviews");
	if (layout === "screening")
		return (
			<Room
				title={t("screening")}
				end={end}
				leave={leave}
				progress={readProgress(progress)}
				topics
				panel={null}
			/>
		);
	return <TechnicalRoom reviewing={layout === "review"} />;
}

/** The screening's topics, once the agent told them. */
function readProgress(told: boolean): InterviewProgress | null {
	if (told) return PROGRESS;
	return null;
}

/**
 * The technical interview's room: the assessment review while `reviewing` (the agent can end it,
 * as on the page), the coding question beside the candidate's code otherwise.
 */
function TechnicalRoom({ reviewing }: { reviewing: boolean }) {
	const t = useTranslations("interviews");
	const [ended, setEnded] = useState(false);
	const [autosave] = useState(
		() => new Autosave({ save: keep, stored: browserStorage.code(INTERVIEW), saved: SAVED }),
	);

	/** Keeps the code as it is typed, while the story is open. */
	useEffect(() => autosave.start(), [autosave]);

	const panel = buildTechnicalPanel({
		applicationId: APPLICATION,
		files: REPOSITORY,
		editors,
		autosave,
		question: <Question />,
		reviewing: reviewing && !ended,
		endReview: () => setEnded(true),
	});
	return (
		<Room
			title={t("technical")}
			end={end}
			leave={leave}
			progress={null}
			topics={false}
			panel={panel}
		/>
	);
}

/** The coding question, as the page renders it beside the editor. */
function Question() {
	return (
		<article className="flex flex-col gap-3 p-4 text-body-md text-body">
			<h2 className="text-title text-ink">Rate limiter</h2>
			<p>
				Write a function that allows at most n requests per client in any window of one second, and
				rejects the rest.
			</p>
		</article>
	);
}

/**
 * What the agent tells the call once the room listens, as it would on its topics: the time left
 * (`minutes`), and in the review, the lines it highlights. Drawn after the room, so its effect runs
 * once the room's listen.
 *   minutes 4 → { kind: "clock", remaining: 4 × 60,000 = 240,000 ms }
 */
function Told({
	room,
	layout,
	minutes,
}: {
	room: LiveKitRoom;
	layout: SceneProps["layout"];
	minutes: number | null;
}) {
	/** The time left, each time the control changes. */
	useEffect(() => {
		if (minutes === null) return;
		const clock: InterviewUpdate = { kind: "clock", remaining: minutes * MINUTE_MS };
		emitData(room, INTERVIEW_TOPIC, clock);
	}, [room, minutes]);

	/** The review's highlight, once the review is on screen. */
	useEffect(() => {
		if (layout === "review") emitData(room, HIGHLIGHT_TOPIC, HIGHLIGHT);
	}, [room, layout]);

	return null;
}

/**
 * The real webcam while `on`, stopped when the story is left or the control turned off; null while
 * off, before the browser hands it, or when it refuses.
 */
function useWebcam(on: boolean): MediaStream | null {
	const [webcam, setWebcam] = useState<MediaStream | null>(null);

	/** Opens the webcam, and closes it once no longer wanted. */
	useEffect(() => {
		if (!on) return;
		const opened: { stream: MediaStream | null; left: boolean } = { stream: null, left: false };
		void navigator.mediaDevices.getUserMedia({ video: true }).then((stream) => {
			if (opened.left) return stopStream(stream);
			opened.stream = stream;
			setWebcam(stream);
		});
		return () => {
			opened.left = true;
			if (opened.stream !== null) stopStream(opened.stream);
			setWebcam(null);
		};
	}, [on]);

	return webcam;
}

/** Stops every track of `stream`, turning the camera's light off. */
function stopStream(stream: MediaStream): void {
	stream.getTracks().forEach((track) => {
		track.stop();
	});
}

/** The agent listening after a short exchange, the topics above, everything on. */
export const Listening: Story = {};

/** The agent speaking, its disc following a made-up voice. */
export const Speaking: Story = { args: { agent: "speaking", voice: true } };

/** The agent thinking over the answer: its disc pulses. */
export const Thinking: Story = { args: { agent: "thinking" } };

/** The candidate answering: their tile outlined in ink. */
export const CandidateSpeaking: Story = { args: { speaking: true } };

/** Just joined: the agent's disc connecting, nothing said, no topics yet. */
export const Connecting: Story = {
	args: { agent: "connecting", exchange: "none", progress: false },
};

/** A long question and a long answer: the captions keep only what fits. */
export const LongCaptions: Story = { args: { exchange: "long" } };

/** An exchange in Arabic. */
export const ArabicCaptions: Story = { args: { exchange: "arabic" } };

/** A long exchange in Arabic with English terms in it, as candidates speak. */
export const MixedCaptions: Story = { args: { exchange: "mixed" } };

/** The time left as the agent last told it: four minutes. */
export const TimeLeft: Story = { args: { minutes: 4 } };

/** The mic off: its button red, the tile's mic crossed out. */
export const MicrophoneOff: Story = { args: { microphone: false } };

/** The camera off: the call pauses until it is back on. */
export const CameraOff: Story = { args: { camera: false } };

/** A mic that fails when toggled, as an unplugged one does: click it to open its help. */
export const MicrophoneBroken: Story = { args: { broken: true } };

/** The real webcam in the tile, once the browser allows it. */
export const Webcam: Story = { args: { webcam: true } };

/** A poor connection: its signal says so. */
export const PoorConnection: Story = { args: { quality: ConnectionQuality.Poor } };

/** The recording not started yet: no badge. */
export const NotRecording: Story = { args: { recording: false } };

/**
 * The agent never joined: the room hands the call to its ending (unavailable), shown in the actions
 * panel, as the page would then leave the room.
 */
export const AgentFailed: Story = { args: { agent: "failed", exchange: "none" } };

/** The technical interview's coding question beside the candidate's code, the call's pane above. */
export const CodingQuestion: Story = {
	args: { layout: "question", exchange: "none", progress: false, minutes: 42 },
};

/** The assessment review: the repository, the file the agent highlighted, and its question. */
export const AssessmentReview: Story = {
	args: { layout: "review", exchange: "review", progress: false, minutes: 55 },
};

/** The review while the agent speaks, its small disc following a made-up voice. */
export const AssessmentReviewSpeaking: Story = {
	args: { layout: "review", exchange: "review", agent: "speaking", voice: true, minutes: 55 },
};

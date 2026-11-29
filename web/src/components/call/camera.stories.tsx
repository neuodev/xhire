import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { LocalVideoTrack, Room } from "livekit-client";
import { useEffect, useState } from "react";

import { Camera, CameraTile, Preview } from "@/components/call/camera";
import { FakeCall } from "@/components/call/fake";

/** The fake webcam's picture, in px: 16:9, as the tile draws it. */
const PICTURE = { width: 640, height: 360 };

/** How many frames a second the fake webcam sends, as a webcam's 30. */
const FRAMES_PER_SECOND = 30;

/** How far the figure in the fake webcam sways up and down, in px. */
const SWAY_PX = 6;

/** How long one sway of the figure takes, in ms: 4 seconds. */
const SWAY_MS = 4000;

/** The figure's head's radius, in px, in the 640×360 picture. */
const HEAD_PX = 56;

/**
 * Draws the fake webcam's frame at `ms`: a dim room, and a figure (a head over its shoulders) in
 * the middle, swaying SWAY_PX up and down once every SWAY_MS:
 *   ms 0 → 0 px;  ms 1,000 → sin(2π × 1,000 / 4,000) × 6 = 6 px lower
 */
function drawFrame(context: CanvasRenderingContext2D, ms: number) {
	const sway = Math.sin((2 * Math.PI * ms) / SWAY_MS) * SWAY_PX;
	const middle = PICTURE.width / 2;
	context.fillStyle = "#23252a";
	context.fillRect(0, 0, PICTURE.width, PICTURE.height);
	context.fillStyle = "#5e6ad2";
	context.beginPath();
	context.arc(middle, PICTURE.height / 2 - HEAD_PX + sway, HEAD_PX, 0, 2 * Math.PI);
	context.fill();
	context.beginPath();
	context.ellipse(middle, PICTURE.height + sway, HEAD_PX * 2, HEAD_PX * 2, 0, Math.PI, 2 * Math.PI);
	context.fill();
}

/**
 * A webcam standing in for the candidate's, as Storybook asks for none: a canvas drawn each frame
 * (drawFrame), its stream stopped once the story is left; null until it starts.
 */
function useFakeWebcam(): MediaStream | null {
	const [stream, setStream] = useState<MediaStream | null>(null);

	/** Starts drawing and streaming the canvas, and stops both once the story is left. */
	useEffect(() => {
		const canvas = document.createElement("canvas");
		canvas.width = PICTURE.width;
		canvas.height = PICTURE.height;
		const context = canvas.getContext("2d");
		if (context === null) return;
		const captured = canvas.captureStream(FRAMES_PER_SECOND);
		const drawing = { frame: 0 };
		const draw = (ms: number) => {
			drawFrame(context, ms);
			drawing.frame = requestAnimationFrame(draw);
		};
		drawing.frame = requestAnimationFrame(draw);
		setStream(captured);
		return () => {
			cancelAnimationFrame(drawing.frame);
			captured.getTracks().forEach((track) => {
				track.stop();
			});
			setStream(null);
		};
	}, []);

	return stream;
}

/** The camera tile's state in the call: whether the camera and mic are on, and they speak. */
type TileProps = { camera: boolean; microphone: boolean; speaking: boolean };

/**
 * The camera's tile in a fake call (fake.tsx), as the technical interview's pane shows it. The
 * call is keyed by the devices' controls, so changing one starts it afresh, as FakeCall reads
 * them once.
 */
function Tile({ camera, microphone, speaking }: TileProps) {
	const [room] = useState(() => new Room());
	const webcam = useFakeWebcam();
	return (
		<FakeCall
			key={`${camera}-${microphone}`}
			room={room}
			camera={camera}
			microphone={microphone}
			speaking={speaking}
			webcam={webcam}
		>
			<CameraTile className="relative w-60" />
		</FakeCall>
	);
}

/**
 * The candidate's own camera in the call, on a fake call with a drawn webcam: their video,
 * mirrored, or their photo while it is off (the empty profile here, as only a real join token
 * carries a photo); outlined while they speak, their mic's badge muted while it is off; the tile
 * they drag about the screening's stage; and the lobby's preview. Languages and themes come from
 * the toolbar.
 */
const meta = {
	title: "Call/Camera",
	component: Tile,
	args: { camera: true, microphone: true, speaking: false },
	decorators: [
		(Story) => (
			<div className="flex min-h-dvh items-start bg-app p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Tile>;

export default meta;

/** A story of the camera. */
type Story = StoryObj<typeof meta>;

/** The camera on: their video, mirrored, "You" in its corner. */
export const On: Story = {};

/** Speaking: the tile outlined in ink. */
export const Speaking: Story = { args: { speaking: true } };

/** Their mic off: its badge muted, and no outline, however loud they are. */
export const Muted: Story = { args: { microphone: false, speaking: true } };

/** The camera off: the empty profile in the video's place. */
export const Off: Story = { args: { camera: false } };

/** The tile in the screening's stage, at its bottom start, moved by drag or the arrow keys. */
export const Draggable: StoryObj<typeof Stage> = { render: () => <Stage /> };

/** The screening's stage, the camera's tile in it. */
function Stage() {
	const [room] = useState(() => new Room());
	const webcam = useFakeWebcam();
	return (
		<div className="relative h-[32rem] w-full overflow-hidden rounded-lg bg-panel">
			<FakeCall room={room} webcam={webcam}>
				<Camera />
			</FakeCall>
		</div>
	);
}

/** The lobby's preview, before the call: the video mirrored, no voice badge. */
export const LobbyPreview: StoryObj<typeof Lobby> = { render: () => <Lobby /> };

/** The lobby's preview of the drawn webcam, once its track is there. */
function Lobby() {
	const webcam = useFakeWebcam();
	const track = webcam?.getVideoTracks().at(0);
	if (track === undefined) return null;
	return (
		<div className="w-96">
			<LobbyTrack track={track} />
		</div>
	);
}

/** The preview of `track`, as LiveKit's local track the lobby makes of the webcam. */
function LobbyTrack({ track }: { track: MediaStreamTrack }) {
	const [camera] = useState(() => new LocalVideoTrack(track, undefined, true));
	return <Preview camera={camera} />;
}

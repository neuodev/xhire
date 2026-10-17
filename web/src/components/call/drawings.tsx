import type { ReactNode } from "react";

import type { Device, Problem } from "@/components/call/problems";

/**
 * A line drawing per problem: ink for the subject, hairline for the scenery, link blue for what
 * the candidate clicks or changes. Decorative, so hidden from screen readers.
 */
export function Drawing({ problem }: { problem: Problem }) {
	const { reason, device } = problem;
	if (reason === "blocked") return <Blocked />;
	if (reason === "system") return <System device={device} />;
	if (reason === "missing") return <Missing device={device} />;
	if (reason === "in-use") return <InUse device={device} />;
	if (reason === "unsupported") return <Unsupported />;
	return <Devices />;
}

/** A camera with pause bars, for the call while the camera is off. */
export function Paused() {
	return (
		<Canvas>
			<g className="stroke-ink">
				<rect x="52" y="38" width="72" height="54" rx="12" />
				<path d="M124 56l24-14v46l-24-14" />
				<path d="M80 54v22M96 54v22" strokeWidth={5} />
			</g>
		</Canvas>
	);
}

/** The drawings' shared canvas: 200 by 130, with round 1.5 strokes. */
function Canvas({ children }: { children: ReactNode }) {
	return (
		<svg
			viewBox="0 0 200 130"
			fill="none"
			strokeWidth={1.5}
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden
			className="w-full max-w-xs"
		>
			{children}
		</svg>
	);
}

/** The site settings icon in the address bar, ringed, over its camera and mic switches. */
function Blocked() {
	return (
		<Canvas>
			<rect x="12" y="12" width="176" height="106" rx="10" className="stroke-hairline" />
			<g className="fill-hairline">
				<circle cx="24" cy="22" r="2" />
				<circle cx="32" cy="22" r="2" />
				<circle cx="40" cy="22" r="2" />
			</g>
			<rect x="24" y="32" width="152" height="16" rx="8" className="stroke-hairline" />
			<path d="M50 40h56" className="stroke-faint" />
			<g className="stroke-ink" strokeWidth={1.2}>
				<path d="M31 37.5h10M31 42.5h10" />
				<circle cx="34" cy="37.5" r="1.8" className="fill-canvas-elevated" />
				<circle cx="38" cy="42.5" r="1.8" className="fill-canvas-elevated" />
			</g>
			<circle cx="36" cy="40" r="10" className="stroke-link" />
			<rect x="28" y="56" width="100" height="52" rx="8" className="fill-canvas stroke-ink" />
			<Glyph device="camera" x={38} y={66} />
			<Switch x={100} y={65.5} on />
			<Glyph device="microphone" x={38} y={85} />
			<Switch x={100} y={86.5} on />
		</Canvas>
	);
}

/** A laptop's privacy settings, the browser's switch for the device turned on. */
function System({ device }: { device: Device }) {
	return (
		<Canvas>
			<rect x="36" y="14" width="128" height="84" rx="8" className="stroke-hairline" />
			<path d="M28 98h144l8 10H20z" className="stroke-hairline" />
			<path
				d="M52 23l6 2.5v4.5c0 3.5-2.6 6-6 7-3.4-1-6-3.5-6-7v-4.5z"
				className="stroke-ink"
				strokeWidth={1.2}
			/>
			<path d="M64 30h40" className="stroke-faint" />
			<path d="M50 48h56M50 84h56" className="stroke-hairline" />
			<Switch x={128} y={43.5} />
			<Glyph device={device} x={48} y={62} />
			<path d="M70 66h36" className="stroke-ink" />
			<Switch x={128} y={61.5} on />
			<Switch x={128} y={79.5} />
		</Canvas>
	);
}

/** The device, dashed for absent, and an arrow to a phone that has one. */
function Missing({ device }: { device: Device }) {
	return (
		<Canvas>
			<Absent device={device} />
			<path d="M94 64c10-12 26-12 36 0M124 63l6 1 1-6" className="stroke-link" />
			<rect x="140" y="26" width="40" height="76" rx="8" className="stroke-ink" />
			<circle cx="160" cy="34" r="1.8" className="fill-ink" />
			<circle cx="160" cy="58" r="7" className="stroke-faint" />
			<path d="M148 84c2-8 7-12 12-12s10 4 12 12" className="stroke-faint" />
		</Canvas>
	);
}

/** A dashed webcam, or a dashed mic when the mic is what is missing. */
function Absent({ device }: { device: Device }) {
	if (device === "microphone")
		return (
			<g className="stroke-faint" strokeDasharray="4 4">
				<rect x="50" y="30" width="16" height="32" rx="8" />
				<path d="M40 50a18 18 0 0 0 36 0M58 68v14M48 90h20" />
			</g>
		);
	return (
		<g className="stroke-faint" strokeDasharray="4 4">
			<circle cx="58" cy="56" r="22" />
			<circle cx="58" cy="56" r="8" />
			<path d="M58 78v10M46 92h24" />
		</g>
	);
}

/** Another app holding the device, its close button ringed, beside our empty window. */
function InUse({ device }: { device: Device }) {
	return (
		<Canvas>
			<rect x="14" y="33" width="82" height="64" rx="8" className="stroke-ink" />
			<path d="M14 47h82" className="stroke-ink" />
			<path d="M83 37.5l5 5M88 37.5l-5 5" className="stroke-link" />
			<circle cx="85.5" cy="40" r="6.5" className="stroke-link" />
			<circle cx="55" cy="64" r="7" className="stroke-ink" />
			<path d="M43 90c2-8 7-12 12-12s10 4 12 12" className="stroke-ink" />
			<rect x="104" y="33" width="82" height="64" rx="8" className="stroke-hairline" />
			<path d="M104 47h82" className="stroke-hairline" />
			<Off device={device} />
		</Canvas>
	);
}

/** Our window's crossed out device. */
function Off({ device }: { device: Device }) {
	if (device === "microphone")
		return (
			<g className="stroke-faint">
				<rect x="141" y="60" width="8" height="14" rx="4" />
				<path d="M136 70a9 9 0 0 0 18 0M145 79v4M133 60l24 22" />
			</g>
		);
	return (
		<g className="stroke-faint">
			<rect x="133" y="66" width="16" height="12" rx="2.5" />
			<path d="M149 70l6-3.5v11l-6-3.5M131 62l26 20" />
		</g>
	);
}

/** The link copied out of this browser's address bar into another's. */
function Unsupported() {
	return (
		<Canvas>
			<rect x="12" y="44" width="72" height="56" rx="8" className="stroke-faint" />
			<rect x="20" y="52" width="56" height="14" rx="7" className="stroke-faint" />
			<path d="M20 76h40M20 84h28" className="stroke-hairline" />
			<g className="stroke-link">
				<path d="M27 59h26" />
				<rect x="62" y="56" width="6" height="6" rx="1.5" strokeWidth={1.2} />
				<path d="M60 59.5v-4a1.5 1.5 0 0 1 1.5-1.5h4" strokeWidth={1.2} />
				<path d="M65 50C70 24 92 20 103 34M102.7 28l.3 6-5.8-1.7" />
			</g>
			<rect x="108" y="30" width="80" height="76" rx="8" className="stroke-ink" />
			<rect x="116" y="38" width="64" height="14" rx="7" className="stroke-ink" />
			<path d="M123 45h26" className="stroke-link" />
			<path d="M154 41.5v7" className="stroke-ink" />
			<path d="M116 64h52M116 72h40M116 80h48" className="stroke-hairline" />
		</Canvas>
	);
}

/** A camera and a mic, for the prompt the candidate closed without answering. */
function Devices() {
	return (
		<Canvas>
			<g className="stroke-ink">
				<rect x="40" y="46" width="48" height="36" rx="9" />
				<path d="M88 58l18-10v32l-18-10" />
				<rect x="136" y="38" width="16" height="30" rx="8" />
				<path d="M126 58a18 18 0 0 0 36 0M144 76v8M134 90h20" />
			</g>
		</Canvas>
	);
}

/** A small camera or mic, its top left at (x, y); the camera for "both". */
function Glyph({ device, x, y }: { device: Device; x: number; y: number }) {
	if (device === "microphone")
		return (
			<g className="stroke-ink" transform={`translate(${x} ${y})`}>
				<rect x="3" width="5" height="9" rx="2.5" />
				<path d="M0 6a5.5 5.5 0 0 0 11 0M5.5 11.5v2" />
			</g>
		);
	return (
		<g className="stroke-ink" transform={`translate(${x} ${y})`}>
			<rect width="11" height="8" rx="2" />
			<path d="M11 2.5l4-2.5v8l-4-2.5" />
		</g>
	);
}

/** A settings switch, its top left at (x, y): blue with its knob at the end while on. */
function Switch({ x, y, on = false }: { x: number; y: number; on?: boolean }) {
	if (!on) return <rect x={x} y={y} width="18" height="9" rx="4.5" className="stroke-hairline" />;
	return (
		<g>
			<rect x={x} y={y} width="18" height="9" rx="4.5" className="fill-link" />
			<circle cx={x + 13.5} cy={y + 4.5} r="2.8" className="fill-canvas" />
		</g>
	);
}

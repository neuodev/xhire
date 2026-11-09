"use client";

import markWhite from "@brand/white/mark.svg";
import {
	useAgent,
	useIsSpeaking,
	useLocalParticipant,
	useTrackVolume,
} from "@livekit/components-react";
import { PerlinNoise } from "@paper-design/shaders-react";
import { cva, type VariantProps } from "class-variance-authority";
import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";

import { useDigesting } from "@/components/call/digesting";
import { type OrbState, orbMotion, readOrbState, useLoudness } from "@/components/call/orb";
import { useReducedMotion } from "@/hooks/motion";
import { useScheme } from "@/hooks/scheme";

/**
 * The agent's disc: large alone on the stage, small in the technical call's pane; in indigo once
 * the agent is in the room, and on the plain surface, in ink, until it is.
 */
const disc = cva(
	"relative shrink-0 overflow-hidden rounded-full border border-hairline shadow-float",
	{
		variants: {
			size: { large: "size-32", small: "size-10" },
			tone: { indigo: "bg-orb-surface", ink: "bg-canvas-elevated" },
		},
	},
);

/**
 * The X, cut out of what is inside it, in a colour of its tone that shows through until the shader
 * has drawn, or if the browser cannot draw it.
 */
const x = cva("absolute inset-0 transition-[opacity,filter] duration-300 ease-out", {
	variants: {
		tone: { indigo: "bg-accent", ink: "bg-mute" },
		emphasis: { opacity: "", color: "", both: "" },
		state: { waiting: "", thinking: "", talking: "" },
	},
	/**
	 * The quieter the agent, the less of its colour: by fading the X (45%, 70%, 100%), by draining
	 * its colour (25%, 60%, 100% saturation), or both. CSS rather than the shader's colours, so a
	 * change of state eases over rather than jumps.
	 */
	compoundVariants: [
		{ emphasis: ["opacity", "both"], state: "waiting", className: "opacity-45" },
		{ emphasis: ["opacity", "both"], state: "thinking", className: "opacity-70" },
		{ emphasis: ["color", "both"], state: "waiting", className: "saturate-25" },
		{ emphasis: ["color", "both"], state: "thinking", className: "saturate-60" },
	],
});

/** The disc's look. */
type Tone = "indigo" | "ink";

/** How the X's colour steps up from waiting to thinking to talking. */
export type Emphasis = NonNullable<VariantProps<typeof x>["emphasis"]>;

/**
 * The X's two colours by tone and theme, as a shader reads colours and not CSS tokens: `--accent`
 * with a tint of it, and greys up to `--primary`.
 */
const COLORS_BY_TONE = {
	indigo: {
		dark: { colorBack: "#5e6ad2", colorFront: "#d0cff5" },
		light: { colorBack: "#6d78d5", colorFront: "#22347f" },
	},
	ink: {
		dark: { colorBack: "#6e6e6e", colorFront: "#ededed" },
		light: { colorBack: "#a8a8a8", colorFront: "#171717" },
	},
};

/** Cuts what is inside to the X's shape, centred, at 58% of the disc's height: 74px of 128px. */
const X_MASK: CSSProperties = {
	maskImage: `url(${JSON.stringify(markWhite.src)})`,
	maskPosition: "center",
	maskRepeat: "no-repeat",
	maskSize: "auto 58%",
};

/** A thin arc of ink fading in behind its head, cut to the disc's 2px edge. */
const CONNECTING_ARC: CSSProperties = {
	backgroundImage: "conic-gradient(transparent 62%, var(--ink))",
	mask: "radial-gradient(farthest-side, transparent calc(100% - 2.5px), #000 calc(100% - 2px))",
};

/** The agent's two sizes. */
type AgentSize = NonNullable<VariantProps<typeof disc>["size"]>;

/**
 * The agent in the call: its disc in ink until it joins, then its disc, read from the room. Its
 * state holds through a whole reply and drops the moment it is interrupted, so the X never stops
 * between words.
 */
export function Agent({ size }: { size: AgentSize }) {
	const agent = useAgent();
	const level = useTrackVolume(agent.microphoneTrack);
	const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
	const candidateSpeaking = useIsSpeaking(localParticipant) && isMicrophoneEnabled;
	const digesting = useDigesting(agent.state, candidateSpeaking);
	if (agent.microphoneTrack === undefined) return <AgentConnecting size={size} />;
	return (
		<AgentDisc
			size={size}
			digesting={digesting}
			speaking={agent.state === "speaking"}
			level={level}
		/>
	);
}

/**
 * The agent's disc in ink, drifting lightly as it does while it waits, with an arc going round its
 * edge, until it joins the room.
 */
export function AgentConnecting({ size }: { size: AgentSize }) {
	const t = useTranslations("call");
	const reduced = useReducedMotion();
	const motion = orbMotion({ digesting: false, speaking: false, loudness: 0, reduced });
	return (
		<div role="status" className={disc({ size, tone: "ink" })}>
			<ConnectingArc />
			<MovingX tone="ink" speed={motion.speed} proportion={motion.proportion} />
			<span className="sr-only">{t("connecting")}</span>
		</div>
	);
}

/** The arc going round the disc's edge once every 2.4s, still for anyone who asked for less motion. */
function ConnectingArc() {
	return (
		<span
			aria-hidden
			className="absolute inset-0 animate-[spin_2.4s_linear_infinite] rounded-full motion-reduce:animate-none"
			style={CONNECTING_ARC}
		/>
	);
}

/**
 * The agent: our X on a disc of soft indigo, its colours moving more the busier it is (orb.ts): a
 * light drift while it waits, a medium one while it thinks, and the most, following its voice,
 * while it speaks. `level` is the voice's loudness, 0 to 1.
 */
export function AgentDisc({
	size,
	digesting,
	speaking,
	level,
	emphasis = "opacity",
}: {
	size: AgentSize;
	digesting: boolean;
	speaking: boolean;
	level: number;
	emphasis?: Emphasis;
}) {
	const t = useTranslations("call");
	const loudness = useLoudness(speaking ? level : 0);
	const reduced = useReducedMotion();
	const motion = orbMotion({ digesting, speaking, loudness, reduced });
	const state = readOrbState({ digesting, speaking });
	return (
		<div role="img" aria-label={t("agent")} className={disc({ size, tone: "indigo" })}>
			<ThinkingRing state={state} />
			<MovingX
				tone="indigo"
				emphasis={emphasis}
				state={state}
				speed={motion.speed}
				proportion={motion.proportion}
			/>
		</div>
	);
}

/**
 * A ring of the accent at the disc's edge, pulsing slowly, only while the agent thinks, as the X's
 * colour alone says too little. It holds steady for anyone who asked for less motion.
 */
function ThinkingRing({ state }: { state: OrbState }) {
	if (state !== "thinking") return null;
	return (
		<span
			aria-hidden
			className="absolute inset-0 animate-breathe rounded-full border-2 border-accent motion-reduce:animate-none"
		/>
	);
}

/**
 * The X with its colours moving inside it: Perlin noise in two flat colours, as its Nintendo Water
 * preset draws it (scale, octaves and the rest), for the page's theme.
 */
function MovingX({
	tone,
	emphasis,
	state,
	speed,
	proportion,
}: {
	tone: Tone;
	emphasis?: Emphasis;
	state?: OrbState;
	speed: number;
	proportion: number;
}) {
	const scheme = useScheme();
	return (
		<span aria-hidden className={x({ tone, emphasis, state })} style={X_MASK}>
			<PerlinNoise
				{...COLORS_BY_TONE[tone][scheme]}
				speed={speed}
				proportion={proportion}
				softness={0}
				octaveCount={2}
				persistence={0.55}
				lacunarity={1.8}
				scale={5}
				fit="cover"
				className="absolute inset-0"
			/>
		</span>
	);
}

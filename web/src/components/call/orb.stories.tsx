import markBlack from "@brand/black/mark.svg";
import markWhite from "@brand/white/mark.svg";
import {
	ColorPanels,
	colorPanelsPresets,
	Dithering,
	DotOrbit,
	ditheringPresets,
	dotOrbitPresets,
	GemSmoke,
	GodRays,
	GrainGradient,
	gemSmokePresets,
	godRaysPresets,
	grainGradientPresets,
	Heatmap,
	heatmapPresets,
	LiquidMetal,
	liquidMetalPresets,
	MeshGradient,
	Metaballs,
	meshGradientPresets,
	metaballsPresets,
	NeuroNoise,
	neuroNoisePresets,
	PerlinNoise,
	PulsingBorder,
	perlinNoisePresets,
	pulsingBorderPresets,
	SimplexNoise,
	SmokeRing,
	Spiral,
	Swirl,
	simplexNoisePresets,
	smokeRingPresets,
	spiralPresets,
	swirlPresets,
	Voronoi,
	voronoiPresets,
	Warp,
	Water,
	warpPresets,
	waterPresets,
} from "@paper-design/shaders-react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { cva } from "class-variance-authority";
import type { ComponentType, CSSProperties, ReactElement, ReactNode } from "react";

import { Mark } from "@/components/logo";

/**
 * An experiment, to choose what the agent's disc does while it works: every effect of Paper
 * Shaders with our X as the thing that moves, each preset at the two sizes the call draws it
 * (128px on the stage, 40px in the technical call's pane). Nothing here reaches the call yet.
 * Only effects that move are here, as a still one cannot say the agent is working: Paper's image
 * filters, static gradients, dot grid and waves have no animation, so they are left out.
 *
 * The X moves in one of two ways. A logo effect takes the X as its image and draws it itself. Any
 * other effect is cut to the X's shape, so its motion fills the X; the `x` control also shows it
 * with the X on top, or with none.
 *
 * A page shows at most 16 discs, as each is its own WebGL canvas and a browser keeps about 16 alive
 * at once: more, and the oldest go blank. So each effect has its own story, and the overviews are
 * split.
 */

/** How the X appears on a disc whose effect does not draw it. */
type XStyle = "filled" | "on top" | "none";

/**
 * One preset of an effect, as a disc can draw it; `drawsX` when the effect draws the X itself, and
 * `backdrop` a CSS colour for the disc in place of its plain surface.
 */
type Disc = { name: string; drawsX: boolean; backdrop?: string; render: () => ReactElement };

/** An effect, with a disc for each of its presets. */
type Effect = { name: string; discs: Disc[] };

/** The white X, which most logo effects read as their image. */
const X_URL = markWhite.src;

/**
 * The black X, for the effects that read an image by its brightness on white (Heatmap flattens
 * it onto white first), in which the white X would vanish.
 */
const DARK_X_URL = markBlack.src;

/**
 * Cuts what is inside to the X's shape, centred, at 58% of the disc's height: 74px on the 128px
 * disc, the size every logo effect is scaled to draw it (`xScale`).
 */
const X_MASK: CSSProperties = {
	maskImage: `url(${JSON.stringify(X_URL)})`,
	maskPosition: "center",
	maskRepeat: "no-repeat",
	maskSize: "auto 58%",
};

/**
 * An effect's presets as discs. Each fills its canvas (`cover`), so the X shows the shader rather
 * than the empty margin some presets keep around it.
 */
function defineEffect<Params extends object>(
	name: string,
	Shader: ComponentType<NoInfer<Params> & { className?: string; fit?: "cover" }>,
	presets: readonly { name: string; params: Params; backdrop?: string }[],
): Effect {
	return {
		name,
		discs: presets.map((preset) => ({
			name: preset.name,
			drawsX: false,
			backdrop: preset.backdrop,
			render: () => <Shader {...preset.params} fit="cover" className="absolute inset-0" />,
		})),
	};
}

/**
 * An effect that takes an image, its presets as discs drawing the X. `image` is the white X unless
 * given. `xScale` multiplies the preset's scale so the X comes out at 58% of the disc's height,
 * each effect needing its own as each pads its image differently: Gem smoke at 1.03, Water at
 * 0.73.
 */
function defineLogoEffect<Params extends { scale: number }>({
	name,
	Shader,
	presets,
	image = X_URL,
	xScale,
}: {
	name: string;
	Shader: ComponentType<NoInfer<Params> & { className?: string; image: string }>;
	presets: readonly { name: string; params: Params }[];
	image?: string;
	xScale: number;
}): Effect {
	return {
		name,
		discs: presets.map((preset) => ({
			name: preset.name,
			drawsX: true,
			render: () => (
				<Shader
					{...preset.params}
					scale={preset.params.scale * xScale}
					image={image}
					className="absolute inset-0"
				/>
			),
		})),
	};
}

const MESH_GRADIENT = defineEffect("Mesh gradient", MeshGradient, meshGradientPresets);
const DITHERING = defineEffect("Dithering", Dithering, ditheringPresets);
const GRAIN_GRADIENT = defineEffect("Grain gradient", GrainGradient, grainGradientPresets);
const DOT_ORBIT = defineEffect("Dot orbit", DotOrbit, dotOrbitPresets);
const WARP = defineEffect("Warp", Warp, warpPresets);
const SPIRAL = defineEffect("Spiral", Spiral, spiralPresets);
const SWIRL = defineEffect("Swirl", Swirl, swirlPresets);
const NEURO_NOISE = defineEffect("Neuro noise", NeuroNoise, neuroNoisePresets);
const PERLIN_NOISE = defineEffect("Perlin noise", PerlinNoise, perlinNoisePresets);
const SIMPLEX_NOISE = defineEffect("Simplex noise", SimplexNoise, simplexNoisePresets);
const VORONOI = defineEffect("Voronoi", Voronoi, voronoiPresets);
const PULSING_BORDER = defineEffect("Pulsing border", PulsingBorder, pulsingBorderPresets);
const METABALLS = defineEffect("Metaballs", Metaballs, metaballsPresets);
const COLOR_PANELS = defineEffect("Color panels", ColorPanels, colorPanelsPresets);
const SMOKE_RING = defineEffect("Smoke ring", SmokeRing, smokeRingPresets);
const GOD_RAYS = defineEffect("God rays", GodRays, godRaysPresets);

const HEATMAP = defineLogoEffect({
	name: "Heatmap",
	Shader: Heatmap,
	presets: heatmapPresets,
	image: DARK_X_URL,
	xScale: 0.78,
});
const LIQUID_METAL = defineLogoEffect({
	name: "Liquid metal",
	Shader: LiquidMetal,
	presets: liquidMetalPresets,
	xScale: 0.97,
});
const GEM_SMOKE = defineLogoEffect({
	name: "Gem smoke",
	Shader: GemSmoke,
	presets: gemSmokePresets,
	xScale: 1.03,
});
const WATER = defineLogoEffect({
	name: "Water",
	Shader: Water,
	presets: waterPresets,
	xScale: 0.73,
});

/** No colour at all, so the disc's own surface shows behind the X in either theme. */
const TRANSPARENT = "#00000000";

/** How strongly Heatmap glows, inside and around the X, and how fast the heat moves. */
type HeatTone = { innerGlow: number; outerGlow: number; speed: number };

/** The strongest of the three calm tones, about half of the preset's glow (0.5) and speed (1). */
const SOFT: HeatTone = { innerGlow: 0.3, outerGlow: 0.25, speed: 0.7 };

/** Calmer: the glow hardly leaves the X. */
const SOFTER: HeatTone = { innerGlow: 0.2, outerGlow: 0.15, speed: 0.5 };

/** The calmest: almost no glow, the heat a slow shift of colour along the X. */
const FAINT: HeatTone = { innerGlow: 0.12, outerGlow: 0.08, speed: 0.4 };

/** One look for Heatmap: its colours, coolest first, as a shader reads colours and not CSS tokens. */
type HeatRamp = HeatTone & { name: string; colors: string[] };

/** Our colours on a dark page, the hottest stopping short of white so the X never flares. */
const DARK_RAMPS: HeatRamp[] = [
	{
		...SOFT,
		name: "Soft",
		colors: ["#1a2864", "#2a3a8a", "#3f4fb0", "#5e6ad2", "#7f86e0", "#a9abec"],
	},
	{
		...SOFTER,
		name: "Softer",
		colors: ["#1a2864", "#263478", "#34459b", "#4a58bf", "#5e6ad2", "#8388e2"],
	},
	{
		...FAINT,
		name: "Faint",
		colors: ["#181f44", "#20295c", "#2b3678", "#39468f", "#4a58bf", "#5e6ad2"],
	},
	{
		...SOFTER,
		name: "Ink",
		colors: ["#202020", "#333333", "#4d4d4d", "#6e6e6e", "#909090", "#b5b5b5"],
	},
];

/** The same on a light page, the other way round: the hottest part of the X is the darkest. */
const LIGHT_RAMPS: HeatRamp[] = [
	{
		...SOFT,
		name: "Soft",
		colors: ["#e9e8fa", "#d2d1f4", "#b2b1ee", "#8d92e2", "#6d78d5", "#4f5cbf"],
	},
	{
		...SOFTER,
		name: "Softer",
		colors: ["#eeedfb", "#dfdef7", "#c8c8f1", "#aeaeea", "#9097e0", "#6d78d5"],
	},
	{
		...FAINT,
		name: "Faint",
		colors: ["#f2f1fc", "#e7e6f9", "#dad9f5", "#c8c8f1", "#b2b1ee", "#9097e0"],
	},
	{
		...SOFTER,
		name: "Ink",
		colors: ["#f0f0f0", "#e0e0e0", "#c8c8c8", "#a8a8a8", "#858585", "#5f5f5f"],
	},
];

/** Heatmap's default motion in each of these looks, on the disc's own surface. */
function defineOurHeatmap(ramps: HeatRamp[]): Effect {
	return defineLogoEffect({
		name: "Heatmap in our colours",
		Shader: Heatmap,
		presets: heatmapPresets.slice(0, 1).flatMap((preset) =>
			ramps.map((ramp) => ({
				name: ramp.name,
				params: {
					...preset.params,
					colorBack: TRANSPARENT,
					colors: ramp.colors,
					innerGlow: ramp.innerGlow,
					outerGlow: ramp.outerGlow,
					speed: ramp.speed,
				},
			})),
		),
		image: DARK_X_URL,
		xScale: 0.78,
	});
}

const OUR_HEATMAP_DARK = defineOurHeatmap(DARK_RAMPS);
const OUR_HEATMAP_LIGHT = defineOurHeatmap(LIGHT_RAMPS);

/** Our Heatmap for the toolbar's theme; "system" draws the dark one. */
function ourHeatmapFor(theme: unknown): Effect {
	if (theme === "light") return OUR_HEATMAP_LIGHT;
	return OUR_HEATMAP_DARK;
}

/**
 * One look for the X: its two flat colours, as a shader reads colours and not CSS tokens, and the
 * disc behind it, in CSS, so it follows the theme; none leaves the disc's plain surface.
 */
type WaterLook = { name: string; colorBack: string; colorFront: string; backdrop?: string };

/** `--accent` mixed into the disc's surface: 14% of it, the X still the strongest thing there. */
const SOFT_BACKDROP = "color-mix(in srgb, var(--accent) 14%, var(--canvas-elevated))";

/** 30% of `--accent` in the disc's surface, a clearly indigo disc. */
const STRONG_BACKDROP = "color-mix(in srgb, var(--accent) 30%, var(--canvas-elevated))";

/** The disc all `--accent`, which the indigo X would vanish on, so its X is pale. */
const SOLID_BACKDROP = "var(--accent)";

/** Indigo and tint on a dark page, on each background. */
const DARK_WATER: WaterLook[] = [
	{ name: "Plain", colorBack: "#5e6ad2", colorFront: "#d0cff5" },
	{ name: "Soft indigo", colorBack: "#5e6ad2", colorFront: "#d0cff5", backdrop: SOFT_BACKDROP },
	{ name: "Strong indigo", colorBack: "#979aee", colorFront: "#d0cff5", backdrop: STRONG_BACKDROP },
	{ name: "Solid indigo", colorBack: "#d0cff5", colorFront: "#ffffff", backdrop: SOLID_BACKDROP },
];

/** Indigo and tint on a light page, on each background. */
const LIGHT_WATER: WaterLook[] = [
	{ name: "Plain", colorBack: "#6d78d5", colorFront: "#22347f" },
	{ name: "Soft indigo", colorBack: "#6d78d5", colorFront: "#22347f", backdrop: SOFT_BACKDROP },
	{ name: "Strong indigo", colorBack: "#4f5cbf", colorFront: "#22347f", backdrop: STRONG_BACKDROP },
	{ name: "Solid indigo", colorBack: "#d0cff5", colorFront: "#ffffff", backdrop: SOLID_BACKDROP },
];

/** Perlin noise's Nintendo Water, its motion and shapes as they are, in each of these looks. */
function defineOurWater(looks: WaterLook[]): Effect {
	return defineEffect(
		"Nintendo Water in our colours",
		PerlinNoise,
		perlinNoisePresets
			.filter((preset) => preset.name === "Nintendo Water")
			.flatMap((preset) =>
				looks.map((look) => ({
					name: look.name,
					backdrop: look.backdrop,
					params: { ...preset.params, colorBack: look.colorBack, colorFront: look.colorFront },
				})),
			),
	);
}

const OUR_WATER_DARK = defineOurWater(DARK_WATER);
const OUR_WATER_LIGHT = defineOurWater(LIGHT_WATER);

/** Our Nintendo Water for the toolbar's theme; "system" draws the dark one. */
function ourWaterFor(theme: unknown): Effect {
	if (theme === "light") return OUR_WATER_LIGHT;
	return OUR_WATER_DARK;
}

/** The circle, by size, as the call draws it. */
const circle = cva(
	"relative grid shrink-0 place-items-center overflow-hidden rounded-full border border-hairline bg-canvas-elevated",
	{ variants: { size: { large: "size-32", small: "size-10" } } },
);

/** The X laid on top of an effect, by the disc's size. */
const mark = cva("relative", { variants: { size: { large: "h-9", small: "h-3" } } });

/** A disc's size. */
type Size = "large" | "small";

/** What is drawn inside the circle: the effect, and the X as asked. */
function Face({ disc, size, x }: { disc: Disc; size: Size; x: XStyle }) {
	if (disc.drawsX || x === "none") return disc.render();
	if (x === "filled")
		return (
			<span className="absolute inset-0" style={X_MASK}>
				{disc.render()}
			</span>
		);
	return (
		<>
			{disc.render()}
			<Mark className={mark({ size })} />
		</>
	);
}

/** One preset inside the circle, at one size. */
function Circle({ disc, size, x }: { disc: Disc; size: Size; x: XStyle }) {
	return (
		<span className={circle({ size })} style={{ backgroundColor: disc.backdrop }}>
			<Face disc={disc} size={size} x={x} />
		</span>
	);
}

/** Samples in rows, left to right whatever the page's language, as the names are the package's. */
function Sheet({ children }: { children: ReactNode }) {
	return (
		<div dir="ltr" className="flex flex-wrap items-start justify-center gap-x-14 gap-y-12 p-12">
			{children}
		</div>
	);
}

/** A sample's name under it. */
function Caption({ children }: { children: ReactNode }) {
	return <figcaption className="text-body-sm text-mute">{children}</figcaption>;
}

/** A preset at both sizes, under its name. */
function Sample({ disc, x }: { disc: Disc; x: XStyle }) {
	return (
		<figure className="flex flex-col items-center gap-3">
			<div className="flex items-center gap-4">
				<Circle disc={disc} size="large" x={x} />
				<Circle disc={disc} size="small" x={x} />
			</div>
			<Caption>{disc.name}</Caption>
		</figure>
	);
}

/** Every preset of an effect. */
function EffectSheet({ effect, x }: { effect: Effect; x: XStyle }) {
	return (
		<Sheet>
			{effect.discs.map((disc) => (
				<Sample key={disc.name} disc={disc} x={x} />
			))}
		</Sheet>
	);
}

/** An effect's first preset at the stage's size, under the effect's name. */
function FirstPreset({ effect, x }: { effect: Effect; x: XStyle }) {
	const first = effect.discs.at(0);
	if (first === undefined) return null;
	return (
		<figure className="flex flex-col items-center gap-3">
			<Circle disc={first} size="large" x={x} />
			<Caption>{effect.name}</Caption>
		</figure>
	);
}

/** Each of these effects by its first preset, one size only, to stay within the canvas limit. */
function Overview({ effects, x }: { effects: Effect[]; x: XStyle }) {
	return (
		<Sheet>
			{effects.map((effect) => (
				<FirstPreset key={effect.name} effect={effect} x={x} />
			))}
		</Sheet>
	);
}

/** What every story here can change: how the X appears. */
type Args = { x: XStyle };

const meta = {
	title: "Call/Orb experiments",
	args: { x: "filled" },
	argTypes: { x: { control: "inline-radio", options: ["filled", "on top", "none"] } },
} satisfies Meta<Args>;

export default meta;

/** A story of this page. */
type Story = StoryObj<Args>;

/** A story of every preset of an effect. */
function storyOf(effect: Effect): Story {
	return { render: ({ x }) => <EffectSheet effect={effect} x={x} /> };
}

/** A story of these effects side by side. */
function overviewOf(effects: Effect[]): Story {
	return { render: ({ x }) => <Overview effects={effects} x={x} /> };
}

/** Nintendo Water in our colours, following the toolbar's theme. */
export const NintendoWaterInOurColours: Story = {
	render: ({ x }, { globals }) => <EffectSheet effect={ourWaterFor(globals.theme)} x={x} />,
};

/** Heatmap in our colours, following the toolbar's theme. */
export const HeatmapInOurColours: Story = {
	render: ({ x }, { globals }) => <EffectSheet effect={ourHeatmapFor(globals.theme)} x={x} />,
};

export const LogoEffects = overviewOf([HEATMAP, LIQUID_METAL, GEM_SMOKE, WATER]);

export const OverviewOne = overviewOf([
	MESH_GRADIENT,
	DITHERING,
	GRAIN_GRADIENT,
	DOT_ORBIT,
	WARP,
	SPIRAL,
	SWIRL,
	NEURO_NOISE,
]);

export const OverviewTwo = overviewOf([
	PERLIN_NOISE,
	SIMPLEX_NOISE,
	VORONOI,
	PULSING_BORDER,
	METABALLS,
	COLOR_PANELS,
	SMOKE_RING,
	GOD_RAYS,
]);

export const HeatmapPresets = storyOf(HEATMAP);
export const LiquidMetalPresets = storyOf(LIQUID_METAL);
export const GemSmokePresets = storyOf(GEM_SMOKE);
export const WaterPresets = storyOf(WATER);

export const MeshGradientPresets = storyOf(MESH_GRADIENT);
export const DitheringPresets = storyOf(DITHERING);
export const GrainGradientPresets = storyOf(GRAIN_GRADIENT);
export const DotOrbitPresets = storyOf(DOT_ORBIT);
export const WarpPresets = storyOf(WARP);
export const SpiralPresets = storyOf(SPIRAL);
export const SwirlPresets = storyOf(SWIRL);
export const NeuroNoisePresets = storyOf(NEURO_NOISE);
export const PerlinNoisePresets = storyOf(PERLIN_NOISE);
export const SimplexNoisePresets = storyOf(SIMPLEX_NOISE);
export const VoronoiPresets = storyOf(VORONOI);
export const PulsingBorderPresets = storyOf(PULSING_BORDER);
export const MetaballsPresets = storyOf(METABALLS);
export const ColorPanelsPresets = storyOf(COLOR_PANELS);
export const SmokeRingPresets = storyOf(SMOKE_RING);
export const GodRaysPresets = storyOf(GOD_RAYS);

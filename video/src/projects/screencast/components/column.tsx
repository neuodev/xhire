import { interpolate } from "remotion";
import { Camera } from "@/projects/screencast/components/camera";
import { Pattern } from "@/projects/screencast/components/pattern";
import { Title } from "@/projects/screencast/components/title";
import type { Lang } from "@/projects/screencast/language";
import { FOCUS_MARGIN, LOCKUP_BY_LANG, MARGIN, RECEDE } from "@/projects/screencast/layout";
import { ArabicLogo, Logo } from "@/shared/brand";

/** The column's language, title, camera file, presenter's name, and how far into a focus. */
type ColumnProps = { lang: Lang; title: string; camera: string; name: string; focus: number };

/**
 * The column beside the stage: as wide as the frame leaves and as tall as the stage, all on
 * one centre line. The lockup at its top, the camera and the name at its bottom, and between
 * them the episode's title on the pattern of marks. When the screen or the camera takes the
 * stage, the camera block leaves and the title's pattern takes its room. As the margins
 * tighten, the column pads itself by the difference, so its lockup stays where it was.
 *   regular: lockup 32 to 80, pattern 112 to 700, circle 732 to 984, name 1008 to 1048
 *   focus 1: margins 16 + padding 16 → lockup 32 to 80, pattern 112 to 1048
 */
export function Column({ lang, title, camera, name, focus }: ColumnProps) {
	return (
		<div
			style={{
				flex: 1,
				minWidth: 0,
				display: "flex",
				flexDirection: "column",
				paddingBlock: (MARGIN - FOCUS_MARGIN) * focus,
			}}
		>
			<Lockup lang={lang} />
			<Middle
				lang={lang}
				title={title}
			/>
			<Presenter
				lang={lang}
				camera={camera}
				name={name}
				gone={focus}
			/>
		</div>
	);
}

/**
 * The language's lockup, centred across the column with a margin under it: "Xhire" in
 * English, the mark beside "إكس هاير" in Arabic. Neither is mirrored.
 */
function Lockup({ lang }: { lang: Lang }) {
	const style = { alignSelf: "center", marginBottom: MARGIN };
	if (lang === "ar") {
		return (
			<ArabicLogo
				height={LOCKUP_BY_LANG.ar}
				style={style}
			/>
		);
	}
	return (
		<Logo
			height={LOCKUP_BY_LANG.en}
			style={style}
		/>
	);
}

/**
 * The column's middle: all the height the lockup and the camera leave, the pattern filling it
 * and the title centred on it.
 */
function Middle({ lang, title }: { lang: Lang; title: string }) {
	return (
		<div
			style={{
				position: "relative",
				flex: 1,
				minHeight: 0,
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
			}}
		>
			<div style={{ position: "absolute", inset: 0 }}>
				<Pattern />
			</div>
			<div style={{ position: "relative" }}>
				<Title
					lang={lang}
					title={title}
				/>
			</div>
		</div>
	);
}

/** The presenter's language, camera file and name, and how far gone the block is. */
type PresenterProps = { lang: Lang; camera: string; name: string; gone: number };

/**
 * The camera circle and the name with the margin above them, leaving as either part takes the
 * stage in two steps, so the circle is never cut. First, over the way's first half, it fades
 * and shrinks whole like a closing Linear modal; then, unseen, its row folds away (a grid row
 * from its full height, 1fr, to none, 0fr) and the title glides down to the new middle.
 * Coming back runs the same steps in reverse: the room opens, then the circle appears in it.
 *   gone 0 → 348 px tall (margin 32 + circle 252 + gap 24 + name 40), opacity 1
 *   gone 0.25 → opacity 0.5, scale 0.98, still 348 px
 *   gone 0.75 → hidden, 174 px;  gone 1 → hidden, 0 px
 */
function Presenter({ lang, camera, name, gone }: PresenterProps) {
	const fade = interpolate(gone, [0, 0.5], [0, 1], { extrapolateRight: "clamp" });
	const fold = interpolate(gone, [0.5, 1], [0, 1], { extrapolateLeft: "clamp" });
	return (
		<div
			style={{
				display: "grid",
				gridTemplateRows: `${1 - fold}fr`,
				opacity: 1 - fade,
				transform: `scale(${1 - RECEDE * fade})`,
			}}
		>
			<div style={{ minHeight: 0, overflow: "hidden", paddingTop: MARGIN }}>
				<Camera
					lang={lang}
					file={camera}
					name={name}
				/>
			</div>
		</div>
	);
}

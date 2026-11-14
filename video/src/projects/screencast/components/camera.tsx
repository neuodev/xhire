import { OffthreadVideo } from "remotion";
import { type Lang, typography } from "@/projects/screencast/language";
import { takeFile } from "@/projects/screencast/timeline";
import { color, radius, ring, space } from "@/shared/theme";

/** The camera recording's file in public/screencast/, the name under it, and its language. */
type CameraProps = { lang: Lang; file: string; name: string };

/**
 * The camera as a circle as wide as the column, with the ring around it, and the presenter's
 * name under it, a small gap between them.
 *   column 252 → circle 252, gap 24, name 40 tall
 */
export function Camera({ lang, file, name }: CameraProps) {
	return (
		<div style={{ display: "flex", flexDirection: "column", gap: space("sm") }}>
			<Circle file={file} />
			<Name
				lang={lang}
				name={name}
			/>
		</div>
	);
}

/**
 * The camera file, filling the circle from its centre: its 1920x1080 frame is scaled to the
 * circle's height and its sides cut. Muted: the file's audio track is silent.
 *   1920x1080 → 448x252, 98 px cut on each side
 */
function Circle({ file }: { file: string }) {
	return (
		<div
			style={{
				width: "100%",
				aspectRatio: 1,
				overflow: "hidden",
				borderRadius: radius("full"),
				boxShadow: ring(),
			}}
		>
			<OffthreadVideo
				src={takeFile(file)}
				muted
				style={{ width: "100%", height: "100%", objectFit: "cover" }}
			/>
		</div>
	);
}

/**
 * The presenter's name in the one grey of secondary text, centred under the circle. A name too
 * long for the column ends in an ellipsis rather than wrapping.
 */
function Name({ lang, name }: { lang: Lang; name: string }) {
	return (
		<div
			style={{
				...typography(lang, "label-sm"),
				color: color("mute"),
				textAlign: "center",
				whiteSpace: "nowrap",
				overflow: "hidden",
				textOverflow: "ellipsis",
			}}
		>
			{name}
		</div>
	);
}

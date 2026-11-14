import { type Lang, typography } from "@/projects/screencast/language";
import { color, space } from "@/shared/theme";

/** The episode's title, and the language it is written in. */
type TitleProps = { lang: Lang; title: string };

/**
 * The episode's title, centred on the column's pattern of marks as a heading over its grid.
 * Long titles wrap onto balanced lines rather than leaving one word alone on the last, a
 * small gap from the column's sides so no line comes near the frame's edge as margins tighten.
 *   "Post your first job" in a 252 px column, 220 for text → "Post your" / "first job"
 */
export function Title({ lang, title }: TitleProps) {
	return (
		<div
			style={{
				...typography(lang, "heading-md"),
				paddingInline: space("xs"),
				color: color("ink"),
				textAlign: "center",
				textWrap: "balance",
			}}
		>
			{title}
		</div>
	);
}

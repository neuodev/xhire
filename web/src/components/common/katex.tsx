"use client";

import "katex/dist/katex.min.css";

import katex from "katex";
import { useEffect, useRef } from "react";

/**
 * LaTeX set by KaTeX, in a sentence or on its own line. Loaded on its own (common/formula.tsx), so
 * KaTeX and its fonts reach only a page showing a formula. One it cannot read shows as written.
 */
export default function Katex({ latex, display }: { latex: string; display: boolean }) {
	const element = useRef<HTMLSpanElement>(null);
	useEffect(() => {
		if (element.current === null) return;
		katex.render(latex, element.current, { displayMode: display, throwOnError: false });
	}, [latex, display]);
	return <span ref={element} dir="ltr" className={display ? "block overflow-x-auto" : undefined} />;
}

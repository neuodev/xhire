"use client";

import dynamic from "next/dynamic";

/**
 * A formula in Markdown (`$$O(n^2)$$`): in a sentence, or `display`ed on its own line. KaTeX
 * comes in a chunk of its own, fetched when the first formula on a page renders.
 */
export const Formula = dynamic(() => import("@/components/common/katex"), { ssr: false });

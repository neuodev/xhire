import type { ReactNode } from "react";

import { Footer } from "@/components/landing/footer";
import { Header } from "@/components/landing/header";

/**
 * The blog's frame, the landing page's: its header and footer around the list or a post, which
 * stay while a page loads. It is all public, so data-public lets session replays show its text.
 */
export default function BlogLayout({ children }: { children: ReactNode }) {
	return (
		<div data-public className="contents">
			<Header />
			{children}
			<Footer />
		</div>
	);
}

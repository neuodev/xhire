import { cx } from "class-variance-authority";

import { assetUrl } from "@/blog/posts";

/**
 * A post's preview image, by its key in xhire-assets, at the 1200×630 shape link previews use
 * (40:21), cropped to fill it. It decorates what its title already says, so its alt is empty;
 * `eager` loads it at once, for the one at the top of a post.
 */
export function Cover({
	image,
	eager = false,
	className,
}: {
	image: string;
	eager?: boolean;
	className?: string;
}) {
	const loading = eager ? "eager" : "lazy";
	return (
		// biome-ignore lint/performance/noImgElement: xhire-assets' images, which next/image does not optimise on Workers.
		<img
			src={assetUrl(image)}
			alt=""
			loading={loading}
			decoding="async"
			className={cx("aspect-[40/21] w-full object-cover", className)}
		/>
	);
}

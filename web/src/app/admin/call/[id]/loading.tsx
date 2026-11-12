/**
 * A test call's page while it loads: the screen the lobby takes over, blank until it opens, rather
 * than the list's shape behind it.
 */
export default function Loading() {
	return <div className="fixed inset-0 z-50 bg-canvas" />;
}

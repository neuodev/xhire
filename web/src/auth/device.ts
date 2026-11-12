/**
 * The browser and system a user agent names, as a session lists them:
 *   "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) … Chrome/131.0 Safari/537.36" → "Chrome on macOS"
 *   "curl/8.5.0"                                                                    → "Unknown on Unknown"
 *   none                                                                            → "Unknown"
 */
export function describeDevice(agent: string | null): string {
	if (agent === null) return "Unknown";
	return `${findBrowser(agent)} on ${findSystem(agent)}`;
}

/** The browser: Edge's and Opera's agents name Chrome too, and Chrome's names Safari, so they go first. */
function findBrowser(agent: string): string {
	if (agent.includes("Edg/")) return "Edge";
	if (agent.includes("OPR/")) return "Opera";
	if (agent.includes("Firefox/")) return "Firefox";
	if (agent.includes("Chrome/")) return "Chrome";
	if (agent.includes("Safari/")) return "Safari";
	return "Unknown";
}

/** The system: Android's agents name Linux too, so it goes first. */
function findSystem(agent: string): string {
	if (agent.includes("Windows")) return "Windows";
	if (agent.includes("Android")) return "Android";
	if (agent.includes("iPhone")) return "iOS";
	if (agent.includes("Mac OS X")) return "macOS";
	if (agent.includes("Linux")) return "Linux";
	return "Unknown";
}

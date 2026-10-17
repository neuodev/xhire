import type { JobForm } from "@/components/jobs/schema";

/**
 * Complete jobs a developer fills a draft with from the command palette, to reach the steps
 * after drafting without typing one out. Skills are names, which filling picks from the
 * catalogue (see fill in jobs/draft); the address is typed text, which saving resolves as it would the
 * recruiter's.
 */

/** A job's fields, its skills as names; no budget, which stays the developer's to set. */
export type SampleJob = Omit<JobForm, "skills" | "budget"> & { skills: string[] };

export const SENIOR_FULL_STACK: SampleJob = {
	role: "Senior Full Stack Engineer",
	description: [
		"We build a hiring platform used by companies across Egypt, and we're looking for a senior engineer to own features end to end, from the database to the screen.",
		"",
		"## What you'll do",
		"",
		"- Design, build and ship features across our Next.js web app and TypeScript services.",
		"- Shape our data model and APIs, and keep them fast and reliable as we grow.",
		"- Review code, mentor engineers, and raise the bar on quality and testing.",
		"- Work closely with product and design, from the first sketch to production.",
		"",
		"## What you bring",
		"",
		"- 5+ years building web applications in production.",
		"- Deep experience with TypeScript, React and Node.js.",
		"- Solid SQL and relational database design.",
		"- Experience running services in the cloud, with containers and CI/CD.",
		"- Clear written and spoken English; Arabic is a plus.",
	].join("\n"),
	seniority: "senior",
	employmentType: "full-time",
	workplace: "hybrid",
	location: { text: "Nasr City, Cairo", picked: null },
	skills: ["TypeScript", "React", "Next.js", "Node.js", "PostgreSQL", "Redis", "Docker"],
};

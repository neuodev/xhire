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

/**
 * Digital Zone's staff role across teams, as LinkedIn listed it; remote, so no address. Staff
 * sits at our `lead` seniority.
 */
export const STAFF_SOFTWARE_ENGINEER: SampleJob = {
	role: "Staff Software Engineer",
	description: [
		"Your mission is to make DigitalZone's architecture hold together as the business multiplies. DZ has grown into several product verticals. With that growth comes drift: forked services, duplicated capabilities, and per-team divergence that quietly raises the cost of every future change. You will architect and deliver solutions that span multiple teams, drive convergence of shared services, and set the technical bar that other engineers work to. This is a multiplier role: your impact is measured by what several teams ship well, not by what you ship alone.",
		"",
		"## What you'll do",
		"",
		"- Architect systems spanning multiple teams, anticipating future use cases and designing to minimise the cost of change rather than optimising for the current sprint.",
		"- Drive convergence of shared services across business units, actively resisting fork-and-diverge, and reducing the drift.",
		"- Set code quality, testing and review standards for your teams, including the conventions that make AI-assisted development safe at speed. Review for maintainability and system fit, not just correctness.",
		"- Lead the difficult investigations: diagnose issues spanning your domain and adjacent ones, and mentor others on systematic debugging rather than solving it for them.",
		"- Own observability for your domain and build a culture of it across teams, using both operational and business metrics to drive stability and performance work.",
		"- Lead secure design reviews and partner with the security function to apply DZ's security strategy across your teams, including how secrets and PII (passport and telecom identifiers) are handled to policy.",
		"- Partner with fraud and risk stakeholders to build controls into your domain, balancing fraud loss and chargeback exposure against customer friction on a payment surface that carries real abuse exposure in different markets.",
		"- Ensure epics and cross-team dependencies are broken down, understood and resolvable without teams waiting on each other, and drive short cycle time.",
		"- Mentor within and beyond your team, facilitate cross-team decisions with genuine buy-in, and decide engineering work for your teams based on strategy, contributing to org-level engineering strategy as it takes shape.",
		"",
		"## What you'll bring",
		"",
		"- 8+ years building and operating production software, with a track record of owning architecture that spans several teams and outliving the org chart it was designed under.",
		"- Deep experience in at least one of DZ's stacks (TypeScript, Go, C#) with the range to reason credibly across all of them, plus solid Postgres and AWS depth.",
		"- Evidence of consolidating forked or duplicated services, or of setting standards that other teams adopted because they were good, not because they were mandated.",
		"- A security and fraud lens applied by default: OWASP fluency, secure design instincts, and an understanding of what abuse looks like on a payments and digital-fulfilment surface.",
		"- Influence without authority: the ability to build relationships across teams, foster healthy disagreement, and guide a group of strong engineers to a decision they'll actually stand behind.",
		"- Judgement about cost and value, including where AI leverage genuinely saves time and where it introduces risk that someone will pay for later.",
		"",
		"## Benefits",
		"",
		"- Immediate, large-scale impact on a high-growth business.",
		"- Top-of-the-market compensation packages.",
		"- Work alongside top regional talent, with team members from Talabat, Careem, Etisalat, and more.",
	].join("\n"),
	seniority: "lead",
	employmentType: "full-time",
	workplace: "remote",
	location: { text: "", picked: null },
	skills: ["TypeScript", "Go", "C#", "PostgreSQL", "AWS", "System design", "Observability"],
};

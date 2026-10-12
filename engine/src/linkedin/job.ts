import type { Seniority } from "@/linkedin/criteria";

/**
 * The job a LinkedIn is read against: what the recruiter wrote, with its skills named in
 * English, the language candidates' profiles are in.
 */
export type JobBrief = {
	role: string | null;
	description: string | null;
	seniority: Seniority | null;
	skills: string[];
};

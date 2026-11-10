import { type ApplicationId, ApplicationIdSchema } from "@xhire/common";

import { db } from "@/db";
import {
	type Analysis,
	AnalysisSchema,
	type CvReport,
	CvReportSchema,
	type GithubReport,
	GithubReportSchema,
	type LinkedinReport,
	LinkedinReportSchema,
	type ReportBySource,
} from "@/schemas/analyses";

/** What candidate analysis found about an application: one row per source it read. */
export class Analyses {
	/**
	 * Saves what analysing one source of an application found, replacing an earlier run of the same
	 * source: analysing again (a new version of the algorithm, say) overwrites, never duplicates.
	 */
	async save(analysis: Analysis): Promise<void> {
		/** The row as D1 keeps it, its report as JSON text. */
		const parsed = AnalysisSchema.parse(analysis);
		const row = { ...parsed, report: JSON.stringify(parsed.report) };

		await db
			.insertInto("analyses")
			.values(row)
			.onConflict((conflict) =>
				conflict.columns(["applicationId", "source"]).doUpdateSet({
					version: row.version,
					report: row.report,
					createdAt: row.createdAt,
				}),
			)
			.execute();
	}

	/**
	 * What analysis found about the application, in one query: a row per source it read, so none before
	 * it ran, and a source it has not reached is simply not there.
	 *
	 *   the CV and LinkedIn read, GitHub not yet → [{ source: "cv", … }, { source: "linkedin", … }]
	 */
	async ofApplication(applicationId: ApplicationId): Promise<Analysis[]> {
		const rows = await db
			.selectFrom("analyses")
			.selectAll()
			.where("applicationId", "=", ApplicationIdSchema.parse(applicationId))
			.execute();
		return rows.map((row) => AnalysisSchema.parse({ ...row, report: JSON.parse(row.report) }));
	}

	/** What analysing the CV found, read alone; null before the CV was analysed. */
	async cvReport(applicationId: ApplicationId): Promise<CvReport | null> {
		const json = await this.readReportJson({ applicationId, source: "cv" });
		if (json === null) return null;
		return CvReportSchema.parse(json);
	}

	/** What analysing the LinkedIn found, read alone; null before the LinkedIn was analysed. */
	async linkedinReport(applicationId: ApplicationId): Promise<LinkedinReport | null> {
		const json = await this.readReportJson({ applicationId, source: "linkedin" });
		if (json === null) return null;
		return LinkedinReportSchema.parse(json);
	}

	/** What analysing the GitHub found, read alone; null before the GitHub was analysed. */
	async githubReport(applicationId: ApplicationId): Promise<GithubReport | null> {
		const json = await this.readReportJson({ applicationId, source: "github" });
		if (json === null) return null;
		return GithubReportSchema.parse(json);
	}

	/**
	 * Every source's report, in one query, each under its source; null for a source not analysed yet.
	 *
	 *   a CV and a GitHub analysed → { cv: report, linkedin: null, github: report }
	 */
	async reportBySource(applicationId: ApplicationId): Promise<ReportBySource> {
		const analyses = await this.ofApplication(applicationId);
		const cv = analyses.find(({ source }) => source === "cv");
		const linkedin = analyses.find(({ source }) => source === "linkedin");
		const github = analyses.find(({ source }) => source === "github");
		return {
			cv: cv?.source === "cv" ? cv.report : null,
			linkedin: linkedin?.source === "linkedin" ? linkedin.report : null,
			github: github?.source === "github" ? github.report : null,
		};
	}

	/**
	 * One source's report as D1 keeps it, parsed from its JSON text but not yet checked against the
	 * source's schema; null when that source has no row.
	 */
	private async readReportJson({
		applicationId,
		source,
	}: {
		applicationId: ApplicationId;
		source: Analysis["source"];
	}): Promise<unknown> {
		const row = await db
			.selectFrom("analyses")
			.select("report")
			.where("applicationId", "=", ApplicationIdSchema.parse(applicationId))
			.where("source", "=", source)
			.executeTakeFirst();
		if (row === undefined) return null;
		return JSON.parse(row.report);
	}
}

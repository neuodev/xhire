# How Xhire reads a LinkedIn profile

Screening is the first stage of every application on Xhire. We read three sources: the
candidate's CV, their LinkedIn and, for engineering roles, their GitHub. The CV comes first:
its claims are what LinkedIn and GitHub are checked against. This page covers
LinkedIn.

Version 1, October 2026.

## Why LinkedIn

A CV is written for each application. A LinkedIn profile is not: the candidate keeps one
profile for every employer who looks. That makes it a stable reference point. We use it
to check that the career a candidate describes holds together, not to replace what they
tell us.

LinkedIn is never the only source of a decision: its score is one input to screening,
next to the CV and GitHub. Some engineers keep a thin LinkedIn and do their best work on
GitHub, so for engineering roles with a GitHub to read, LinkedIn counts for less.

## What we read

We read only what is public, and only for candidates who gave us their LinkedIn when
they applied.

- **The profile:** headline, about, experience with dates, education, skills,
  certifications, received recommendations, photo, and the date the account was created.
- **Their posts:** up to 20 from the last 12 months. That covers their own posts and
  posts they shared with their own commentary; a plain repost says nothing about them.
- **Their comments:** up to 20 from the last 12 months, each with the post it answers.

We do not read reactions (likes and the like): one click tells us little about a person.
Nor connections, messages or anything behind a login.

The candidate's current company and location are not scored yet; we may weigh them later.

## Three steps

1. **Facts.** Our own code measures what can be measured: tenure at each employer, gaps
   between roles, how old the account is, which sections are filled in, how active they
   are. No model is involved. The same profile always gives the same facts.
2. **Judgements.** What needs reading, such as how relevant an experience is or how
   clear an accomplishment is, goes to Clef, Cloudflare's decision model. Clef does not
   write text. It reads the profile with the job next to it and picks, from options we
   describe, the one that fits, with a probability for every option.
3. **Score and flags.** The facts and judgements combine into a score out of 100, plus
   red flags for the recruiter to look at.

## The scorecard

Six criteria, each worth its weight in points; the weights add up to 100. A candidate
earns a share of each criterion's points, from none (0%) to all (100%), always against
the job they applied to: one profile can earn all 35 relevance points for one job and 10
for another. The LinkedIn score is the points they earn.

| Criterion | Weight | Measured by |
| --- | --- | --- |
| Experience relevance | 35 | Clef |
| Clarity of accomplishments | 20 | Clef |
| Job history stability | 15 | Code |
| Profile completeness | 10 | Code |
| Recommendations | 10 | Clef and code |
| Expertise in activity | 10 | Clef |

Experience relevance weighs most because it is the closest thing on a profile to "can
they do this job".

### What Clef judges

For each criterion, we describe a spectrum of options, from worst to best, and Clef
picks the one that fits the candidate. We map each option to a share of the points.
Clef never sees the shares: it judges the descriptions, not the numbers. The shares do
not have to be evenly spaced, and each criterion has as many options as it needs.

The options are also how we explain a score. The recruiter does not see "25%"; they see
what we found (*Duties*: what they were responsible for, not what came of it) and how
much it weighs. Keeping findings apart from weights also leaves room for recruiters to
set their own weights one day.

**Experience relevance**

- *Unrelated* (0%): no role close to this one.
- *Transferable* (25%): another field, with skills that carry over.
- *Adjacent* (50%): a neighbouring role in the same field, such as QA for a backend job.
- *Same role, more junior* (75%): this role, below the job's seniority.
- *Same role* (100%): this role, at the job's seniority or above.

**Clarity of accomplishments**

- *Titles only* (0%): roles with no description.
- *Duties* (25%): what they were responsible for, not what came of it.
- *Some outcomes* (60%): results in a few roles, loosely stated.
- *Measured outcomes* (100%): concrete results, with numbers or scale, across roles.

**Expertise in activity**

- *Off-field* (0%): nothing about their field.
- *Surface* (25%): reshares and congratulations, little of their own.
- *Engaged* (60%): discusses the field with views of their own.
- *Expert* (100%): explains and teaches; shows depth others learn from.

Clef gives a probability for every option, so the share is the probability-weighted
average and can land between two options. Clef is 60% sure of *Same role, more junior*
and 40% sure of *Same role*: 0.6 × 75% + 0.4 × 100% = **85%**.

### Job history stability

We count months at each employer. Consecutive positions at the same company are one
stint: a promotion is not a job change. Internships, freelance work and volunteering
are left out when the profile labels them.

A current job counts only once it reaches 12 months, so that someone who just started a
new job is not marked down for it. The share comes from the median stint:

| Median months per employer | Share of the 15 points |
| --- | --- |
| Under 9 | 0% |
| 9 to 14 | 25% |
| 15 to 23 | 50% |
| 24 to 35 | 75% |
| 36 or more | 100% |

Examples:

- Employer A for 36 months, B for 10, C for 80 (current). The median of 10, 36 and 80 is
  36: **100%**, all 15 points.
- Four employers, 8 months each. The median is 8: **0%**, and the job-hopping flag
  below.
- One employer in total, or under 2 years of experience: **skipped**. A short career is
  not an unstable one.

### Profile completeness

Six things we check: a photo, a headline, an about section, a description on the
current or latest role, education, and at least 5 skills. The share is the part of them
present:

- All 6: **100%**, all 10 points.
- 4 of 6: **67%**, 6.7 points.
- 3 of 6: **50%**, 5 points.
- None: **0%**.

### Recommendations

A recommendation counts for as much as its writer knew the candidate's work. LinkedIn
records the relationship, but not in the data we receive, so Clef picks it from the
options below, reading the text, the writer's headline and the candidate's timeline.
Most recommendations say it outright: "I managed Ahmed at Vodafone".

| The writer | Counts for up to |
| --- | --- |
| Managed the candidate directly | 100% |
| Was more senior, without managing them | 80% |
| Was their client | 70% |
| Worked with them on the same team | 60% |
| Was managed by the candidate | 60%, or 100% when the job is lead or principal |
| Taught or mentored them | 40% |
| Knew them outside work, or we cannot tell | 20% |

Someone the candidate managed says little about their hands-on work and a lot about how
they lead, so they count in full only for leadership roles.

Clef also picks the recommendation's quality:

- *Generic* (20%): praise anyone could get.
- *Specific* (60%): names what the candidate did and how.
- *Relevant* (100%): specific, about work that matters for this job.

A recommendation is worth its quality times its cap: a manager's *Specific* one is
60% × 100% = **60%**; a classmate's *Relevant* one, 100% × 20% = **20%**. Both answers
are probability-weighted like any other: 70% sure of a manager and 30% of a teammate
caps it at 0.7 × 100% + 0.3 × 60% = **88%**.

Several recommendations add up, each worth less than the one before. Each one, best
first, closes its worth of the gap left between the share earned and 100%:

- Two teammates' *Relevant* ones, worth 60% each. The first brings the share to **60%**,
  leaving 40%; the second closes 60% of that 40%, which is 24%: **84%**.
- A manager's *Relevant* one, worth 100%: **100%** at once. The share never passes 100%.

### Criteria we skip instead of scoring low

Missing information is not bad information. Criteria are skipped when there is nothing to
read, and their points leave the total instead of counting as none earned:

- **Experience relevance and accomplishments**, when the profile lists no experience. Such
  a profile has at most 30 points available, so it gets no score.
- **Recommendations**, when the candidate has none. Few profiles in our region carry
  recommendations, and penalising that would penalise the region.
- **Expertise in activity**, when the candidate has not posted or commented in 12 months.
  Many strong people never post.

## Adding up the score

Each criterion earns its share of its weight in points. With every criterion read, the
points add up to the score out of 100.

When criteria are skipped, fewer than 100 points are on the table, so we scale the
points earned back up to 100: the score is the points earned out of the points
available. Example, with recommendations and activity skipped, so 80 points available:

| Criterion | Weight | Share earned | Points |
| --- | --- | --- | --- |
| Experience relevance | 35 | 80% | 28 |
| Clarity of accomplishments | 20 | 50% | 10 |
| Job history stability | 15 | 100% | 15 |
| Profile completeness | 10 | 67% | 6.7 |
| Total | 80 | | 59.7 |

59.7 out of 80 is 74.6%, shown as **75**.

When fewer than 50 points are available, we do not give a score. We report **not enough
signal** instead, and screening leans on the CV and GitHub: a profile with only a name
and a headline cannot be fairly scored, high or low. The same goes when there is no
LinkedIn, or it is private or cannot be read: never a low score, never a red flag.

## Red flags

A red flag is a finding against the candidate, and it weighs in their evaluation: once
screening has gathered the CV, LinkedIn and GitHub, the evaluation phase weighs every flag
from the three sources next to their scores.

- **New profile for an experienced role.** The account is under 6 months old and the job
  is mid-level or above.
- **Frequent job changes.** Three or more stints under 12 months in the last 5 years.
- **Unexplained gap.** More than 6 months between two roles, with no education or other
  role covering it. We show the dates; the reason may well be a good one.
- **Silent profile.** No posts, no comments in 12 months and no recommendations.
- **Low-effort photo.** No photo, or one Clef judges unprofessional: face not visible,
  heavily cropped from a group, a busy background.
- **Experience mismatch.** The experience on LinkedIn differs by more than a year from
  the years of experience the candidate gave us.

Since the CV is read first, we also compare the two timelines: roles, employers and dates
that appear in one but not the other.

## Rules we hold ourselves to

- **The same rules for everyone.** Every candidate for a job gets the same questions,
  options and weights. A change to this algorithm gets a new version, and every result
  records the version that produced it.
- **Context matters.** Every judgement is made against the job: its role, seniority,
  skills and description. A designer is not judged by an engineer's measures.
- **Every decision can be explained.** For each candidate we keep the data we read, the
  facts we measured, every option Clef weighed with its probability, and the flags with
  the facts behind them. A recruiter can always see why a candidate scored what they did.

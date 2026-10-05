# Data

Open datasets we seed the database from. Each is copied as published and turned into a
migration by a script in `../scripts/`; rerun the script after updating a file.

| Folder    | What                                                                 | Source                                                                                     | License                                                     | Script               |
| --------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------- | -------------------- |
| `egypt/`  | Egypt's 27 governorates and 410 districts, in Arabic and English     | [useswype/egypt-geo-data](https://github.com/useswype/egypt-geo-data) at `10feac7`          | MIT, © 2026 Swype Technologies Holding B.V. contributors    | `pnpm db egypt` |
| `skills/` | 3,333 tech skills with their aliases, types and related skills       | [MIND-TechAI/MIND-tech-ontology](https://github.com/MIND-TechAI/MIND-tech-ontology) at `2367527` | MIT, © 2025 or-mihai-or-gheorghe                            | `pnpm db skills` |

`skills/curated.json` is ours: it fixes how skills are written, adds ones MIND lacks, and links
each to a public image of its logo, from [Simple Icons](https://simpleicons.org) (CC0) or
[Devicon](https://devicon.dev) (MIT), loaded from their CDNs.

# GrinderWiki

English | [简体中文](README.zh-CN.md)

**GrinderWiki** is the open-source codebase, site configuration, multi-language localization, and AI-assisted research pipeline behind **[Grinder Wiki (grinderwiki.com)](https://grinderwiki.com)** — an independent, source-cited coffee grinder specifications and comparison website.

Under the hood, the repository runs on **Wiki Forge**, a reusable static catalog engine built to launch fast, neutral, spec-driven product databases for any hardware category from a single configuration bundle.

- **Live Website:** <https://grinderwiki.com> (available in English, German, French, Spanish, Japanese, and Simplified Chinese)
- **Open Data Downloads (CSV & JSON):** <https://grinderwiki.com/data/> · [GitHub Dataset](https://github.com/evepupil/coffee-grinder-specs) · [Hugging Face Dataset](https://huggingface.co/datasets/evepupil/coffee-grinder-specs) · [Kaggle Dataset](https://www.kaggle.com/datasets/yeton92479/coffee-grinder-specs)
- **Interactive Explorer & Data Study:** [Hugging Face Space (Coffee Grinder Finder)](https://huggingface.co/spaces/evepupil/coffee-grinder-finder) · [Kaggle 2026 EDA Notebook](https://www.kaggle.com/code/yeton92479/coffee-grinder-specs-2026-eda)
- **LLM & Agent Indexes:** [`llms.txt`](https://grinderwiki.com/llms.txt) · [`llms-full.txt`](https://grinderwiki.com/llms-full.txt)
- **Methodology & Sources:** <https://grinderwiki.com/about/>

<p align="center">
  <img src="docs/images/home.png" alt="Grinder Wiki home catalog view" width="100%" />
</p>

## Why Grinder Wiki

Most hardware comparison sites mix scraped specs with affiliate links, subjective scores, or unverified numbers copied across blogs. Grinder Wiki focuses strictly on verifiable hardware facts:

- **Every spec links to its source:** Each measurement stores its original webpage URL, source category (manufacturer product page, official store, or PDF manual first; major retailers or press releases only when the manufacturer omits a detail), and check date.
- **Explicit missing-data labels:** Unlisted specs are never guessed. Pages distinguish between `Not published`, `Sources disagree` (kept off the table until resolved), and `Not applicable` (such as motor wattage on manual grinders).
- **Zero affiliate links or ratings:** Only manufacturers' own US list prices (with check dates) appear alongside physical specifications.

## Live Site Features

- **Multi-facet filtering & sorting:** Filter by drive type (electric vs. manual), burr shape (flat vs. conical), burr diameter, adjustment mechanism, weight, built-in scale, brand, brand country, and availability. Switch seamlessly between card grid and customizable comparison table views with URL-persisted state.
- **Side-by-side comparison:** Compare up to 4 grinders with automatic key-difference summaries, better-value highlights, and an **Only show differences** toggle.
- **Derived benchmarks & discovery:** Category superlative badges (`Lightest`, `Largest burrs`), peer percentile position bars, similar grinder recommendations, 11 single-metric rankings, parameter glossary pages with distribution charts, and brand-country indexes.
- **6-language localization & unit adaptation:** Live across `en`, `de`, `fr`, `es`, `ja`, and `zh`, automatically formatting US imperial + metric pairs on English pages and metric units elsewhere, with full `hreflang` metadata.
- **Built for search engines & AI retrieval:** Pre-rendered static HTML, generated Open Graph share cards, JSON-LD structured data, per-model `.json` and `.md` endpoints (`/specs/<slug>.json`, `/specs/<slug>.md`), `llms.txt`, `llms-full.txt`, and Cloudflare Workers static deployment with IndexNow notifications.

<p align="center">
  <img src="docs/images/compare.png" alt="Side-by-side coffee grinder comparison on Grinder Wiki" width="49%" />
  <img src="docs/images/product.png" alt="Grinder Wiki product specification page" width="49%" />
</p>

## Open Dataset (No Setup Required)

If you only want the coffee grinder specification data for spreadsheets, research, or AI applications, you do not need to clone or run this repository — download the latest files directly from **[grinderwiki.com/data](https://grinderwiki.com/data/)** or grab a versioned snapshot archive from **[GitHub Releases](https://github.com/evepupil/GrinderWiki/releases/latest)**:

- **Archive Bundle (`grinders-dataset.zip` & `SHA256SUMS.txt`)**: Versioned ZIP snapshot of all five public files below with SHA-256 checksums on [GitHub Releases](https://github.com/evepupil/GrinderWiki/releases/latest).
- **Specs (`grinders.csv`)**: One row per grinder, one column per specification in metric units, with explicit `not_published` and `disputed` columns.
- **Sources (`grinders-sources.csv`)**: One row per cited value with source URL, source category, and verification date.
- **Full Bundle (`grinders.json`)**: Complete parameter schema, unit definitions, products, values, and citations in one JSON file.
- **Plain-Text Catalog (`llms-full.txt` & `llms.txt`)**: Concise AI catalog index and complete catalog formatted in Markdown for single-pass LLM context loading.

Data is free to use with attribution — please credit **Grinder Wiki** and link back to the corresponding grinder page.

## Repository Structure (`Wiki Forge`)

This repository contains both the **Wiki Forge** template engine and the **Grinder Wiki** site pack:

- `apps/site/` — Next.js static-export frontend, multi-language routing, client-side filtering/comparison, and post-build SEO/GEO asset generation (`sitemap.xml`, `robots.txt`, `llms.txt`, CSV/JSON datasets, OG share images).
- `apps/cli/` — Local CLI (`pnpm wiki`) for data validation, SQLite ingestion, backup, translation dispatch/review, export, release checks, and Cloudflare Workers deployment.
- `packages/catalog/` — Category schema validation, unit formatting, filtering, sorting, ranking, similarity, and URL state logic.
- `packages/storage/` — Local SQLite storage, binary image management, migrations, and database backups.
- `packages/build/` — Site bundle compiler, thumbnail/WebP image exporter, release health checks, smoke tests, and IndexNow client.
- `sites/grinders/` — **Grinder Wiki** site pack (parameter schema, display rules, brand SVGs, 6-language UI/value translations, and site roadmap/logs).
- `sites/example/` — **Knife Index** sample site pack and demo data used automatically when running locally without a private database.
- `.claude/skills/` — AI agent workflows (`wiki-collect` and `wiki-translate`) for parallel spec gathering, cross-model review, and multi-language translation.
- `docs/` — Architecture, requirements, UI specification, research notes, and module design documentation.

> **Note on local databases:** The production grinder SQLite database (`sites/grinders/catalog.sqlite`) and raw research archives (`sites/*/inbox/`) are kept local and excluded from Git. Cloning this repo automatically builds from the included `sites/example/` sample catalog so you can preview and develop immediately.

## Local Development

Requires **Node.js >= 24** and **pnpm >= 10** (tested on Windows):

```powershell
pnpm install --frozen-lockfile
pnpm check                           # Format check, ESLint, TypeScript strict check, unit tests, and static build
pnpm --filter @wiki-forge/site dev   # Start local preview (auto-seeds from sites/example on first run)
```

Common CLI workflows:

```powershell
pnpm wiki export --site <site>                  # Export SQLite catalog and optimized images to apps/site
pnpm wiki check  --site <site> --dir <inbox>    # Validate incoming product specs without modifying SQLite
pnpm wiki ingest --site <site> --dir <inbox>    # Validate and write products into SQLite
pnpm wiki backup --site <site>                  # Create a SQLite database backup
pnpm wiki translate gaps --site <site> --locale all
pnpm wiki deploy --site <site> --dry-run                       # Run full release checks without uploading
pnpm wiki release-data --site <site> [--dry-run] [--tag <tag>] # Package dataset & AI index files to GitHub Releases
```

## License & Attribution

- **Source Code:** Licensed under the [MIT License](LICENSE).
- **Product Names, Specs & Images:** Product names, trademarks, and official product images belong to their respective manufacturers and are shown strictly for factual hardware reference. To request a correction or image removal, contact `hello@grinderwiki.com`.

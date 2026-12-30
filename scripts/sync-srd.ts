import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseChapterMarkdown, parseSidebar } from "../src/parser/markdown-parser";
import { buildSearchIndex } from "../src/search/search-engine";
import { SYSTEM_ID, type ChapterRecord, type SectionRecord, type SrdBundle } from "../src/types";

const SOURCE_REPO = "raleel/brpugesrd";
const DEFAULT_BRANCH = "main";
const ATTRIBUTION =
  "Based on Basic Roleplaying: Universal Game Engine, Written by Jason Durall and Steve Perrin, published by Chaosium Inc., Copyright © 2024 by Chaosium Inc. Based on Basic Roleplaying created by Steve Perrin, Steve Henderson, Warren James, Greg Stafford, Sandy Petersen, Ray Turney, and Lynn Willis.";

function githubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "brp-uge-srd-mcp-sync"
  };
  const token = process.env.GITHUB_TOKEN;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function fetchText(url: string): Promise<string> {
  const response = await fetch(url, { headers: githubHeaders() });
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: ${response.status} ${response.statusText}`);
  }
  return response.text();
}

async function fetchHeadCommitSha(): Promise<string> {
  const url = `https://api.github.com/repos/${SOURCE_REPO}/commits/${DEFAULT_BRANCH}`;
  const response = await fetch(url, { headers: githubHeaders() });
  if (!response.ok) {
    throw new Error(`Failed to fetch commit SHA from ${url}: ${response.status} ${response.statusText}`);
  }
  const data = (await response.json()) as { sha?: string };
  if (!data.sha) {
    throw new Error("GitHub API response did not include commit sha");
  }
  return data.sha;
}

function normalizeLogoUrls(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\((?:\.\.\/)*_media\/BRP-UGE-Logo\.png\)/g, "(https://brpugesrd.xyz/_media/BRP-UGE-Logo.png)");
}

function normalizeLicense(text: string): string {
  return normalizeLogoUrls(text).trim();
}

async function main(): Promise<void> {
  const force = process.argv.includes("--force");
  console.log(`Syncing English SRD from ${SOURCE_REPO} (${DEFAULT_BRANCH})...`);
  const sourceCommit = await fetchHeadCommitSha();

  const generatedDir = path.resolve("src/generated");
  const bundlePath = path.join(generatedDir, "srd-bundle.json");
  if (!force) {
    try {
      const existing = JSON.parse(await readFile(bundlePath, "utf8")) as { sourceCommit?: string };
      if (existing.sourceCommit === sourceCommit) {
        console.log(`Already synced at commit ${sourceCommit.slice(0, 7)}; skipping (use --force to rebuild).`);
        return;
      }
    } catch {
      // Missing or unreadable existing bundle — proceed with full sync.
    }
  }

  const rawBase = `https://raw.githubusercontent.com/${SOURCE_REPO}/${sourceCommit}`;
  const [sidebarMd, rawLicenseMd] = await Promise.all([
    fetchText(`${rawBase}/rules/en/_sidebar.md`),
    fetchText(`${rawBase}/LICENSE`)
  ]);

  const entries = parseSidebar(sidebarMd);
  if (entries.length !== 12) {
    throw new Error(`Expected 12 English chapters in _sidebar.md, found ${entries.length}`);
  }

  const chapters: ChapterRecord[] = [];
  const sections: SectionRecord[] = [];

  for (const entry of entries) {
    const markdown = normalizeLogoUrls(await fetchText(`${rawBase}/rules/en/${entry.filename}`));
    const parsed = parseChapterMarkdown(entry, markdown, SYSTEM_ID);
    chapters.push(parsed.chapter);
    sections.push(...parsed.sections);
    console.log(`  - ${entry.filename}: ${parsed.sections.length} sections`);
  }

  if (sections.length <= 700) {
    throw new Error(`Expected >700 sections across BRP UGE, got ${sections.length}`);
  }

  const bundle: SrdBundle = {
    system: SYSTEM_ID,
    sourceRepo: SOURCE_REPO,
    sourceCommit,
    builtAt: new Date().toISOString(),
    licenseMarkdown: normalizeLicense(rawLicenseMd),
    attribution: ATTRIBUTION,
    chapters,
    sections
  };

  const searchIndex = buildSearchIndex(sections);

  await mkdir(generatedDir, { recursive: true });
  await writeFile(bundlePath, `${JSON.stringify(bundle, null, 2)}\n`, "utf8");
  await writeFile(
    path.join(generatedDir, "search-index.json"),
    JSON.stringify(searchIndex),
    "utf8"
  );

  console.log(
    `Done. Wrote ${chapters.length} chapters, ${sections.length} sections (commit ${sourceCommit.slice(0, 7)}).`
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

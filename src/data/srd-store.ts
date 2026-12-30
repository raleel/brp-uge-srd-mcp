import srdBundleData from "../generated/srd-bundle.json";
import searchIndexData from "../generated/search-index.json";
import { SearchEngine } from "../search/search-engine";
import type {
  ChapterRecord,
  HealthInfo,
  SearchHit,
  SectionRecord,
  SerializedSearchIndex,
  SrdBundle
} from "../types";

export const MAX_SECTION_CHARS = 30_000;

export interface SectionSummary {
  id: string;
  title: string;
  level: number;
  breadcrumb: string[];
  charCount: number;
  hasChildren: boolean;
}

export interface GetSectionResult {
  section: SectionRecord;
  markdown: string;
  childSections: Array<{ id: string; title: string; charCount: number }>;
  truncated: boolean;
  remainingChildIds: string[];
  sourceUrl: string;
  attribution: string;
}

function formatSectionMarkdown(section: SectionRecord): string {
  const hashes = "#".repeat(section.level);
  const heading = `${hashes} ${section.title}`;
  return section.body ? `${heading}\n\n${section.body}` : heading;
}

export class SrdStore {
  private readonly bundle: SrdBundle;
  private readonly chaptersBySlug: Map<string, ChapterRecord>;
  private readonly sectionsById: Map<string, SectionRecord>;
  private readonly sectionsByChapter: Map<string, SectionRecord[]>;
  private readonly searchEngine: SearchEngine;

  constructor(bundle: SrdBundle, searchIndex: SerializedSearchIndex) {
    this.bundle = bundle;
    this.chaptersBySlug = new Map(
      bundle.chapters.map((chapter) => [chapter.slug.toLowerCase(), chapter])
    );
    this.sectionsById = new Map(
      bundle.sections.map((section) => [section.id.toLowerCase(), section])
    );
    this.sectionsByChapter = new Map();

    for (const section of bundle.sections) {
      const key = section.chapter.toLowerCase();
      let list = this.sectionsByChapter.get(key);
      if (!list) {
        list = [];
        this.sectionsByChapter.set(key, list);
      }
      list.push(section);
    }

    this.searchEngine = new SearchEngine(searchIndex, bundle.sections);
  }

  listChapters(): Array<
    Pick<
      ChapterRecord,
      "slug" | "title" | "sectionCount" | "charCount" | "topLevelHeadings" | "sourceUrl"
    >
  > {
    return this.bundle.chapters.map((chapter) => ({
      slug: chapter.slug,
      title: chapter.title,
      sectionCount: chapter.sectionCount,
      charCount: chapter.charCount,
      topLevelHeadings: chapter.topLevelHeadings,
      sourceUrl: chapter.sourceUrl
    }));
  }

  listSections(chapter: string, parentSectionId?: string): SectionSummary[] | null {
    const chapterSlug = chapter.trim().toLowerCase();
    const chapterSections = this.sectionsByChapter.get(chapterSlug);
    if (!chapterSections) {
      return null;
    }

    let selected: SectionRecord[];
    if (parentSectionId) {
      const parent = this.sectionsById.get(parentSectionId.trim().toLowerCase());
      if (!parent || parent.chapter.toLowerCase() !== chapterSlug) {
        return null;
      }
      selected = parent.childIds
        .map((id) => this.sectionsById.get(id.toLowerCase()))
        .filter((s): s is SectionRecord => Boolean(s));
    } else {
      selected = chapterSections;
    }

    return selected.map((section) => ({
      id: section.id,
      title: section.title,
      level: section.level,
      breadcrumb: section.breadcrumb,
      charCount: section.charCount,
      hasChildren: section.childIds.length > 0
    }));
  }

  searchRules(query: string, chapter?: string, limit?: number): SearchHit[] {
    return this.searchEngine.search(query, { chapter, limit });
  }

  getSection(sectionId: string, includeSubsections = false): GetSectionResult | null {
    const section = this.sectionsById.get(sectionId.trim().toLowerCase());
    if (!section) {
      return null;
    }

    const childSections = section.childIds
      .map((id) => this.sectionsById.get(id.toLowerCase()))
      .filter((child): child is SectionRecord => Boolean(child))
      .map((child) => ({
        id: child.id,
        title: child.title,
        charCount: child.charCount
      }));

    if (!includeSubsections) {
      return {
        section,
        markdown: formatSectionMarkdown(section),
        childSections,
        truncated: false,
        remainingChildIds: [],
        sourceUrl: section.sourceUrl,
        attribution: this.bundle.attribution
      };
    }

    const parts: string[] = [formatSectionMarkdown(section)];
    let totalLength = parts[0].length;
    let truncated = false;
    const remainingChildIds: string[] = [];

    const stack: string[] = [...section.childIds].reverse();
    while (stack.length > 0) {
      const nextId = stack.pop()!;
      const next = this.sectionsById.get(nextId.toLowerCase());
      if (!next) {
        continue;
      }

      if (truncated) {
        remainingChildIds.push(next.id);
        continue;
      }

      const formatted = formatSectionMarkdown(next);
      const separatorLen = 2; // "\n\n"
      if (totalLength + separatorLen + formatted.length > MAX_SECTION_CHARS) {
        truncated = true;
        remainingChildIds.push(next.id);
        continue;
      }

      parts.push(formatted);
      totalLength += separatorLen + formatted.length;

      for (let i = next.childIds.length - 1; i >= 0; i--) {
        stack.push(next.childIds[i]);
      }
    }

    return {
      section,
      markdown: parts.join("\n\n"),
      childSections,
      truncated,
      remainingChildIds,
      sourceUrl: section.sourceUrl,
      attribution: this.bundle.attribution
    };
  }

  getChapterMarkdown(
    chapterSlug: string
  ): { chapter: ChapterRecord; markdown: string } | null {
    const chapter = this.chaptersBySlug.get(chapterSlug.trim().toLowerCase());
    if (!chapter) {
      return null;
    }
    return { chapter, markdown: chapter.fullMarkdown };
  }

  getTableOfContents(): string {
    const lines: string[] = ["# BRP UGE SRD (English) — Table of Contents", ""];
    for (const chapter of this.bundle.chapters) {
      lines.push(`## ${chapter.title} (\`${chapter.slug}\`)`);
      lines.push(`Source: ${chapter.sourceUrl}`);
      lines.push("");
      const chapterSections = this.sectionsByChapter.get(chapter.slug.toLowerCase()) ?? [];
      for (const section of chapterSections) {
        if (section.level === 1) {
          continue;
        }
        const indent = "  ".repeat(section.level - 2);
        lines.push(`${indent}- ${section.title} (\`${section.id}\`)`);
      }
      lines.push("");
    }
    return lines.join("\n").trim();
  }

  getLicense(): string {
    return [
      this.bundle.licenseMarkdown,
      "",
      "## Attribution",
      "",
      this.bundle.attribution,
      "",
      "## Trademarks",
      "",
      "Basic Roleplaying is the trademark of Chaosium Inc. Chaosium Inc. and the Chaosium logo are registered trademarks of Chaosium Inc."
    ].join("\n");
  }

  getHealthInfo(): HealthInfo {
    return {
      status: "ok",
      system: this.bundle.system,
      chapters: this.bundle.chapters.length,
      sections: this.bundle.sections.length,
      sourceCommit: this.bundle.sourceCommit,
      builtAt: this.bundle.builtAt
    };
  }
}

let defaultStore: SrdStore | null = null;

export function createDefaultSrdStore(): SrdStore {
  if (!defaultStore) {
    defaultStore = new SrdStore(
      srdBundleData as unknown as SrdBundle,
      searchIndexData as unknown as SerializedSearchIndex
    );
  }
  return defaultStore;
}

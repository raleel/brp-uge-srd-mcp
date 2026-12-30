export const SYSTEM_ID = "brp-uge" as const;

export interface SidebarEntry {
  slug: string;
  title: string;
  filename: string;
  order: number;
}

export interface SectionRecord {
  id: string;
  system: string;
  chapter: string;
  chapterTitle: string;
  title: string;
  level: 1 | 2 | 3 | 4;
  parentId: string | null;
  childIds: string[];
  breadcrumb: string[];
  body: string;
  charCount: number;
  sourceUrl: string;
}

export interface ChapterRecord {
  slug: string;
  system: string;
  title: string;
  filename: string;
  order: number;
  rootSectionId: string;
  sectionCount: number;
  charCount: number;
  topLevelHeadings: string[];
  fullMarkdown: string;
  sourceUrl: string;
}

export interface SrdBundle {
  system: string;
  sourceRepo: string;
  sourceCommit: string;
  builtAt: string;
  licenseMarkdown: string;
  attribution: string;
  chapters: ChapterRecord[];
  sections: SectionRecord[];
}

/**
 * Compact tuple-encoded BM25 inverted index:
 * - `docIds[docIdx]` maps integer index back to section ID
 * - `avgFieldLengths` is `[title, breadcrumb, body]`
 * - `docLengths[docIdx]` is `[title, breadcrumb, body]`
 * - `postings[term]` is `Array<[docIdx, tfTitle, tfBreadcrumb, tfBody]>`
 */
export interface SerializedSearchIndex {
  docIds: string[];
  avgFieldLengths: [number, number, number];
  docLengths: Array<[number, number, number]>;
  postings: Record<string, Array<[number, number, number, number]>>;
}

export interface SearchHit {
  sectionId: string;
  chapter: string;
  chapterTitle: string;
  title: string;
  breadcrumb: string[];
  score: number;
  snippet: string;
  sourceUrl: string;
}

export interface HealthInfo {
  status: "ok";
  system: string;
  chapters: number;
  sections: number;
  sourceCommit: string;
  builtAt: string;
}

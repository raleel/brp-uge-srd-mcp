import { describe, expect, it } from "vitest";
import srdBundle from "../src/generated/srd-bundle.json";
import searchIndex from "../src/generated/search-index.json";
import { buildSearchIndex, SearchEngine, tokenize } from "../src/search/search-engine";
import type { SectionRecord, SerializedSearchIndex, SrdBundle } from "../src/types";

function makeSection(overrides: Partial<SectionRecord>): SectionRecord {
  const body = overrides.body ?? "";
  return {
    id: overrides.id ?? "combat/test",
    system: "brp-uge",
    chapter: overrides.chapter ?? "combat",
    chapterTitle: overrides.chapterTitle ?? "Combat",
    title: overrides.title ?? "Test",
    level: overrides.level ?? 2,
    parentId: overrides.parentId ?? null,
    childIds: overrides.childIds ?? [],
    breadcrumb: overrides.breadcrumb ?? ["Combat", "Test"],
    body,
    charCount: body.length,
    sourceUrl: overrides.sourceUrl ?? "https://brpugesrd.xyz/#/en/0600_Combat"
  };
}

describe("tokenize", () => {
  it("preserves short two-character game terms", () => {
    const tokens = tokenize("Spend 1 PP for HP +2 and SR 5");
    expect(tokens).toContain("pp");
    expect(tokens).toContain("hp");
    expect(tokens).toContain("sr");
  });
});

describe("SearchEngine (compact tuple index)", () => {
  it("ranks title and breadcrumb matches above body-only matches", () => {
    const sections = [
      makeSection({
        id: "combat/body-only",
        title: "Defensive Stance",
        breadcrumb: ["Combat", "Defensive Stance"],
        body: "When facing a melee blow, a character may choose to parry the attack."
      }),
      makeSection({
        id: "combat/breadcrumb-hit",
        title: "Shields",
        breadcrumb: ["Combat", "Parry", "Shields"],
        body: "Shields absorb incoming blows."
      }),
      makeSection({
        id: "combat/title-hit",
        title: "Parry",
        breadcrumb: ["Combat", "Parry"],
        body: "A defensive action."
      })
    ];

    const engine = new SearchEngine(buildSearchIndex(sections), sections);
    const hits = engine.search("parry");

    expect(hits.map((h) => h.sectionId)).toEqual([
      "combat/title-hit",
      "combat/breadcrumb-hit",
      "combat/body-only"
    ]);
  });

  it("filters results by chapter and clamps limit to 1..20 with default 5", () => {
    const sections: SectionRecord[] = [];
    for (let i = 0; i < 25; i++) {
      sections.push(
        makeSection({
          id: `combat/rule-${i}`,
          chapter: "combat",
          title: `Action ${i}`,
          body: "Major wound rules apply in combat."
        })
      );
    }
    sections.push(
      makeSection({
        id: "powers/heal",
        chapter: "powers",
        chapterTitle: "Powers",
        title: "Heal",
        body: "Mends a major wound quickly."
      })
    );

    const engine = new SearchEngine(buildSearchIndex(sections), sections);

    expect(engine.search("major wound")).toHaveLength(5);
    expect(engine.search("major wound", { limit: 0 })).toHaveLength(1);
    expect(engine.search("major wound", { limit: 99 })).toHaveLength(20);
    expect(engine.search("major wound", { chapter: "powers" }).map((h) => h.sectionId)).toEqual([
      "powers/heal"
    ]);
  });

  it("centers snippet on whole-word match rather than substring match", () => {
    const body =
      "An appropriate apple appears early in this text. ".repeat(6) +
      "Later on, spending 1 AP triggers a critical maneuver. " +
      "Trailing rules follow after this point. ".repeat(6);
    const sections = [makeSection({ id: "combat/ap", title: "Maneuver", body })];

    const engine = new SearchEngine(buildSearchIndex(sections), sections);
    const [hit] = engine.search("ap");

    expect(hit).toBeDefined();
    expect(hit.snippet).toContain("1 AP");
    expect(hit.snippet.length).toBeLessThanOrEqual(280);
  });

  it("handles empty, punctuation-only, unmatched, and Object.prototype queries safely", () => {
    const sections = [makeSection({ id: "combat/a", title: "Attack", body: "Strike a foe." })];
    const engine = new SearchEngine(buildSearchIndex(sections), sections);

    expect(engine.search("")).toEqual([]);
    expect(engine.search("   ")).toEqual([]);
    expect(engine.search("!?.,")).toEqual([]);
    expect(engine.search("xyzzynonexistent")).toEqual([]);
    expect(() => engine.search("constructor")).not.toThrow();
    expect(engine.search("constructor")).toEqual([]);
    expect(engine.search("toString")).toEqual([]);
    expect(engine.search("__proto__")).toEqual([]);
  });

  it("searches synced BRP UGE corpus in under 5 ms", () => {
    const bundle = srdBundle as unknown as SrdBundle;
    const index = searchIndex as unknown as SerializedSearchIndex;
    const engine = new SearchEngine(index, bundle.sections);
    const queries = [
      "resistance table",
      "major wound",
      "sorcery",
      "powers",
      "fatigue",
      "hit locations",
      "experience check",
      "sanity",
      "armor",
      "dragon"
    ];

    const start = performance.now();
    for (const q of queries) {
      const hits = engine.search(q);
      expect(hits.length).toBeGreaterThan(0);
    }
    const avgMs = (performance.now() - start) / queries.length;
    expect(avgMs).toBeLessThan(5);
  });
});

import { describe, expect, it } from "vitest";
import {
  parseChapterMarkdown,
  parseSidebar,
  slugify
} from "../src/parser/markdown-parser";

describe("slugify", () => {
  it("normalizes punctuation, case, and whitespace", () => {
    expect(slugify("6. Combat & Spot Rules!")).toBe("6-combat-spot-rules");
    expect(slugify("  Powers (Sorcery)  ")).toBe("powers-sorcery");
  });
});

describe("parseSidebar", () => {
  it("reads only links above --- divider and assigns ordered slugs", () => {
    const sidebar = [
      "- [Front Matter](0000_Front_Matter.md)",
      "- [Powers](0400_Powers.md)",
      "- [Combat](0600_Combat.md)",
      "---",
      "- [Mythras Imperative SRD](https://srd.mythras.net)"
    ].join("\n");

    const entries = parseSidebar(sidebar);

    expect(entries).toEqual([
      { slug: "front-matter", title: "Front Matter", filename: "0000_Front_Matter.md", order: 0 },
      { slug: "powers", title: "Powers", filename: "0400_Powers.md", order: 1 },
      { slug: "combat", title: "Combat", filename: "0600_Combat.md", order: 2 }
    ]);
  });
});

describe("parseChapterMarkdown", () => {
  it("unescapes backslash-escaped punctuation in BRP headings", () => {
    const md = [
      "# 6\\. Combat",
      "",
      "Intro text.",
      "",
      "## 6\\.1 \\- Phases",
      "Details.",
      "",
      "### Fatigue Points (Max \\= STR \\+ CON)",
      "Formula."
    ].join("\n");

    const { sections } = parseChapterMarkdown(
      { slug: "combat", title: "Combat", filename: "0600_Combat.md", order: 6 },
      md,
      "brp-uge"
    );

    expect(sections.map((s) => s.title)).toEqual([
      "6. Combat",
      "6.1 - Phases",
      "Fatigue Points (Max = STR + CON)"
    ]);
  });

  it("ignores # lines inside fenced code blocks", () => {
    const md = [
      "# System",
      "",
      "```bash",
      "# not a heading",
      "```",
      "",
      "~~~markdown",
      "## also not a heading",
      "~~~",
      "",
      "## Resistance Table",
      "Body text."
    ].join("\n");

    const { sections } = parseChapterMarkdown(
      { slug: "system", title: "System", filename: "0500_System.md", order: 5 },
      md,
      "brp-uge"
    );

    expect(sections.map((s) => s.title)).toEqual(["System", "Resistance Table"]);
    expect(sections[0].body).toContain("# not a heading");
  });

  it("links skipped H2 -> H4 headings to H2 parent and keeps H5-H6 inside H4 body", () => {
    const md = [
      "# Powers",
      "",
      "## Sorcery",
      "Intro.",
      "",
      "#### Banish",
      "Cost: variable.",
      "",
      "##### Notes",
      "Extra detail.",
      "",
      "###### Example",
      "Sample usage."
    ].join("\n");

    const { sections } = parseChapterMarkdown(
      { slug: "powers", title: "Powers", filename: "0400_Powers.md", order: 4 },
      md,
      "brp-uge"
    );

    expect(sections.map((s) => s.title)).toEqual(["Powers", "Sorcery", "Banish"]);
    const sorcery = sections[1];
    const banish = sections[2];
    expect(banish.parentId).toBe(sorcery.id);
    expect(sorcery.childIds).toEqual([banish.id]);
    expect(banish.body).toContain("##### Notes");
    expect(banish.body).toContain("###### Example");
  });

  it("disambiguates duplicate heading slugs deterministically", () => {
    const md = [
      "# Combat",
      "",
      "## First",
      "",
      "#### Notes",
      "First notes.",
      "",
      "## Second",
      "",
      "#### Notes",
      "Second notes."
    ].join("\n");

    const { sections } = parseChapterMarkdown(
      { slug: "combat", title: "Combat", filename: "0600_Combat.md", order: 6 },
      md,
      "brp-uge"
    );

    const noteSections = sections.filter((s) => s.title === "Notes");
    expect(noteSections.map((s) => s.id)).toEqual(["combat/notes", "combat/notes-2"]);
  });

  it("attaches Docsify sourceUrl pointing to brpugesrd.xyz", () => {
    const md = [
      "# Combat",
      "",
      "## Armor",
      "Armor details."
    ].join("\n");

    const { chapter, sections } = parseChapterMarkdown(
      { slug: "combat", title: "Combat", filename: "0600_Combat.md", order: 6 },
      md,
      "brp-uge"
    );

    expect(chapter.sourceUrl).toBe("https://brpugesrd.xyz/#/en/0600_Combat");
    expect(chapter.topLevelHeadings).toEqual(["Armor"]);
    expect(sections[1].sourceUrl).toBe("https://brpugesrd.xyz/#/en/0600_Combat?id=armor");
  });
});

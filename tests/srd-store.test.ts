import { describe, expect, it } from "vitest";
import { createDefaultSrdStore, MAX_SECTION_CHARS } from "../src/data/srd-store";

describe("SrdStore", () => {
  it("listChapters returns all 12 BRP UGE chapters", () => {
    const store = createDefaultSrdStore();
    const chapters = store.listChapters();

    expect(chapters).toHaveLength(12);
    const slugs = chapters.map((c) => c.slug);
    expect(slugs).toContain("powers");
    expect(slugs).toContain("combat");
    expect(slugs).toContain("spot-rules");
    expect(slugs).toContain("creatures");
  });

  it("listSections returns null for unknown chapter or unknown parentSectionId", () => {
    const store = createDefaultSrdStore();

    expect(store.listSections("nonexistent-chapter")).toBeNull();
    expect(store.listSections("combat", "combat/nonexistent")).toBeNull();
  });

  it("getSection is case-insensitive and defaults includeSubsections to false", () => {
    const store = createDefaultSrdStore();
    const result = store.getSection("POWERS");

    expect(result).not.toBeNull();
    expect(result!.truncated).toBe(false);
    expect(result!.childSections.length).toBeGreaterThan(0);
    expect(result!.markdown.length).toBeLessThan(15_000);
  });

  it("getSection with includeSubsections=true truncates powers cleanly at <= 30000 chars", () => {
    const store = createDefaultSrdStore();
    const result = store.getSection("powers", true);

    expect(result).not.toBeNull();
    expect(result!.truncated).toBe(true);
    expect(result!.markdown.length).toBeLessThanOrEqual(MAX_SECTION_CHARS);
    expect(result!.remainingChildIds.length).toBeGreaterThan(0);
  });

  it("getLicense includes Chaosium ORC Notice, attribution, trademarks, and absolute logo URL", () => {
    const store = createDefaultSrdStore();
    const license = store.getLicense();

    expect(license).toContain("ORC Notice");
    expect(license).toContain("TX 9-307-067");
    expect(license).toContain("Jason Durall and Steve Perrin");
    expect(license).toContain("Basic Roleplaying is the trademark of Chaosium Inc.");
    expect(license).toContain("https://brpugesrd.xyz/_media/BRP-UGE-Logo.png");
    expect(license).not.toContain("(_media/BRP-UGE-Logo.png)");
  });

  it("getHealthInfo returns ok status, brp-uge system id, counts, sourceCommit, builtAt", () => {
    const store = createDefaultSrdStore();
    const health = store.getHealthInfo();

    expect(health.status).toBe("ok");
    expect(health.system).toBe("brp-uge");
    expect(health.chapters).toBe(12);
    expect(health.sections).toBeGreaterThan(700);
    expect(health.sourceCommit).toMatch(/^[0-9a-f]{40}$/);
    expect(Number.isNaN(Date.parse(health.builtAt))).toBe(false);
  });
});

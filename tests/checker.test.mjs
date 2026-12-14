import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  normalizeOrigin,
  parseRobotsDirectives,
  verifySkillDigest,
  computeReadinessScore,
  auditSite,
} from "../src/checker.mjs";

describe("agent-ready-level5-checklist", () => {
  it("normalizes bare domains and strips paths", () => {
    assert.equal(normalizeOrigin("thefuturestudio.online/developers/"), "https://thefuturestudio.online");
    assert.equal(normalizeOrigin("https://example.com/a/b"), "https://example.com");
  });

  it("parses Content-Signal and detects blocked search bots in robots.txt", () => {
    const clean = parseRobotsDirectives(
      "User-agent: *\nAllow: /\nContent-Signal: ai-train=yes, search=yes, ai-input=yes\nSitemap: https://example.com/sitemap.xml\n"
    );
    assert.equal(clean.hasContentSignal, true);
    assert.equal(clean.blockedSearchBots.length, 0);

    const blocked = parseRobotsDirectives("User-agent: OAI-SearchBot\nDisallow: /\n");
    assert.equal(blocked.hasContentSignal, false);
    assert.deepEqual(blocked.blockedSearchBots, ["OAI-SearchBot"]);
  });

  it("verifies SHA-256 skill digests accurately", () => {
    const content = "# Example Skill\n";
    const ok = verifySkillDigest(content, "sha256:6b20e094fd0f64a85d4ea79f561a02c1b0989a25f1323b4445a1e550bb70489e");
    assert.equal(ok.matches, false);
    const matched = verifySkillDigest(content, ok.actual);
    assert.equal(matched.matches, true);
  });

  it("computes Level 5 when all 9 checks pass via mocked fetch", async () => {
    const skillText = "# Search Skill\nUse /.well-known/search.\n";
    const skillDigest = verifySkillDigest(skillText, "").actual;

    const mockFetch = async (url, init = {}) => {
      const headers = new Headers();
      if (url.endsWith("/robots.txt")) {
        return new Response("User-agent: *\nAllow: /\nContent-Signal: ai-train=yes, search=yes, ai-input=yes\n", { status: 200 });
      }
      if (url.endsWith("/llms.txt")) {
        return new Response("# Demo Site\n\n> Canonical agent guide with more than forty characters.\n", { status: 200 });
      }
      if (url === "https://demo.example/" && init.method === "HEAD") {
        headers.set("link", '</.well-known/api-catalog>; rel="api-catalog", </llms.txt>; rel="alternate"; type="text/markdown"');
        return new Response(null, { status: 200, headers });
      }
      if (url === "https://demo.example/") {
        headers.set("content-type", "text/markdown; charset=utf-8");
        headers.set("vary", "Accept, Accept-Encoding");
        return new Response("# Demo Markdown Home\n", { status: 200, headers });
      }
      if (url.endsWith("/.well-known/api-catalog")) {
        return Response.json({ linkset: [{ anchor: "https://demo.example/api" }] });
      }
      if (url.endsWith("/.well-known/agent-skills/index.json")) {
        return Response.json({ skills: [{ name: "search", url: "/.well-known/agent-skills/search/SKILL.md", digest: skillDigest }] });
      }
      if (url.endsWith("/SKILL.md")) {
        return new Response(skillText, { status: 200 });
      }
      if (url.endsWith("/.well-known/mcp/server-card.json")) {
        return Response.json({ transport: { endpoint: "https://demo.example/mcp" } });
      }
      if (url.endsWith("/mcp")) {
        return Response.json({ jsonrpc: "2.0", id: 1, result: { protocolVersion: "2025-06-18" } });
      }
      if (url.endsWith("/.well-known/agent-card.json")) {
        return Response.json({ name: "Demo Agent", url: "https://demo.example/a2a", skills: [{ id: "search" }] });
      }
      if (url.startsWith("https://dns.google/resolve")) {
        return Response.json({ Status: 0, AD: true, Answer: [{ type: 65, data: '1 demo.example. alpn="h2"' }] });
      }
      return new Response("Not Found", { status: 404 });
    };

    const report = await auditSite("demo.example", { fetchImpl: mockFetch });
    assert.equal(report.score, 100);
    assert.equal(report.level, 5);
    assert.equal(computeReadinessScore(report.checks).level, 5);
  });
});

# Level 1–5 Agent-Native Website Checklist

A practical engineering checklist to make any public business or documentation website cleanly discoverable by AI search crawlers, MCP clients, A2A agents, and DNS-AID resolvers.

Reference live Level-5 implementation: **[thefuturestudio.online/developers/](https://thefuturestudio.online/developers/)**.

---

## Level 1 — Crawlability & Explicit Signal Policy
- [ ] **`/robots.txt`** returns `200 OK`, allows `OAI-SearchBot`, `Claude-SearchBot`, `PerplexityBot`, `Bingbot`, and declares an explicit `Content-Signal` directive:
  ```text
  User-agent: *
  Allow: /
  Content-Signal: ai-train=yes, search=yes, ai-input=yes
  ```
- [ ] **`/llms.txt`** returns `200 OK` with `Content-Type: text/markdown; charset=utf-8` (or `text/plain`), summarizing canonical facts, services, pricing boundaries, and key URLs.
- [ ] **Zero-JS core facts:** Primary copy, pricing, and links render in initial HTML without requiring client-side JavaScript execution.

## Level 2 — HTTP Discovery & Markdown Negotiation
- [ ] **RFC 8288 `Link` header** on `/` exposes `api-catalog`, `alternate` (`text/markdown`), `service-desc`, and `service-doc`.
- [ ] **`Accept: text/markdown` content negotiation** serves clean Markdown (`Content-Type: text/markdown; charset=utf-8`) with `Vary: Accept, Accept-Encoding` so agents avoid parsing noisy HTML DOM trees.

## Level 3 — API Catalog & Verifiable Agent Skills
- [ ] **`/.well-known/api-catalog`** returns a valid RFC 9727 `linkset` JSON document linking to your OpenAPI schema and developer docs.
- [ ] **`/.well-known/agent-skills/index.json`** lists public `SKILL.md` guides with verified `sha256:<hex>` digests so agents can confirm skill integrity before loading.

## Level 4 — Stateless Public MCP & A2A Endpoints
- [ ] **`/.well-known/mcp/server-card.json`** publishes MCP Server Card v1 metadata pointing to `/mcp`.
- [ ] **`POST /mcp`** implements stateless Streamable HTTP (`2025-06-18`) supporting `initialize`, `ping`, `tools/list`, and read-only `tools/call` with RFC `RateLimit` headers.
- [ ] **`/.well-known/agent-card.json`** publishes a valid A2A Agent Card with explicit skills, input/output modes, and no-auth read-only boundaries.

## Level 5 — DNSSEC + DNS-AID Cryptographic Discovery
- [ ] **DNSSEC enabled & validated:** Publish your DNS provider's DS record (e.g., Cloudflare Algorithm `13` `ECDSAP256SHA256`, Digest Type `2` `SHA-256`) at your domain registrar and confirm `AD: true` via `https://dns.google/resolve?name=yourdomain.com&type=DS`.
  - *Safety note:* If `AD` does not resolve cleanly or `dnsviz.net` reports a broken DS chain, remove the DS record at the registrar immediately to prevent `SERVFAIL`.
- [ ] **DNS-AID `_agents` records published:**
  - `HTTPS` `_mcp._agents.yourdomain.com` -> target `yourdomain.com` (`priority 1`, `alpn="h2"`)
  - `HTTPS` `_a2a._agents.yourdomain.com` -> target `yourdomain.com` (`priority 1`, `alpn="h2"`)
  - `HTTPS` `_index._agents.yourdomain.com` -> target `yourdomain.com` (`priority 1`, `alpn="h2"`)
  - `TXT` `_index._agents.yourdomain.com` -> agent discovery metadata pointer
- [ ] **Live verification:** Run `node bin/check-agent-ready.mjs yourdomain.com` and verify `Score: 100/100 | Achieved Tier: Level 5`.

# agent-ready-level5-checklist

A practical **Level 1–5 Agent-Native Website Checklist** plus a **zero-dependency Node.js CLI auditor** that checks any domain live for:

1. `/robots.txt` (`Content-Signal` + AI search crawler access)
2. `/llms.txt`
3. RFC 8288 `Link` discovery headers on `/`
4. `Accept: text/markdown` content negotiation + `Vary: Accept`
5. `/.well-known/api-catalog` (RFC 9727 linkset)
6. `/.well-known/agent-skills/index.json` + **live SHA-256 digest verification** of `SKILL.md` files
7. `/.well-known/mcp/server-card.json` + **live Streamable HTTP `POST /mcp` `initialize` handshake**
8. `/.well-known/agent-card.json` (A2A Agent Card)
9. **DNSSEC (`AD=True`) + DNS-AID (`_mcp._agents`)** verification via Google DNS-over-HTTPS

Maintained by **[The Future Studio](https://thefuturestudio.online/developers/)**.

## Quick Start

```bash
git clone https://github.com/Thefuturestudio/agent-ready-level5-checklist.git
cd agent-ready-level5-checklist

# Run unit tests (zero npm install needed)
npm test

# Audit any live domain
node bin/check-agent-ready.mjs thefuturestudio.online

# Machine-readable JSON output for CI pipelines
node bin/check-agent-ready.mjs thefuturestudio.online --json
```

## Example Output

```text
Agent-Native Level 1-5 Audit: https://thefuturestudio.online
Score: 100/100 | Achieved Tier: Level 5
------------------------------------------------------------------------
[PASS] L1 robots_content_signal  Content-Signal: ai-train=yes, search=yes, ai-input=yes
[PASS] L1 llms_txt               ...
[PASS] L2 link_headers           </.well-known/api-catalog>; rel="api-catalog", ...
[PASS] L2 markdown_negotiation   Content-Type: text/markdown; charset=utf-8; Vary: accept, accept-encoding
[PASS] L3 api_catalog            2 linkset entries
[PASS] L3 agent_skills           3/3 skill SHA-256 digests verified
[PASS] L4 mcp_server             MCP 2025-06-18 live at https://thefuturestudio.online/mcp
[PASS] L4 a2a_card               The Future Studio Public Agent (3 skills)
[PASS] L5 dns_aid_dnssec         Status=0, AD=true, _mcp._agents answers=1
------------------------------------------------------------------------
```

## Full Checklist

See [`CHECKLIST.md`](CHECKLIST.md) for step-by-step instructions on reaching Level 5, including DNSSEC DS safety checks and Cloudflare DNS-AID records.

## Companion Open-Source Repositories

- [`tfs-mcp-public-server`](https://github.com/Thefuturestudio/tfs-mcp-public-server) — Stateless Streamable HTTP MCP server (`2025-06-18`)
- [`agent-native-level5-starter`](https://github.com/Thefuturestudio/agent-native-level5-starter) — Zero-config deployable Vercel Level-5 website starter

## License

MIT — Copyright (c) 2026 The Future Studio Agency, LLC.

import crypto from "node:crypto";

export function normalizeOrigin(input) {
  const trimmed = String(input || "").trim();
  if (!trimmed) throw new Error("A domain or URL is required.");
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const url = new URL(withScheme);
  return `${url.protocol}//${url.host}`;
}

export function parseRobotsDirectives(robotsText) {
  const text = String(robotsText || "");
  const contentSignalMatch = text.match(/^\s*Content-Signal\s*:\s*(.+)$/im);
  const sitemapMatch = text.match(/^\s*Sitemap\s*:\s*(.+)$/im);
  const agentmapMatch = text.match(/^\s*Agentmap\s*:\s*(.+)$/im);

  const blockedSearchBots = [];
  const criticalBots = ["OAI-SearchBot", "Claude-SearchBot", "PerplexityBot", "Bingbot"];
  const blocks = text.split(/\r?\n\s*\r?\n/);

  for (const block of blocks) {
    const agents = [...block.matchAll(/^\s*User-agent\s*:\s*(.+)$/gim)].map((m) => m[1].trim().toLowerCase());
    const disallows = [...block.matchAll(/^\s*Disallow\s*:\s*(.+)$/gim)].map((m) => m[1].trim());
    if (disallows.includes("/")) {
      for (const bot of criticalBots) {
        if (agents.includes(bot.toLowerCase()) || agents.includes("*")) {
          blockedSearchBots.push(bot);
        }
      }
    }
  }

  return {
    hasContentSignal: Boolean(contentSignalMatch),
    contentSignal: contentSignalMatch ? contentSignalMatch[1].trim() : null,
    hasSitemap: Boolean(sitemapMatch),
    hasAgentmap: Boolean(agentmapMatch),
    blockedSearchBots: [...new Set(blockedSearchBots)],
  };
}

export function verifySkillDigest(content, declaredDigest) {
  const actual = `sha256:${crypto.createHash("sha256").update(String(content), "utf8").digest("hex")}`;
  return {
    matches: actual === String(declaredDigest || "").trim().toLowerCase(),
    actual,
    declared: String(declaredDigest || "").trim(),
  };
}

export function computeReadinessScore(checks) {
  const totalWeight = checks.reduce((sum, c) => sum + c.weight, 0);
  const earnedWeight = checks.reduce((sum, c) => sum + (c.status === "PASS" ? c.weight : 0), 0);
  const score = totalWeight > 0 ? Math.round((earnedWeight / totalWeight) * 100) : 0;

  const byId = new Map(checks.map((c) => [c.id, c.status === "PASS"]));
  let level = 0;
  if (byId.get("robots_content_signal") && byId.get("llms_txt")) level = 1;
  if (level >= 1 && byId.get("markdown_negotiation") && byId.get("link_headers")) level = 2;
  if (level >= 2 && byId.get("api_catalog") && byId.get("agent_skills")) level = 3;
  if (level >= 3 && byId.get("mcp_server") && byId.get("a2a_card")) level = 4;
  if (level >= 4 && byId.get("dns_aid_dnssec")) level = 5;

  return { score, level, earnedWeight, totalWeight };
}

async function fetchWithTimeout(fetchImpl, url, options = {}, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal, redirect: "follow" });
  } finally {
    clearTimeout(timer);
  }
}

export async function auditSite(inputUrl, options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const origin = normalizeOrigin(inputUrl);
  const hostname = new URL(origin).hostname;
  const checks = [];

  // 1. robots.txt + Content-Signal
  try {
    const res = await fetchWithTimeout(fetchImpl, `${origin}/robots.txt`);
    const body = res.ok ? await res.text() : "";
    const parsed = parseRobotsDirectives(body);
    const pass = res.ok && parsed.hasContentSignal && parsed.blockedSearchBots.length === 0;
    checks.push({
      id: "robots_content_signal",
      level: 1,
      weight: 10,
      status: pass ? "PASS" : "FAIL",
      detail: !res.ok
        ? `HTTP ${res.status}`
        : !parsed.hasContentSignal
          ? "Missing Content-Signal directive"
          : parsed.blockedSearchBots.length
            ? `Blocked search bots: ${parsed.blockedSearchBots.join(", ")}`
            : `Content-Signal: ${parsed.contentSignal}`,
    });
  } catch (err) {
    checks.push({ id: "robots_content_signal", level: 1, weight: 10, status: "FAIL", detail: err.message });
  }

  // 2. /llms.txt
  try {
    const res = await fetchWithTimeout(fetchImpl, `${origin}/llms.txt`);
    const body = res.ok ? (await res.text()).trim() : "";
    const pass = res.ok && body.length >= 40 && body.includes("#");
    checks.push({
      id: "llms_txt",
      level: 1,
      weight: 10,
      status: pass ? "PASS" : "FAIL",
      detail: pass ? `${body.length} chars` : `HTTP ${res.status} (${body.length} chars)`,
    });
  } catch (err) {
    checks.push({ id: "llms_txt", level: 1, weight: 10, status: "FAIL", detail: err.message });
  }

  // 3. Homepage RFC 8288 Link headers
  try {
    const res = await fetchWithTimeout(fetchImpl, `${origin}/`, { method: "HEAD" });
    const linkHeader = res.headers.get("link") || "";
    const hasCatalog = linkHeader.includes("api-catalog") || linkHeader.includes("service-desc");
    const hasMarkdownAlt = linkHeader.includes("text/markdown");
    checks.push({
      id: "link_headers",
      level: 2,
      weight: 10,
      status: res.ok && hasCatalog && hasMarkdownAlt ? "PASS" : "FAIL",
      detail: linkHeader ? linkHeader.slice(0, 140) : "Missing RFC 8288 Link header on /",
    });
  } catch (err) {
    checks.push({ id: "link_headers", level: 2, weight: 10, status: "FAIL", detail: err.message });
  }

  // 4. Accept: text/markdown negotiation
  try {
    const res = await fetchWithTimeout(fetchImpl, `${origin}/`, {
      headers: { Accept: "text/markdown, text/html;q=0.5" },
    });
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    const vary = (res.headers.get("vary") || "").toLowerCase();
    const body = res.ok ? await res.text() : "";
    const pass = res.ok && ct.includes("text/markdown") && vary.includes("accept") && !body.trim().startsWith("<!DOCTYPE");
    checks.push({
      id: "markdown_negotiation",
      level: 2,
      weight: 12,
      status: pass ? "PASS" : "FAIL",
      detail: pass ? `Content-Type: ${ct}; Vary: ${vary}` : `Content-Type: ${ct || "none"}, Vary: ${vary || "none"}`,
    });
  } catch (err) {
    checks.push({ id: "markdown_negotiation", level: 2, weight: 12, status: "FAIL", detail: err.message });
  }

  // 5. /.well-known/api-catalog
  try {
    const res = await fetchWithTimeout(fetchImpl, `${origin}/.well-known/api-catalog`);
    const data = res.ok ? await res.json() : null;
    const pass = res.ok && Array.isArray(data?.linkset) && data.linkset.length > 0;
    checks.push({
      id: "api_catalog",
      level: 3,
      weight: 10,
      status: pass ? "PASS" : "FAIL",
      detail: pass ? `${data.linkset.length} linkset entries` : `HTTP ${res.status}`,
    });
  } catch (err) {
    checks.push({ id: "api_catalog", level: 3, weight: 10, status: "FAIL", detail: err.message });
  }

  // 6. /.well-known/agent-skills/index.json + SHA-256 digest verification
  try {
    const res = await fetchWithTimeout(fetchImpl, `${origin}/.well-known/agent-skills/index.json`);
    const data = res.ok ? await res.json() : null;
    const skills = Array.isArray(data?.skills) ? data.skills : [];
    let verifiedCount = 0;
    let mismatch = null;
    for (const skill of skills.slice(0, 5)) {
      if (!skill.url || !skill.digest) continue;
      const skillUrl = skill.url.startsWith("http") ? skill.url : `${origin}${skill.url}`;
      const sRes = await fetchWithTimeout(fetchImpl, skillUrl);
      if (!sRes.ok) {
        mismatch = `${skill.name}: HTTP ${sRes.status}`;
        break;
      }
      const check = verifySkillDigest(await sRes.text(), skill.digest);
      if (!check.matches) {
        mismatch = `${skill.name}: digest mismatch`;
        break;
      }
      verifiedCount += 1;
    }
    const pass = res.ok && skills.length > 0 && !mismatch && verifiedCount > 0;
    checks.push({
      id: "agent_skills",
      level: 3,
      weight: 12,
      status: pass ? "PASS" : "FAIL",
      detail: mismatch || (pass ? `${verifiedCount}/${skills.length} skill SHA-256 digests verified` : `HTTP ${res.status}`),
    });
  } catch (err) {
    checks.push({ id: "agent_skills", level: 3, weight: 12, status: "FAIL", detail: err.message });
  }

  // 7. MCP Server Card + Live initialize handshake
  try {
    const cardRes = await fetchWithTimeout(fetchImpl, `${origin}/.well-known/mcp/server-card.json`);
    const card = cardRes.ok ? await cardRes.json() : null;
    const rawEndpoint = card?.transport?.endpoint || card?.endpoint || "/mcp";
    const endpoint = rawEndpoint ? new URL(rawEndpoint, origin).href : `${origin}/mcp`;
    let rpcOk = false;
    let proto = "";
    if (cardRes.ok && endpoint) {
      const rpcRes = await fetchWithTimeout(fetchImpl, endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
      });
      const rpc = rpcRes.ok ? await rpcRes.json() : null;
      proto = rpc?.result?.protocolVersion || "";
      rpcOk = rpcRes.ok && Boolean(proto);
    }
    checks.push({
      id: "mcp_server",
      level: 4,
      weight: 14,
      status: cardRes.ok && rpcOk ? "PASS" : "FAIL",
      detail: cardRes.ok && rpcOk ? `MCP ${proto} live at ${endpoint}` : `Card HTTP ${cardRes.status}, RPC ok=${rpcOk}`,
    });
  } catch (err) {
    checks.push({ id: "mcp_server", level: 4, weight: 14, status: "FAIL", detail: err.message });
  }

  // 8. A2A Agent Card
  try {
    const res = await fetchWithTimeout(fetchImpl, `${origin}/.well-known/agent-card.json`);
    const card = res.ok ? await res.json() : null;
    const pass = res.ok && Boolean(card?.name) && Boolean(card?.url) && Array.isArray(card?.skills) && card.skills.length > 0;
    checks.push({
      id: "a2a_card",
      level: 4,
      weight: 10,
      status: pass ? "PASS" : "FAIL",
      detail: pass ? `${card.name} (${card.skills.length} skills)` : `HTTP ${res.status}`,
    });
  } catch (err) {
    checks.push({ id: "a2a_card", level: 4, weight: 10, status: "FAIL", detail: err.message });
  }

  // 9. DNS-AID + DNSSEC via Google DoH (AD=True)
  try {
    const dohUrl = `https://dns.google/resolve?name=${encodeURIComponent(`_mcp._agents.${hostname}`)}&type=HTTPS`;
    const res = await fetchWithTimeout(fetchImpl, dohUrl, { headers: { Accept: "application/dns-json" } });
    const data = res.ok ? await res.json() : null;
    const hasAnswer = Array.isArray(data?.Answer) && data.Answer.length > 0;
    const adTrue = data?.AD === true;
    checks.push({
      id: "dns_aid_dnssec",
      level: 5,
      weight: 12,
      status: res.ok && data?.Status === 0 && adTrue && hasAnswer ? "PASS" : "FAIL",
      detail: res.ok
        ? `Status=${data?.Status}, AD=${data?.AD}, _mcp._agents answers=${data?.Answer?.length || 0}`
        : `DoH HTTP ${res.status}`,
    });
  } catch (err) {
    checks.push({ id: "dns_aid_dnssec", level: 5, weight: 12, status: "FAIL", detail: err.message });
  }

  const summary = computeReadinessScore(checks);
  return {
    origin,
    hostname,
    auditedAt: new Date().toISOString(),
    ...summary,
    checks,
  };
}

#!/usr/bin/env node
import { auditSite } from "../src/checker.mjs";

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const target = args.find((a) => !a.startsWith("--"));

if (!target) {
  console.error("Usage: check-agent-ready <domain-or-url> [--json]");
  process.exit(1);
}

try {
  const report = await auditSite(target);
  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`\nAgent-Native Level 1-5 Audit: ${report.origin}`);
    console.log(`Score: ${report.score}/100 | Achieved Tier: Level ${report.level}`);
    console.log("-".repeat(72));
    for (const check of report.checks) {
      const icon = check.status === "PASS" ? "[PASS]" : "[FAIL]";
      console.log(`${icon} L${check.level} ${check.id.padEnd(22)} ${check.detail}`);
    }
    console.log("-".repeat(72));
  }
  process.exit(report.level >= 4 ? 0 : 2);
} catch (err) {
  console.error(`Audit error: ${err.message}`);
  process.exit(1);
}

#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { BiqClient, clientOptionsFromConfig, decodeBase64Json } from "./client.js";
import { BASE_NETWORK, BASE_USDC_ADDRESS, DISCLAIMER, loadConfig } from "./config.js";
import { analyzeMarketPulse } from "./analyzers/market-pulse.js";
import { analyzeLiquidationGuard } from "./analyzers/liquidation-guard.js";
import { analyzeYieldAllocator } from "./analyzers/yield-allocator.js";
import { analyzeMacroShield } from "./analyzers/macro-shield.js";
import type { BiqResult, DryRunReport } from "./types.js";

const USAGE = `Usage: npx tsx src/cli.ts <command> [--dry-run] [--json]
  health                         free catalog + dashboards check
  pulse                          biq-market-pulse ($0.01)
  liquidation                    biq-liquidation-guard ($0.05)
  yield                          biq-yield-allocator ($0.10)
  macro [--macro-only] [--days N] biq-macro-shield ($0.08 full / $0.05 macro-only)`;

function printReceipt(r: BiqResult) {
  if (r.payment) {
    console.log(`\n## Payment receipt\n- settled: ${r.payment.settled}\n- txHash: ${r.payment.transaction}\n- network: ${r.payment.network}\n- amountUsdc: ${r.payment.amountUsdc}\n- sessionSpentUsdc: ${r.sessionSpentUsdc}`);
  } else console.log(`\n(no PAYMENT-RESPONSE header received; sessionSpentUsdc: ${r.sessionSpentUsdc})`);
}
function printDry(d: DryRunReport) {
  console.log(`# Dry run (nothing signed, nothing spent)\n- url: ${d.url}\n- HTTP status: ${d.status}\n- price: ${d.priceUsdc} USDC (${d.amountAtomic} atomic)\n- network: ${d.network}\n- asset: ${d.asset}\n- payTo: ${d.payTo}\n- policy/cap check: ${d.allowed ? "PASS" : "FAIL"}`);
  for (const p of d.problems) console.log(`  - ${p}`);
  console.log(`\n${DISCLAIMER}`);
}
const fmtVal = (v: unknown): string => typeof v === "number" ? String(Math.round(v * 100) / 100) : v === null || v === undefined ? "n/a" : typeof v === "object" ? JSON.stringify(v) : String(v);
const fmtItem = (x: unknown): string => typeof x === "string" ? x : x && typeof x === "object" && !Array.isArray(x)
  ? Object.entries(x as Record<string, unknown>).map(([k, v]) => `${k}: ${fmtVal(v)}`).join(" | ") : fmtVal(x);
const list = (xs: unknown[]) => xs.length ? xs.map((x) => `- ${fmtItem(x)}`).join("\n") : "- (none)";

export async function main(argv: string[], env = process.env): Promise<number> {
  const [cmd, ...rest] = argv;
  const flag = (f: string) => rest.includes(f);
  const json = flag("--json");
  const cfg = loadConfig(env);
  if (!cmd || cmd === "--help" || cmd === "help") { console.log(USAGE); return cmd ? 0 : 1; }

  if (cmd === "health") {
    const base = cfg.baseUrl;
    const cat: any = await (await fetch(`${base}/api/x402/v1`)).json();
    const dash: any = await (await fetch(`${base}/api/x402/v1/free/dashboards`)).json();
    const rail = (cat.paymentRails ?? []).find((r: any) => r.network === BASE_NETWORK);
    const ok = !!rail && rail.payTo.toLowerCase() === cfg.allowedPayTo.toLowerCase();
    const out = { catalogOk: !!cat.data, x402Version: cat.x402Version, baseRail: rail, payeeMatches: ok, freeDashboards: (dash.data ?? []).length, usdcAsset: BASE_USDC_ADDRESS, disclaimer: DISCLAIMER };
    if (json) console.log(JSON.stringify(out, null, 2));
    else console.log(`# Blockchain IQ health\n- x402Version: ${out.x402Version}\n- Base rail (${BASE_NETWORK}) payTo: ${rail?.payTo ?? "MISSING"}\n- payee matches allowlist: ${ok ? "YES" : "NO"}\n- catalog resources: ${(cat.data ?? []).length}\n- free dashboards listed: ${out.freeDashboards}\n\n${DISCLAIMER}`);
    return ok ? 0 : 2;
  }

  const client = new BiqClient(clientOptionsFromConfig(cfg));
  const dry = flag("--dry-run");
  const macroOnly = flag("--macro-only");
  const di = rest.indexOf("--days");
  const days = di >= 0 ? Number(rest[di + 1]) || 14 : 14;
  const P = "/api/x402/v1";
  const paths: Record<string, string[]> = {
    pulse: [`${P}/brief`], liquidation: [`${P}/dashboards/lending-liquidation-risk`], yield: [`${P}/dashboards/defi-lending-rates`],
    macro: macroOnly ? [`${P}/macro`] : [`${P}/macro`, `${P}/calendar`],
  };
  const ps = paths[cmd];
  if (!ps) { console.error(USAGE); return 1; }

  if (dry) {
    const reports = [];
    for (const p of ps) { reports.push(await client.dryRun(p)); }
    if (json) console.log(JSON.stringify(reports.length === 1 ? reports[0] : reports, null, 2));
    else reports.forEach(printDry);
    if (reports.length > 1) console.log(`\nTotal quoted: ${reports.reduce((a, r) => a + r.priceUsdc, 0).toFixed(2)} USDC`);
    return reports.every((r) => r.allowed) ? 0 : 2;
  }

  const results: BiqResult<any>[] = [];
  for (const p of ps) results.push(await client.get(p));
  const last = results.at(-1)!;
  let analysis: unknown;
  let md: string;
  if (cmd === "pulse") {
    const a = analyzeMarketPulse(results[0].body); analysis = a;
    md = `# Market Pulse: ${a.verdict}\n- suggested size multiplier: ${a.suggestedSizeMultiplier}\n- max |24h move|: ${fmtVal(a.maxAbs24hMove)}%\n\n## Reasons\n${list(a.reasons)}\n\n## Coins\n${list(a.coinSummary)}\n\n## Upcoming events (48h)\n${list(a.upcomingEvents)}`;
  } else if (cmd === "liquidation") {
    const a = analyzeLiquidationGuard(results[0].body); analysis = a;
    md = `# Liquidation Guard: ${a.riskLevel} (stress ${a.stressScore}/100)\n- ${a.recommendedBufferAction}\n\n## Signals\n${list(a.signals)}\n\n## Analyst reads\n${list(a.analystReads)}`;
  } else if (cmd === "yield") {
    const a = analyzeYieldAllocator(results[0].body); analysis = a;
    md = `# Yield Allocator\n## Top supply candidates\n${list(a.topSupplyCandidates.map((r) => `${r.panel}/${r.series}: ${r.latest} (${r.direction})`))}\n\n## Top (lowest) borrow candidates\n${list(a.topBorrowCandidates.map((r) => `${r.panel}/${r.series}: ${r.latest} (${r.direction})`))}\n\n## Notes\n${list(a.notes)}`;
  } else {
    const a = analyzeMacroShield(results[0].body, macroOnly ? [] : results[1].body, days); analysis = a;
    md = `# Macro Shield: ${a.regime}\n- sizing multiplier: ${a.sizingMultiplier}\n\n## Drivers\n${list(a.drivers)}\n\n## Blackout windows (${days}d)\n${list(a.blackoutWindows)}`;
  }
  if (json) {
    console.log(JSON.stringify({ analysis, payments: results.map((r) => r.payment), sessionSpentUsdc: last.sessionSpentUsdc, disclaimer: DISCLAIMER }, null, 2));
  } else {
    console.log(md);
    results.forEach(printReceipt);
    console.log(`\n${DISCLAIMER}`);
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((c) => process.exit(c), (e) => {
    console.error(`Error: ${e instanceof Error ? e.message : "unknown error"}`);
    process.exit(1);
  });
}
void decodeBase64Json;

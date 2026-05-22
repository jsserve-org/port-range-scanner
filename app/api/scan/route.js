import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { buildDiff, parseIpRange, parsePorts, scanRange } from "@/lib/scanner";
import { readHistory, redactEntry, writeHistory } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const body = await request.json();
    const targets = parseIpRange(body.range);
    const ports = parsePorts(body.ports);
    const startedAt = new Date().toISOString();
    const hostResults = await scanRange(targets, ports);

    const openPorts = hostResults.flatMap((h) => h.open.map((r) => r.port));
    const history = await readHistory();
    const entry = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      range: body.range,
      targets: targets.join(", "),
      targetCount: targets.length,
      startedAt,
      finishedAt: new Date().toISOString(),
      scannedPorts: ports.length,
      scannedHosts: targets.length,
      openPorts: [...new Set(openPorts)].sort((a, b) => a - b),
      protectedPorts: [],
      hosts: hostResults,
      diff: { added: [], removed: [], unchanged: [] }
    };

    await writeHistory([entry, ...history]);
    const canViewProtected = isAuthenticated(await cookies());
    return NextResponse.json({ scan: redactEntry(entry, canViewProtected) });
  } catch (error) {
    return NextResponse.json({ error: error.message || "Scan failed" }, { status: 400 });
  }
}

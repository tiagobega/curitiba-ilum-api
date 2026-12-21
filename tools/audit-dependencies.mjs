import { spawn } from 'node:child_process';
import process from 'node:process';
import { EXCEPTIONS_FILE, loadLiveExceptions } from './supply-chain-exceptions.mjs';

const BLOCKING_SEVERITIES = new Set(['high', 'critical']);

function runAudit() {
  return new Promise((resolve, reject) => {
    const audit = spawn('pnpm', ['audit', '--prod', '--json'], {
      shell: process.platform === 'win32',
    });
    let stdout = '';
    let stderr = '';
    audit.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    audit.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    audit.on('error', reject);
    audit.on('close', () => {
      if (stdout.trim() === '') {
        reject(new Error(`pnpm audit produced no report. ${stderr.trim()}`));
        return;
      }
      resolve(stdout);
    });
  });
}

function parseAdvisories(report) {
  const parsed = JSON.parse(report);
  if (parsed.error) {
    throw new Error(`pnpm audit failed: ${parsed.error.message ?? parsed.error.code}`);
  }
  return Object.values(parsed.advisories ?? {}).map((advisory) => ({
    id: advisory.github_advisory_id ?? String(advisory.id),
    severity: advisory.severity,
    module: advisory.module_name,
    title: advisory.title,
    patched: advisory.patched_versions,
    url: advisory.url,
    paths: [...new Set((advisory.findings ?? []).flatMap((finding) => finding.paths ?? []))],
  }));
}

function describe(advisory) {
  const lines = [
    `  ${advisory.severity.toUpperCase()} ${advisory.module}: ${advisory.title}`,
    `    advisory: ${advisory.id} (${advisory.url})`,
  ];
  if (advisory.patched) lines.push(`    fixed in: ${advisory.patched}`);
  for (const path of advisory.paths.slice(0, 3)) lines.push(`    path: ${path}`);
  return lines.join('\n');
}

const exceptions = await loadLiveExceptions();
const excepted = new Map(exceptions.map((exception) => [exception.id, exception]));
const advisories = parseAdvisories(await runAudit());
const blocking = [];
const suppressed = [];
const informational = [];

for (const advisory of advisories) {
  if (!BLOCKING_SEVERITIES.has(advisory.severity)) {
    informational.push(advisory);
  } else if (excepted.has(advisory.id)) {
    suppressed.push(advisory);
  } else {
    blocking.push(advisory);
  }
}

const usedExceptions = new Set(suppressed.map((advisory) => advisory.id));

for (const advisory of informational) {
  console.log(`Reported below the blocking threshold:\n${describe(advisory)}`);
}
for (const advisory of suppressed) {
  const exception = excepted.get(advisory.id);
  console.log(
    `Suppressed until ${exception.expires}: ${advisory.id} (${advisory.module}) — ${exception.reason}`,
  );
}
for (const exception of exceptions) {
  if (!usedExceptions.has(exception.id)) {
    console.log(`Exception not used by this audit: ${exception.id}`);
  }
}

if (blocking.length > 0) {
  console.error(
    `Dependency audit found ${String(blocking.length)} production advisory(ies) at or above high severity:`,
  );
  for (const advisory of blocking) console.error(describe(advisory));
  console.error(
    `Fix the dependency, or declare a dated exception with a reason in ${EXCEPTIONS_FILE}.`,
  );
  process.exit(1);
}

console.log('Production dependencies have no known advisory at or above high severity.');

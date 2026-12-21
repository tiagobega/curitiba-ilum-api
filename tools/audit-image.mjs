import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import process from 'node:process';
import {
  EXCEPTIONS_FILE,
  loadLiveExceptions,
  readBlockedLicenses,
} from './supply-chain-exceptions.mjs';

const TRIVY_IMAGE = 'aquasec/trivy:0.74.0';
const BLOCKING_SEVERITIES = new Set(['HIGH', 'CRITICAL']);
const LICENSE_REPORT = 'image-licenses.json';
const { name } = JSON.parse(await readFile('package.json', 'utf8'));
const image = process.argv[2] ?? `${name}:local`;

function scan() {
  return new Promise((resolve, reject) => {
    const trivy = spawn(
      'docker',
      [
        'run',
        '--rm',
        '-v',
        '/var/run/docker.sock:/var/run/docker.sock',
        TRIVY_IMAGE,
        'image',
        '--scanners',
        'vuln,license',
        '--format',
        'json',
        image,
      ],
      { shell: process.platform === 'win32' },
    );
    let stdout = '';
    let stderr = '';
    trivy.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    trivy.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    trivy.on('error', reject);
    trivy.on('close', (code) => {
      if (stdout.trim() === '') {
        reject(
          new Error(
            `Trivy produced no report for ${image} (exit ${String(code)}). ` +
              `Build the image first, for example "docker build -t ${image} .". ${stderr.trim()}`,
          ),
        );
        return;
      }
      resolve(JSON.parse(stdout));
    });
  });
}

const exceptions = await loadLiveExceptions();
const excepted = new Map(exceptions.map((exception) => [exception.id, exception]));
const report = await scan();

const blocking = [];
const suppressed = [];
let unfixable = 0;
const licenses = { operatingSystem: [], application: [] };

for (const result of report.Results ?? []) {
  for (const vulnerability of result.Vulnerabilities ?? []) {
    if (!BLOCKING_SEVERITIES.has(vulnerability.Severity)) continue;
    if (!vulnerability.FixedVersion) {
      unfixable += 1;
      continue;
    }
    const entry = {
      id: vulnerability.VulnerabilityID,
      severity: vulnerability.Severity,
      pkg: vulnerability.PkgName,
      installed: vulnerability.InstalledVersion,
      fixed: vulnerability.FixedVersion,
      path: vulnerability.PkgPath ?? result.Target,
    };
    if (excepted.has(entry.id)) suppressed.push(entry);
    else blocking.push(entry);
  }
  const target = result.Class === 'license' ? result.Target : undefined;
  if (target === undefined) continue;
  const bucket = target === 'OS Packages' ? licenses.operatingSystem : licenses.application;
  for (const license of result.Licenses ?? []) {
    bucket.push({ pkg: license.PkgName, license: license.Name, category: license.Category });
  }
}

function summarise(entries) {
  const byCategory = {};
  for (const entry of entries) byCategory[entry.category] = (byCategory[entry.category] ?? 0) + 1;
  return byCategory;
}

await writeFile(
  LICENSE_REPORT,
  JSON.stringify({ image, generatedAt: new Date().toISOString(), licenses }, null, 2) + '\n',
  'utf8',
);

const applicationRestricted = licenses.application.filter(
  (entry) => entry.category === 'restricted',
);
// Inventariar sem bloquear nao e um gate. A lista mora no repositorio para o juridico decidir
// por escrito quais licencas reprovam o build; enquanto estiver vazia, nada muda.
const blockedLicenses = await readBlockedLicenses();
const blockedByLicense = licenses.application.filter((entry) =>
  blockedLicenses.has((entry.license ?? '').trim().toUpperCase()),
);

console.log(`Image scanned: ${image}`);
console.log(
  `Advisories at or above high severity without a published fix: ${String(unfixable)} (reported, not blocking).`,
);
console.log(
  `Licenses written to ${LICENSE_REPORT}: ` +
    `application ${JSON.stringify(summarise(licenses.application))}, ` +
    `operating system ${JSON.stringify(summarise(licenses.operatingSystem))}.`,
);
if (applicationRestricted.length > 0) {
  console.log(
    `Restricted licenses among application dependencies: ` +
      applicationRestricted.map((entry) => `${entry.pkg} (${entry.license})`).join(', '),
  );
}
for (const entry of suppressed) {
  const exception = excepted.get(entry.id);
  console.log(
    `Suppressed until ${exception.expires}: ${entry.id} (${entry.pkg}) — ${exception.reason}`,
  );
}
const usedExceptions = new Set(suppressed.map((entry) => entry.id));
for (const exception of exceptions) {
  if (!usedExceptions.has(exception.id)) {
    console.log(`Exception not used by this audit: ${exception.id}`);
  }
}

if (blockedByLicense.length > 0) {
  console.error('Application dependencies carry a license blocked by policy:');
  for (const entry of blockedByLicense) {
    console.error(`  ${entry.pkg} (${entry.license})`);
  }
  console.error(
    `Replace the dependency or review the "blockedLicenses" policy in ${EXCEPTIONS_FILE} with legal.`,
  );
  process.exit(1);
}

if (blocking.length > 0) {
  console.error(
    `Image audit found ${String(blocking.length)} advisory(ies) at or above high severity with a published fix:`,
  );
  for (const entry of blocking) {
    console.error(`  ${entry.severity} ${entry.pkg} ${entry.installed} -> ${entry.fixed}`);
    console.error(`    ${entry.id} at ${entry.path}`);
  }
  console.error(
    `Update the base image or the affected package, or declare a dated exception in ${EXCEPTIONS_FILE}.`,
  );
  process.exit(1);
}

console.log('No fixable advisory at or above high severity in the image.');

import { readFile } from 'node:fs/promises';

export const EXCEPTIONS_FILE = '.supply-chain.json';

async function readConfig() {
  let content;
  try {
    content = await readFile(EXCEPTIONS_FILE, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }

  try {
    // Strip a byte order mark so an editor that writes one does not fail the gate opaquely.
    return JSON.parse(content.replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new Error(`${EXCEPTIONS_FILE} is not valid JSON: ${error.message}`);
  }
}

export async function readExceptions() {
  const parsed = await readConfig();
  const entries = parsed.exceptions ?? [];
  if (!Array.isArray(entries)) {
    throw new Error(`${EXCEPTIONS_FILE} must declare "exceptions" as a list.`);
  }
  return entries;
}

/**
 * Licencas que reprovam o build, decididas com o juridico e nao pela ferramenta.
 *
 * A lista nasce vazia de proposito: inventariar sem bloquear era o estado anterior, e escolher
 * aqui quais licencas sao inaceitaveis seria a engenharia decidindo sozinha por quem responde.
 */
export async function readBlockedLicenses() {
  const parsed = await readConfig();
  const blocked = parsed.blockedLicenses ?? [];
  if (!Array.isArray(blocked) || blocked.some((entry) => typeof entry !== 'string')) {
    throw new Error(`${EXCEPTIONS_FILE} must declare "blockedLicenses" as a list of SPDX ids.`);
  }
  return new Set(blocked.map((entry) => entry.trim().toUpperCase()));
}

export function validateExceptions(exceptions, today) {
  const problems = [];
  exceptions.forEach((exception, index) => {
    const location = exception.id ? `exception "${exception.id}"` : `exception #${index + 1}`;
    if (typeof exception.id !== 'string' || exception.id.trim() === '') {
      problems.push(`${location} has no advisory id.`);
    }
    if (typeof exception.reason !== 'string' || exception.reason.trim().length < 10) {
      problems.push(`${location} has no usable reason.`);
    }
    const expires = new Date(`${exception.expires}T00:00:00Z`);
    if (typeof exception.expires !== 'string' || Number.isNaN(expires.getTime())) {
      problems.push(`${location} has no valid "expires" date in YYYY-MM-DD format.`);
    } else if (expires < today) {
      problems.push(`${location} expired on ${exception.expires} and must be reviewed.`);
    }
  });
  return problems;
}

export function today() {
  return new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
}

/** Reads, validates and exits with a readable report when any exception is unacceptable. */
export async function loadLiveExceptions() {
  const exceptions = await readExceptions();
  const problems = validateExceptions(exceptions, today());
  if (problems.length > 0) {
    console.error(`Supply chain exceptions in ${EXCEPTIONS_FILE} are not acceptable:`);
    for (const problem of problems) console.error(`  ${problem}`);
    process.exit(1);
  }
  return exceptions;
}

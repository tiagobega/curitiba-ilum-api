import { cp, readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import process from 'node:process';

async function checkBaseline() {
  const baseline = JSON.parse(await readFile('.agents/skills/baseline.json', 'utf8'));
  const packageJson = JSON.parse(await readFile('package.json', 'utf8'));
  const installedSkills = new Set(
    (await readdir('.agents/skills', { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name),
  );
  const missingSkills = baseline.required_skills.filter((skill) => !installedSkills.has(skill));
  const invalidVersions =
    baseline.runtime !== 'node' ||
    packageJson.engines.node !== `>=${baseline.versions.node}` ||
    // Fastify so entra no manifesto quando a unidade API HTTP e selecionada; o baseline
    // declara a versao apenas nesse caso.
    (baseline.versions.fastify !== undefined &&
      !packageJson.dependencies.fastify?.startsWith(`${baseline.versions.fastify}.`)) ||
    !packageJson.dependencies.zod.startsWith(`${baseline.versions.zod}.`);

  if (missingSkills.length > 0 || invalidVersions) {
    const details = missingSkills.length > 0 ? ` Missing: ${missingSkills.join(', ')}.` : '';
    throw new Error(`Repository skills do not match the declared Node baseline.${details}`);
  }
}

async function collect(root, current = root) {
  const result = new Map();
  for (const entry of await readdir(current, { withFileTypes: true })) {
    const path = join(current, entry.name);
    if (entry.isDirectory()) {
      for (const [name, content] of await collect(root, path)) result.set(name, content);
    } else {
      result.set(relative(root, path), await readFile(path, 'utf8'));
    }
  }
  return result;
}

if (process.argv.includes('--check')) {
  await checkBaseline();
  const canonical = await collect('.agents/skills');
  const claude = await collect('.claude/skills');
  const equal =
    canonical.size === claude.size &&
    [...canonical].every(([name, content]) => claude.get(name) === content);
  if (!equal) {
    console.error('Skills diverged. Run pnpm skills:sync and commit both trees.');
    process.exitCode = 1;
  } else {
    console.log('Claude and Codex skills are synchronized.');
  }
} else {
  await cp('.agents/skills', '.claude/skills', { recursive: true, force: true });
  console.log('Skills synchronized.');
}

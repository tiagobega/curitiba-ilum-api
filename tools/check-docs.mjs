// Confere que `docs/padroes/` nao foi editado neste projeto.
//
// A doutrina tem fonte unica na factory e chega aqui como copia somente-leitura. Como existe uma
// copia so, nao da para conferir um diretorio contra o outro -- que e como `skills:check` funciona.
// O manifesto guarda o hash de cada documento, e este script recalcula e compara.
//
// Documento ausente nao e erro: o `backend update` pode remover um documento que a factory aposentou.
// Documento alterado ou documento a mais sao erro, porque o proximo update sobrescreve em silencio o
// trabalho de quem editou aqui.

import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import process from 'node:process';

const ROOT = 'docs/padroes';
const MANIFEST = join(ROOT, 'manifest.json');

async function digest(path) {
  const hash = createHash('sha256')
    .update(await readFile(path))
    .digest('hex');
  return `sha256:${hash}`;
}

let manifest;
try {
  manifest = JSON.parse(await readFile(MANIFEST, 'utf8'));
} catch {
  console.error(
    `${MANIFEST} nao encontrado. A doutrina deveria ter vindo do template; ` +
      'rode `intelicity backend update`.',
  );
  process.exit(1);
}

const declared = manifest.files ?? {};
const present = (await readdir(ROOT)).filter((name) => name.endsWith('.md'));
const problems = [];

for (const name of present) {
  const expected = declared[name];
  if (expected === undefined) {
    problems.push(`${name} nao pertence a doutrina — remova, ou proponha na factory`);
    continue;
  }
  if ((await digest(join(ROOT, name))) !== expected) {
    problems.push(`${name} foi editado neste projeto`);
  }
}

if (problems.length > 0) {
  console.error('A doutrina local divergiu da versao da factory:\n');
  for (const problem of problems) console.error(`  - ${problem}`);
  console.error(
    '\ndocs/padroes/ e somente leitura: o proximo `intelicity backend update` sobrescreve.\n' +
      'Para mudar a doutrina, abra uma pull request na factory — a correcao vale para todos os backends.\n' +
      'Para restaurar: git checkout -- docs/padroes/',
  );
  process.exitCode = 1;
} else {
  console.log(`Doutrina intacta (${present.length} documentos).`);
}

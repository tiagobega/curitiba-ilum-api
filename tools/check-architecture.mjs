/**
 * O gate de arquitetura (ADR 0021 da factory). Roda no `quality` e reprova o build quando:
 *
 *   1. um modulo tem pasta ou arquivo fora da estrutura da ADR 0016;
 *   2. um arquivo importa uma camada que nao pode importar;
 *   3. um modulo alcanca outro por fora da API publica (`index.ts`);
 *   4. dois modulos dependem um do outro em ciclo;
 *   5. uma entrada existe e nao esta no registro do canal;
 *   6. uma porta tem nome de CRUD, um placeholder de scaffold sobrou, ou uma rota nao declara
 *      autorizacao.
 *
 * Toda mensagem diz o arquivo, a regra e o que fazer. O gate e o mesmo em todo backend: se ele
 * estiver errado, corrija na factory, nunca aqui (docs/padroes/13-fronteiras-de-mudanca.md).
 */
import { readFile, readdir, stat } from 'node:fs/promises';
import { dirname, join, normalize, sep } from 'node:path';
import ts from 'typescript';

const SRC = 'src';
const MODULES = 'src/modules';

const CHANNELS = {
  http: { role: 'controller', service: 'src/apps/api' },
  workers: { role: 'worker', service: 'src/apps/worker' },
  jobs: { role: 'job', service: 'src/apps/job' },
  websocket: { role: 'gateway', service: 'src/apps/websocket' },
};
const DOMAIN_FOLDERS = {
  entities: ['.entity.ts'],
  'value-objects': ['.vo.ts'],
  ports: ['.repository.ts', '.port.ts'],
  events: ['.event.ts'],
  errors: ['.errors.ts'],
};
const FORBIDDEN_PACKAGES = [
  'fastify',
  '@fastify',
  'amqplib',
  '@aws-sdk',
  '@prisma',
  'pg',
  'mongodb',
  'oracledb',
];
const PLACEHOLDERS = [
  'Define domain invariants and properties from the approved spec',
  'Implement domain behavior',
  'Express domain queries, not generic CRUD',
];
const KEBAB = /^[a-z][a-z0-9-]*$/;
const MATRIX_HINT = 'Ver a matriz de dependencias em docs/padroes/02-camadas-e-comunicacao.md.';

const problems = [];
function report(file, rule, hint) {
  problems.push({ file: toPosix(file), rule, hint });
}

function toPosix(path) {
  return path.split(sep).join('/');
}

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

async function list(directory) {
  try {
    return await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') return [];
    throw error;
  }
}

async function walk(directory) {
  const entries = await list(directory);
  const nested = await Promise.all(
    entries.map((entry) =>
      entry.isDirectory() ? walk(join(directory, entry.name)) : [join(directory, entry.name)],
    ),
  );
  return nested.flat();
}

function stemOf(file, suffix) {
  const name = file.split('/').pop() ?? file;
  return name.endsWith(suffix) ? name.slice(0, -suffix.length) : undefined;
}

// ---------------------------------------------------------------------------------------------
// Imports
// ---------------------------------------------------------------------------------------------

function parseImports(source, fileName) {
  const sourceFile = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  const found = [];
  const visit = (node) => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      const typeOnly = ts.isImportDeclaration(node)
        ? Boolean(node.importClause?.isTypeOnly)
        : node.isTypeOnly ||
          Boolean(
            node.exportClause &&
            ts.isNamedExports(node.exportClause) &&
            node.exportClause.elements.length > 0 &&
            node.exportClause.elements.every((element) => element.isTypeOnly),
          );
      found.push({ specifier: node.moduleSpecifier.text, typeOnly });
    }
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length > 0 &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      found.push({ specifier: node.arguments[0].text, typeOnly: false });
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found;
}

/** O caminho relativo a raiz, em formato posix, para um import relativo; `undefined` para pacote. */
function resolveSpecifier(file, specifier) {
  if (!specifier.startsWith('.')) return undefined;
  const target = toPosix(normalize(join(dirname(file), specifier)));
  return target.replace(/\.js$/, '.ts');
}

function isForbiddenPackage(specifier) {
  return FORBIDDEN_PACKAGES.some((pkg) => specifier === pkg || specifier.startsWith(`${pkg}/`));
}

/** Onde o arquivo mora: camada, modulo e, para entradas, o canal. */
function locate(path) {
  const parts = path.split('/');
  if (parts[0] !== SRC) return { layer: 'outside' };
  if (parts[1] === 'core') return { layer: 'core' };
  if (parts[1] === 'apps') return { layer: 'apps' };
  if (parts[1] === 'infrastructure') return { layer: 'infrastructure' };
  if (parts[1] === 'composition') return { layer: 'composition' };
  if (parts[1] !== 'modules' || parts[2] === undefined) return { layer: 'root' };
  const module = parts[2];
  const rest = parts.slice(3);
  if (rest.length === 1) {
    return { layer: rest[0] === 'index.ts' ? 'index' : 'module-root', module };
  }
  if (rest[0] === 'domain') return { layer: 'domain', module };
  if (rest[0] === 'application') return { layer: 'application', module };
  if (rest[0] === 'adapters' && rest[1] === 'inbound') {
    return { layer: 'inbound', module, channel: rest[2] };
  }
  if (rest[0] === 'adapters' && rest[1] === 'outbound') {
    return { layer: 'outbound', module, folder: rest[2] };
  }
  return { layer: 'module-other', module };
}

const ALLOWED = {
  core: ['core'],
  domain: ['core', 'domain'],
  application: ['core', 'domain', 'application'],
  inbound: ['core', 'domain', 'application', 'inbound', 'apps'],
  outbound: ['core', 'domain', 'outbound', 'infrastructure'],
  'module-root': ['core', 'domain', 'application', 'inbound', 'outbound', 'module-root', 'index'],
  index: ['domain', 'application'],
  apps: ['core', 'infrastructure', 'apps'],
  infrastructure: ['core', 'infrastructure'],
};

function checkImport(file, where, target, typeOnly) {
  const to = locate(target);
  const otherModule = to.module !== undefined && to.module !== where.module;

  if (otherModule) {
    if (where.layer === 'composition') return;
    if (where.module === undefined) {
      report(file, `a camada ${where.layer} importa o modulo ${to.module}`, MATRIX_HINT);
      return;
    }
    if (to.layer !== 'index') {
      report(
        file,
        `importa ${target}, o interior do modulo ${to.module}`,
        `Um modulo so enxerga outro pela API publica. Declare uma porta em ${where.module}/domain/ports/ ` +
          `e implemente em adapters/outbound/modules/, chamando src/modules/${to.module}/index.ts (ADR 0018).`,
      );
      return;
    }
    const allowed =
      (where.layer === 'outbound' && where.folder === 'modules') ||
      (where.layer === 'inbound' && where.channel === 'workers');
    if (!allowed) {
      report(
        file,
        `importa a API publica do modulo ${to.module} fora de adapters/outbound/modules ou de um worker`,
        'A dependencia de outro modulo passa por uma porta do dominio, implementada em adapters/outbound/modules/ (ADR 0018).',
      );
    }
    return;
  }

  // A entrada recebe os casos de uso ja montados; o tipo deles vem da montagem, so como tipo.
  if (where.layer === 'inbound' && to.layer === 'module-root') {
    if (!typeOnly) {
      report(
        file,
        `importa a montagem do modulo como valor (${target})`,
        'A entrada recebe os casos de uso prontos: use `import type { <Modulo>UseCases }` (ADR 0016).',
      );
    }
    return;
  }

  const allow = ALLOWED[where.layer];
  if (allow === undefined) return;
  if (!allow.includes(to.layer)) {
    report(file, `a camada ${where.layer} nao pode importar ${to.layer} (${target})`, MATRIX_HINT);
    return;
  }
  if (where.layer === 'index') {
    const fromEvents = target.includes('/domain/events/');
    const fromApplication = target.includes('/application/');
    if (!fromEvents && !(fromApplication && typeOnly)) {
      report(
        file,
        `reexporta ${target}`,
        'A API publica exporta so os tipos de evento de domain/events e tipos (export type) de application. ' +
          'Entidade, porta e adapter ficam dentro do modulo (ADR 0015).',
      );
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Estrutura do modulo
// ---------------------------------------------------------------------------------------------

async function checkModuleStructure(module) {
  const root = `${MODULES}/${module}`;
  if (!KEBAB.test(module)) {
    report(
      root,
      'nome de modulo fora do padrao',
      'Use kebab-case, comecando por letra: gps, video-download.',
    );
  }
  for (const entry of await list(root)) {
    const path = `${root}/${entry.name}`;
    if (entry.isDirectory()) {
      if (!['domain', 'application', 'adapters'].includes(entry.name)) {
        report(
          path,
          'pasta fora da estrutura do modulo',
          'O modulo tem so domain/, application/ e adapters/ (ADR 0016).',
        );
      }
    } else if (![`${module}.module.ts`, 'index.ts'].includes(entry.name)) {
      report(
        path,
        'arquivo solto na raiz do modulo',
        `Na raiz ficam so ${module}.module.ts e index.ts (ADR 0016).`,
      );
    }
  }

  for (const entry of await list(`${root}/domain`)) {
    const path = `${root}/domain/${entry.name}`;
    const suffixes = DOMAIN_FOLDERS[entry.name];
    if (!entry.isDirectory() || suffixes === undefined) {
      report(
        path,
        'fora das pastas do dominio',
        `Use ${Object.keys(DOMAIN_FOLDERS).join(', ')} (ADR 0016).`,
      );
      continue;
    }
    for (const file of await walk(path)) {
      const posix = toPosix(file);
      if (!suffixes.some((suffix) => posix.endsWith(suffix))) {
        report(
          posix,
          `sufixo errado em domain/${entry.name}`,
          `Esta pasta aceita ${suffixes.join(' ou ')}.`,
        );
      }
    }
  }

  for (const entry of await list(`${root}/application`)) {
    if (entry.isDirectory() || !entry.name.endsWith('.usecase.ts')) {
      report(
        `${root}/application/${entry.name}`,
        'application aceita so casos de uso',
        'Um caso de uso por arquivo, <verbo>-<objeto>.usecase.ts. Utilitario tecnico vira porta em ' +
          'core/contracts com implementacao em infrastructure (ADR 0016).',
      );
    }
  }

  for (const entry of await list(`${root}/adapters`)) {
    if (!entry.isDirectory() || !['inbound', 'outbound'].includes(entry.name)) {
      report(
        `${root}/adapters/${entry.name}`,
        'adapters tem so inbound/ e outbound/',
        'Ver ADR 0016.',
      );
    }
  }

  await checkInbound(module, root);
  await checkOutbound(root);
}

async function checkInbound(module, root) {
  for (const channelEntry of await list(`${root}/adapters/inbound`)) {
    const channelPath = `${root}/adapters/inbound/${channelEntry.name}`;
    const channel = CHANNELS[channelEntry.name];
    if (!channelEntry.isDirectory() || channel === undefined) {
      report(
        channelPath,
        'canal desconhecido',
        `Os canais sao ${Object.keys(CHANNELS).join(', ')} (ADR 0019).`,
      );
      continue;
    }
    if (!(await exists(channel.service))) {
      report(
        channelPath,
        `o canal ${channelEntry.name} exige o servico ${channel.service}, que este backend nao tem`,
        'Adicione o servico (intelicity backend add service) ou remova o canal.',
      );
    }
    const registry = `${module}.${channelEntry.name}.ts`;
    const registryPath = `${channelPath}/${registry}`;
    const registrySource = (await exists(registryPath)) ? await readFile(registryPath, 'utf8') : '';
    const entries = await list(channelPath);
    const hasEntries = entries.some((entry) => entry.isDirectory() && entry.name !== 'common');
    if (hasEntries && registrySource === '') {
      report(
        channelPath,
        `falta o registro ${registry}`,
        'Toda entrada do canal e listada no registro (ADR 0016).',
      );
    }
    for (const entry of entries) {
      const path = `${channelPath}/${entry.name}`;
      if (!entry.isDirectory()) {
        if (entry.name !== registry) {
          report(
            path,
            'arquivo solto no canal',
            `No canal ficam o registro ${registry}, pastas de entrada e common/.`,
          );
        }
        continue;
      }
      if (entry.name === 'common') {
        for (const file of await walk(path)) {
          if (!file.endsWith('.dto.ts')) {
            report(toPosix(file), 'common/ aceita so fragmentos de DTO', 'Use <nome>.dto.ts.');
          }
        }
        continue;
      }
      if (!KEBAB.test(entry.name)) {
        report(
          path,
          'nome de entrada fora do padrao',
          'Use kebab-case: receive-os, reprocess-errors.',
        );
      }
      const entryFile = `${entry.name}.${channel.role}.ts`;
      const allowed = [entryFile, `${entry.name}.dto.ts`];
      const files = await list(path);
      for (const file of files) {
        if (file.isDirectory() || !allowed.includes(file.name)) {
          report(
            `${path}/${file.name}`,
            'fora do padrao da entrada',
            `A pasta tem so ${allowed.join(' e ')}.`,
          );
        }
      }
      if (!files.some((file) => file.name === entryFile)) {
        report(path, `falta ${entryFile}`, 'Toda pasta de entrada tem o ponto de entrada e o DTO.');
        continue;
      }
      const reference = `./${entry.name}/${entry.name}.${channel.role}.js`;
      if (registrySource !== '' && !registrySource.includes(reference)) {
        report(
          registryPath,
          `a entrada ${entry.name} nao esta no registro`,
          `Importe ${reference} e liste a entrada: uma entrada fora do registro nunca roda.`,
        );
      }
      if (channel.role === 'controller' || channel.role === 'gateway') {
        const source = await readFile(`${path}/${entryFile}`, 'utf8');
        if (!source.includes('authorization:')) {
          report(
            `${path}/${entryFile}`,
            'rota sem autorizacao declarada',
            'Declare `authorization`, usando PUBLIC quando a rota e deliberadamente aberta (ADR 0009).',
          );
        }
      }
    }
  }
}

async function checkOutbound(root) {
  const portStems = new Set();
  for (const file of await walk(`${root}/domain/ports`)) {
    const posix = toPosix(file);
    const repository = stemOf(posix, '.repository.ts');
    const port = stemOf(posix, '.port.ts');
    if (repository !== undefined) portStems.add(`${repository}.repository`);
    if (port !== undefined) portStems.add(port);
  }
  for (const folder of await list(`${root}/adapters/outbound`)) {
    const folderPath = `${root}/adapters/outbound/${folder.name}`;
    if (!folder.isDirectory() || !KEBAB.test(folder.name)) {
      report(
        folderPath,
        'outbound/ tem so pastas, uma por sistema',
        'Ex.: oracle/, http/, modules/, memory/ (ADR 0016).',
      );
      continue;
    }
    for (const file of await walk(folderPath)) {
      const posix = toPosix(file);
      const name = posix.split('/').pop() ?? posix;
      if (name.endsWith('.mapper.ts')) continue;
      const implementsPort = [...portStems].some((stem) => {
        if (!name.startsWith(`${stem}.`) || !name.endsWith('.ts')) return false;
        const implementation = name.slice(stem.length + 1, -'.ts'.length);
        return KEBAB.test(implementation);
      });
      if (!implementsPort) {
        report(
          posix,
          'adapter que nao implementa uma porta do modulo',
          'O nome e <porta>.<implementacao>.ts (os.repository.oracle.ts, road-snapper.osrm.ts) ou <nome>.mapper.ts.',
        );
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Execucao
// ---------------------------------------------------------------------------------------------

const sourceFiles = (await walk(SRC)).map(toPosix).filter((file) => file.endsWith('.ts'));
const modules = (await list(MODULES))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

for (const entry of await list(SRC)) {
  const structural = ['core', 'modules', 'apps', 'infrastructure', 'composition'];
  if (entry.isDirectory() && !structural.includes(entry.name)) {
    report(
      `${SRC}/${entry.name}`,
      'pasta fora da estrutura do backend',
      'Modulos moram em src/modules/; a raiz tem so core, modules, apps, infrastructure e composition (ADR 0015).',
    );
  }
}
for (const module of modules) await checkModuleStructure(module);

const moduleGraph = new Map(modules.map((module) => [module, new Set()]));
for (const file of sourceFiles) {
  if (file.endsWith('.test.ts')) {
    report(file, 'teste dentro de src/', 'Testes moram em tests/, espelhando src/.');
    continue;
  }
  const where = locate(file);
  const source = await readFile(file, 'utf8');
  const protectedLayer = ['core', 'domain', 'application'].includes(where.layer);
  for (const { specifier, typeOnly } of parseImports(source, file)) {
    if (protectedLayer && isForbiddenPackage(specifier)) {
      report(
        file,
        `a camada ${where.layer} importa o pacote ${specifier}`,
        'Regra nao conhece framework nem driver; quem conhece e o adapter (ADR 0016).',
      );
      continue;
    }
    const target = resolveSpecifier(file, specifier);
    if (target === undefined) continue;
    checkImport(file, where, target, typeOnly);
    const to = locate(target);
    if (where.module !== undefined && to.module !== undefined && to.module !== where.module) {
      moduleGraph.get(where.module)?.add(to.module);
    }
  }
  if (protectedLayer && PLACEHOLDERS.some((placeholder) => source.includes(placeholder))) {
    report(
      file,
      'placeholder de scaffold nao resolvido',
      'Escreva a regra a partir da spec aprovada.',
    );
  }
  const isPort =
    file.endsWith('.repository.ts') && (where.layer === 'domain' || where.layer === 'core');
  if (isPort && /\b(?:create|update|delete|findAll|find_all)\s*\(/.test(source)) {
    report(
      file,
      'porta com nome de CRUD',
      'Fale a lingua do dominio: findActiveByDocument, nao findAll (docs/padroes/04).',
    );
  }
  // Rotas registradas direto no Fastify (servicos e plugins) tambem declaram autorizacao.
  if (where.layer === 'apps' || where.layer === 'composition') {
    const registrations = source.matchAll(
      /\b(?:app|server|instance)\.(?:get|post|put|patch|delete|head|options)\s*\(/g,
    );
    for (const registration of registrations) {
      const tail = source.slice(registration.index, registration.index + 900);
      if (!tail.includes('authorization')) {
        report(
          file,
          'rota sem autorizacao declarada',
          'Declare `config: { authorization: ... }`, usando PUBLIC quando e deliberadamente aberta.',
        );
      }
    }
  }
}

// Ciclo entre modulos: A depende de B e B de A, direta ou indiretamente.
const visiting = new Set();
const finished = new Set();
function findCycle(module, path) {
  if (visiting.has(module)) return [...path.slice(path.indexOf(module)), module];
  if (finished.has(module)) return undefined;
  visiting.add(module);
  for (const next of moduleGraph.get(module) ?? []) {
    const cycle = findCycle(next, [...path, module]);
    if (cycle) return cycle;
  }
  visiting.delete(module);
  finished.add(module);
  return undefined;
}
for (const module of modules) {
  const cycle = findCycle(module, []);
  if (cycle) {
    report(
      `${MODULES}/${cycle[0]}`,
      `ciclo entre modulos: ${cycle.join(' -> ')}`,
      'Dois modulos que se chamam nos dois sentidos sao um modulo so, ou falta um modulo coordenador (ADR 0018).',
    );
    break;
  }
}

if (problems.length > 0) {
  const unique = [
    ...new Map(problems.map((problem) => [`${problem.file}|${problem.rule}`, problem])).values(),
  ];
  console.error(`Architecture violations (${String(unique.length)}):\n`);
  for (const problem of unique) {
    console.error(`${problem.file}\n  ${problem.rule}\n  ${problem.hint}\n`);
  }
  process.exitCode = 1;
} else {
  console.log('Architecture boundaries are valid.');
}

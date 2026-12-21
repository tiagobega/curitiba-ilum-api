// Cria uma peca do dominio dentro de um modulo que ja existe (ADR 0016).
//
// Caso de uso, porta, adapter e entradas (rota, worker, job, gateway) nascem pela CLI da factory,
// que tambem os registra: `intelicity backend add usecase|port|adapter|http-route|...`. Este script
// cobre o que nao precisa de registro: entidade, objeto de valor e evento.
//
// O dominio mora no modulo; nada nasce em `core/`. O que for compartilhado sobe para o core quando
// um SEGUNDO modulo precisar, e essa promocao e manual de proposito (docs/padroes/03-core.md).
//
// A entidade e o objeto de valor nascem com um marcador que o gate de arquitetura reprova ate ser
// substituido pelas invariantes da spec. O esqueleto nasce reprovado, e isso e intencional.

import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const [kind, moduleName, name] = process.argv.slice(2);

const KINDS = ['entity', 'value-object', 'event'];
if (!KINDS.includes(kind) || !moduleName || !name) {
  console.error('Uso: pnpm scaffold <entity|value-object|event> <modulo> <nome>');
  console.error('Exemplo: pnpm scaffold event pedidos pedido-criado');
  console.error('Caso de uso, porta e entradas: intelicity backend add --help');
  process.exit(2);
}

for (const value of [moduleName, name]) {
  if (!/^[a-z][a-z0-9-]*$/.test(value)) {
    console.error(`"${value}" precisa ser kebab-case.`);
    process.exit(2);
  }
}

const root = join('src', 'modules', moduleName);
try {
  await access(join(root, `${moduleName}.module.ts`));
} catch {
  console.error(
    `O modulo ${moduleName} nao existe em ${root}. Crie com \`intelicity backend add module ${moduleName}\`.`,
  );
  process.exit(2);
}

const pascal = (value) =>
  value
    .split('-')
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join('');
const className = pascal(name);

async function create(path, content) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content, { flag: 'wx' });
}

const MARKER = 'Define domain invariants and properties from the approved spec';
// De tests/modules/<modulo>/domain/<pasta>/ ate a raiz do repositorio.
const toRoot = '../../../../../';

if (kind === 'entity') {
  const file = `${name}.entity`;
  await create(
    join(root, 'domain', 'entities', `${file}.ts`),
    `/** ${MARKER}. */
export interface ${className}Props {
  readonly id: string;
}

/** Sem setter publico: mudanca de estado e metodo de negocio, que protege as invariantes. */
export class ${className} {
  private constructor(private readonly props: ${className}Props) {}

  static create(props: ${className}Props): ${className} {
    return new ${className}(props);
  }

  get id(): string {
    return this.props.id;
  }
}
`,
  );
  await create(
    join('tests', 'modules', moduleName, 'domain', 'entities', `${file}.test.ts`),
    `import { ${className} } from '${toRoot}src/modules/${moduleName}/domain/entities/${file}.js';

describe('${className}', () => {
  it('must be replaced by invariant examples from the spec', () => {
    expect(${className}.create({ id: 'id-1' }).id).toBe('id-1');
  });
});
`,
  );
}

if (kind === 'value-object') {
  const file = `${name}.vo`;
  await create(
    join(root, 'domain', 'value-objects', `${file}.ts`),
    `/** Valor sem identidade: dois iguais sao o mesmo. ${MARKER}. */
export class ${className} {
  private constructor(readonly value: string) {}

  static of(value: string): ${className} {
    return new ${className}(value);
  }

  equals(other: ${className}): boolean {
    return other.value === this.value;
  }
}
`,
  );
  await create(
    join('tests', 'modules', moduleName, 'domain', 'value-objects', `${file}.test.ts`),
    `import { ${className} } from '${toRoot}src/modules/${moduleName}/domain/value-objects/${file}.js';

describe('${className}', () => {
  it('must be replaced by invariant examples from the spec', () => {
    expect(${className}.of('a').equals(${className}.of('a'))).toBe(true);
  });
});
`,
  );
}

if (kind === 'event') {
  const file = `${name}.event`;
  const constant = `${name.replaceAll('-', '_').toUpperCase()}_EVENT`;
  const factory = className[0].toLowerCase() + className.slice(1);
  const eventName = `${moduleName}.${name}`;
  await create(
    join(root, 'domain', 'events', `${file}.ts`),
    `import type { Clock } from '../../../../core/contracts/clock.js';
import { createEvent, type DomainEvent } from '../../../../core/contracts/event-bus.js';
import type { IdGenerator } from '../../../../core/contracts/id-generator.js';

/** O nome e um fato no passado (ADR 0018). A versao sobe a cada mudanca incompativel do payload. */
export const ${constant} = '${eventName}';

/** Tipos simples, nunca a entidade: o assinante nao pode depender do interior deste modulo. */
export type ${className}Payload = Readonly<{ reference: string }>;

export function ${factory}(
  payload: ${className}Payload,
  ports: { readonly ids: IdGenerator; readonly clock: Clock },
): DomainEvent<${className}Payload> {
  return createEvent({ name: ${constant}, version: 1, payload }, ports);
}
`,
  );
  await create(
    join('tests', 'modules', moduleName, 'domain', 'events', `${file}.test.ts`),
    `import { ${factory} } from '${toRoot}src/modules/${moduleName}/domain/events/${file}.js';

describe('${eventName}', () => {
  it('carries the payload under its versioned name', () => {
    const event = ${factory}(
      { reference: 'ref-1' },
      { ids: { generate: () => 'id-1' }, clock: { now: () => new Date('2026-01-01T00:00:00.000Z') } },
    );

    expect(event).toMatchObject({ id: 'id-1', name: '${eventName}', version: 1 });
  });
});
`,
  );
  // O evento faz parte da API publica do modulo (ADR 0015): quem assina precisa do nome e do tipo.
  const index = join(root, 'index.ts');
  const marker = '// intelicity:public-api';
  const source = await readFile(index, 'utf8');
  if (!source.includes(marker)) {
    console.error(`O marcador \`${marker}\` nao existe em ${index}. Exporte o evento a mao.`);
    process.exit(1);
  }
  const line = `export { ${constant}, type ${className}Payload } from './domain/events/${file}.js';`;
  await writeFile(
    index,
    source.replace(marker, `${line}\n${marker}`).replace(/\nexport \{\};\n/, '\n'),
  );
}

console.log(
  `Criado ${kind} ${name} em src/modules/${moduleName}/domain com o teste correspondente. ` +
    'Rode `pnpm format` e substitua o exemplo pelo comportamento da spec.',
);

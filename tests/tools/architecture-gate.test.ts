import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

/**
 * O gate de arquitetura (ADR 0021) contra projetos de mentira. O CI prova que o gate aprova um
 * projeto limpo; estes testes provam que ele reprova cada violacao, com a mensagem certa.
 */
const GATE = resolve('tools/check-architecture.mjs');

const VALID: Record<string, string> = {
  'src/apps/api/http-route.ts': 'export const defineRoute = (route: unknown) => route;\n',
  'src/modules/orders/orders.module.ts':
    "import { CreateOrderUseCase } from './application/create-order.usecase.js';\n" +
    "import { ordersHttp } from './adapters/inbound/http/orders.http.js';\n" +
    "import type { OrderRepository } from './domain/ports/order.repository.js';\n" +
    'export interface OrdersDependencies { readonly orderRepository: OrderRepository }\n' +
    'function createUseCases(deps: OrdersDependencies) {\n' +
    '  return { createOrder: new CreateOrderUseCase(deps.orderRepository) };\n' +
    '}\n' +
    'export type OrdersUseCases = ReturnType<typeof createUseCases>;\n' +
    'export function createOrders(deps: OrdersDependencies) {\n' +
    '  const usecases = createUseCases(deps);\n' +
    "  return { name: 'orders', usecases, http: ordersHttp(usecases) };\n" +
    '}\n',
  'src/modules/orders/index.ts':
    "export type { CreateOrderUseCase } from './application/create-order.usecase.js';\n" +
    "export type { OrderCriado } from './domain/events/order-criado.event.js';\n",
  'src/modules/orders/domain/entities/order.entity.ts': 'export interface Order { id: string }\n',
  'src/modules/orders/domain/events/order-criado.event.ts':
    'export interface OrderCriado { id: string }\n',
  'src/modules/orders/domain/ports/order.repository.ts':
    "import type { Order } from '../entities/order.entity.js';\n" +
    'export interface OrderRepository { salvar(order: Order): Promise<void> }\n',
  'src/modules/orders/application/create-order.usecase.ts':
    "import type { OrderRepository } from '../domain/ports/order.repository.js';\n" +
    'export class CreateOrderUseCase { constructor(readonly repository: OrderRepository) {} }\n',
  'src/modules/orders/adapters/inbound/http/orders.http.ts':
    "import type { OrdersUseCases } from '../../../orders.module.js';\n" +
    "import { createOrderController } from './create-order/create-order.controller.js';\n" +
    'export function ordersHttp(usecases: OrdersUseCases) {\n' +
    '  return [createOrderController(usecases)];\n' +
    '}\n',
  'src/modules/orders/adapters/inbound/http/create-order/create-order.controller.ts':
    "import { defineRoute } from '../../../../../../apps/api/http-route.js';\n" +
    "import type { OrdersUseCases } from '../../../../orders.module.js';\n" +
    'export const createOrderController = (usecases: OrdersUseCases) =>\n' +
    "  defineRoute({ usecases, authorization: 'PUBLIC' });\n",
  'src/modules/orders/adapters/inbound/http/create-order/create-order.dto.ts':
    'export const createOrderBody = {};\n',
  'src/modules/orders/adapters/outbound/memory/order.repository.memory.ts':
    "import type { OrderRepository } from '../../../domain/ports/order.repository.js';\n" +
    'export class OrderRepositoryMemory implements OrderRepository {\n' +
    '  salvar(): Promise<void> { return Promise.resolve(); }\n' +
    '}\n',
};

function runGate(files: Record<string, string | null>) {
  const root = mkdtempSync(join(tmpdir(), 'architecture-gate-'));
  try {
    for (const [path, content] of Object.entries({ ...VALID, ...files })) {
      if (content === null) continue;
      const target = join(root, path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, content);
    }
    const result = spawnSync(process.execPath, [GATE], { cwd: root, encoding: 'utf8' });
    return { code: result.status, output: `${result.stdout}${result.stderr}` };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

describe('architecture gate', () => {
  it('accepts a module that follows the structure', () => {
    const result = runGate({});
    expect(result.output).toContain('Architecture boundaries are valid.');
    expect(result.code).toBe(0);
  });

  it.each([
    [
      'one module reaching into another',
      {
        'src/modules/estoque/estoque.module.ts': 'export const estoque = 1;\n',
        'src/modules/estoque/application/reservar.usecase.ts':
          "import type { Order } from '../../orders/domain/entities/order.entity.js';\n" +
          'export type Reserva = Order;\n',
      },
      'o interior do modulo orders',
    ],
    [
      'the domain importing infrastructure',
      {
        'src/infrastructure/clock.ts': 'export const now = () => new Date();\n',
        'src/modules/orders/domain/entities/order.entity.ts':
          "import { now } from '../../../../infrastructure/clock.js';\n" +
          'export interface Order { id: string }\nexport const criadoEm = now();\n',
      },
      'a camada domain nao pode importar infrastructure',
    ],
    [
      'the domain importing a driver',
      {
        'src/modules/orders/domain/ports/order.repository.ts':
          "import type { Pool } from 'pg';\nexport interface OrderRepository { pool: Pool }\n",
      },
      'importa o pacote pg',
    ],
    [
      'a helper living in application',
      { 'src/modules/orders/application/retry.ts': 'export const retry = 1;\n' },
      'application aceita so casos de uso',
    ],
    [
      'an entry missing from the registry',
      {
        'src/modules/orders/adapters/inbound/http/cancel-order/cancel-order.controller.ts':
          "export const cancel = { authorization: 'PUBLIC' };\n",
      },
      'a entrada cancel-order nao esta no registro',
    ],
    [
      'a route without authorization',
      {
        'src/modules/orders/adapters/inbound/http/create-order/create-order.controller.ts':
          'export const createOrderController = () => ({});\n',
      },
      'rota sem autorizacao declarada',
    ],
    [
      'a public API exporting an entity',
      {
        'src/modules/orders/index.ts':
          "export type { Order } from './domain/entities/order.entity.js';\n",
      },
      'reexporta',
    ],
    [
      'an outbound file that implements no port',
      {
        'src/modules/orders/adapters/outbound/oracle/helpers.ts': 'export const sql = 1;\n',
      },
      'adapter que nao implementa uma porta',
    ],
    [
      'a channel whose service the backend does not have',
      {
        'src/modules/orders/adapters/inbound/jobs/orders.jobs.ts': 'export const jobs = [];\n',
      },
      'o canal jobs exige o servico src/apps/job',
    ],
    [
      'an entry importing the module assembly as a value',
      {
        'src/modules/orders/adapters/inbound/http/create-order/create-order.controller.ts':
          "import { createOrders } from '../../../../orders.module.js';\n" +
          "export const createOrderController = { createOrders, authorization: 'PUBLIC' };\n",
      },
      'importa a montagem do modulo como valor',
    ],
    [
      'a folder outside the module structure',
      { 'src/modules/orders/helpers/format.ts': 'export const format = 1;\n' },
      'pasta fora da estrutura do modulo',
    ],
    [
      'a business folder outside src/modules',
      { 'src/orders-legacy/x.ts': 'export const x = 1;\n' },
      'pasta fora da estrutura do backend',
    ],
    [
      'a port named after CRUD',
      {
        'src/modules/orders/domain/ports/order.repository.ts':
          'export interface OrderRepository { findAll(): Promise<void> }\n',
      },
      'porta com nome de CRUD',
    ],
  ])('rejects %s', (_case, files, message) => {
    const result = runGate(files);
    expect(result.code).toBe(1);
    expect(result.output).toContain(message);
  });

  it('rejects modules that depend on each other in a cycle', () => {
    const port = (name: string) => `export interface ${name} { ask(): Promise<string> }\n`;
    const result = runGate({
      'src/modules/a/a.module.ts': 'export const a = 1;\n',
      'src/modules/a/index.ts': 'export {};\n',
      'src/modules/a/domain/ports/b-lookup.port.ts': port('BLookup'),
      'src/modules/a/adapters/outbound/modules/b-lookup.b.ts':
        "import type {} from '../../../../b/index.js';\nexport const fromB = 1;\n",
      'src/modules/b/b.module.ts': 'export const b = 1;\n',
      'src/modules/b/index.ts': 'export {};\n',
      'src/modules/b/domain/ports/a-lookup.port.ts': port('ALookup'),
      'src/modules/b/adapters/outbound/modules/a-lookup.a.ts':
        "import type {} from '../../../../a/index.js';\nexport const fromA = 1;\n",
    });
    expect(result.code).toBe(1);
    expect(result.output).toMatch(/ciclo entre modulos: (a -> b -> a|b -> a -> b)/);
  });
});

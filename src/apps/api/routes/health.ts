import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Readiness } from '../../../core/contracts/readiness.js';
import { PUBLIC } from '../authorization.js';

const livenessSchema = z.object({ status: z.literal('ok'), stage: z.string() });
const readinessSchema = z.object({
  status: z.enum(['ready', 'not_ready']),
  stage: z.string(),
  checks: z.array(z.object({ name: z.string(), status: z.enum(['up', 'down']) })),
});

export function registerHealthRoutes(
  app: FastifyInstance,
  stage: string,
  readiness: Readiness,
): void {
  app.get(
    '/health/live',
    {
      schema: {
        summary: 'Confere se o processo está vivo',
        description:
          'Responde enquanto o processo atende requisições, sem consultar dependência externa. ' +
          'É o que o orquestrador usa para reiniciar o container.',
        tags: ['health'],
        response: { 200: livenessSchema },
      },
      config: { authorization: PUBLIC },
    },
    () => ({
      status: 'ok' as const,
      stage,
    }),
  );

  app.get(
    '/health/ready',
    {
      schema: {
        summary: 'Confere se as dependências estão prontas',
        description:
          'Consulta cada dependência registrada. 503 quer dizer que alguma está fora: o balanceador ' +
          'tira a instância de rota até ela voltar.',
        tags: ['health'],
        response: { 200: readinessSchema, 503: readinessSchema },
      },
      config: { authorization: PUBLIC },
    },
    async (_request, reply) => {
      const report = await readiness.inspect();
      return reply.status(report.status === 'ready' ? 200 : 503).send({ ...report, stage });
    },
  );
}

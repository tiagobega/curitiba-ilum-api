import { randomUUID } from 'node:crypto';
import { parseJobArguments } from '../apps/job/job-arguments.js';
import { exitCodeOf, runJob } from '../apps/job/job-runner.js';
import { createContainer } from './container.js';
import { collectEntries, selectEntries } from './entries.js';
import { createModules } from './modules.js';
import { platformJobs } from './platform.js';

/**
 * Executa um job pelo nome e sai (ADR 0019). Quem agenda e algo de fora: cron, tarefa agendada,
 * EventBridge.
 *
 *   start:job conecta.reprocess-errors --since=2026-10-01
 *   start:job --list          os jobs e o horario declarado de cada um
 */
const container = createContainer();
const modules = createModules(container);
const jobs = collectEntries(
  [...modules.map((module) => module.jobs), platformJobs(container)],
  'job',
);
const [name, ...rest] = process.argv.slice(2);

if (name === undefined || name === '--list') {
  for (const job of jobs) {
    process.stdout.write(`${job.name}\t${job.schedule ?? '(manual)'}\n`);
  }
  await container.shutdown();
} else {
  const [job] = selectEntries(jobs, [name], 'job');
  if (job === undefined) throw new Error(`Unknown job: ${name}`);
  const controller = new AbortController();
  const abort = () => {
    controller.abort(new Error('Job interrupted by signal'));
  };
  process.once('SIGTERM', abort);
  process.once('SIGINT', abort);

  const runId = process.env.JOB_RUN_ID ?? randomUUID();
  try {
    const outcome = await runJob(job, parseJobArguments(rest), {
      logger: container.logger,
      lock: container.lock,
      runId,
      correlationId: process.env.CORRELATION_ID ?? runId,
      signal: controller.signal,
    });
    // Sem servico worker, o job entrega o que publicou antes de sair (ADR 0020).
    await container.relay?.drainAll();
    process.exitCode = controller.signal.aborted ? 130 : exitCodeOf(outcome);
  } finally {
    await container.shutdown();
  }
}

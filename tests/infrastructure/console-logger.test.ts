import { ConsoleLogger } from '../../src/infrastructure/observability/console-logger.js';

describe('ConsoleLogger', () => {
  it('writes structured logs and redacts sensitive fields', () => {
    const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const logger = new ConsoleLogger('test-service');

    logger.debug('debug');
    logger.info('info', {
      document: '123',
      safe: 'value',
      nested: { accessToken: 'private', cpf: '123', city: 'Recife' },
    });
    logger.warn('warn');
    logger.error('error');

    expect(write).toHaveBeenCalledTimes(4);
    expect(write.mock.calls[1]?.[0]).toContain('"document":"[REDACTED]"');
    expect(write.mock.calls[1]?.[0]).toContain('"safe":"value"');
    expect(write.mock.calls[1]?.[0]).toContain('"accessToken":"[REDACTED]"');
    expect(write.mock.calls[1]?.[0]).toContain('"cpf":"[REDACTED]"');
    expect(write.mock.calls[1]?.[0]).toContain('"city":"Recife"');
    write.mockRestore();
  });
});

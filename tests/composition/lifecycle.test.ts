import { Lifecycle } from '../../src/composition/lifecycle.js';

describe('Lifecycle', () => {
  it('closes resources once and in reverse registration order', async () => {
    const closed: string[] = [];
    const lifecycle = new Lifecycle();
    lifecycle.registerShutdown('database', () => void closed.push('database'));
    lifecycle.registerShutdown('broker', () => void closed.push('broker'));

    await Promise.all([lifecycle.shutdown(), lifecycle.shutdown()]);

    expect(closed).toEqual(['broker', 'database']);
  });
});

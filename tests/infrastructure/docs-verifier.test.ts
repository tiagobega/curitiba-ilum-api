import { createHash } from 'node:crypto';
import { DocsBasicAuthenticationVerifier } from '../../src/infrastructure/auth/docs/verifier.js';

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const basic = (user: string, password: string) =>
  `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`;

describe('DocsBasicAuthenticationVerifier', () => {
  const verifier = new DocsBasicAuthenticationVerifier('docs', [sha256('nova'), sha256('antiga')]);

  it('accepts the current and the previous password while the rotation lasts', async () => {
    await expect(verifier.verify({ authorization: basic('docs', 'nova') })).resolves.toMatchObject({
      subject: 'docs',
    });
    await expect(
      verifier.verify({ authorization: basic('docs', 'antiga') }),
    ).resolves.toBeDefined();
  });

  it('rejects a wrong user, a wrong password and a missing credential', async () => {
    await expect(verifier.verify({ authorization: basic('outro', 'nova') })).rejects.toThrow();
    await expect(verifier.verify({ authorization: basic('docs', 'errada') })).rejects.toThrow();
    await expect(verifier.verify({})).rejects.toThrow();
  });

  it('requires at least one password digest', () => {
    expect(() => new DocsBasicAuthenticationVerifier('docs', [])).toThrow();
  });
});

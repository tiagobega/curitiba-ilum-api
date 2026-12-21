import { BasicAuthenticationVerifier } from '../../src/infrastructure/auth/basic/verifier.js';

const verifier = new BasicAuthenticationVerifier('front', 'p'.repeat(32));
const header = (credentials: string) => `Basic ${Buffer.from(credentials).toString('base64')}`;

describe('BasicAuthenticationVerifier', () => {
  it('accepts the configured credential', async () => {
    await expect(
      verifier.verify({ authorization: header(`front:${'p'.repeat(32)}`) }),
    ).resolves.toMatchObject({ subject: 'front' });
  });

  it.each([
    ['wrong user', `other:${'p'.repeat(32)}`],
    ['wrong password', 'front:wrong'],
    ['no separator', 'front'],
    ['non ASCII', 'fronté:sénha'],
  ])('rejects %s', async (_case, credentials) => {
    await expect(verifier.verify({ authorization: header(credentials) })).rejects.toThrow(
      'Invalid Basic credentials.',
    );
  });

  it('rejects a request without Basic credentials', async () => {
    await expect(verifier.verify({})).rejects.toThrow('Invalid Basic credentials.');
  });
});

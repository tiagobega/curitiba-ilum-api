import { createHash, timingSafeEqual } from 'node:crypto';

import type {
  AuthenticationRequest,
  AuthenticationVerifier,
} from '../../../core/contracts/authentication-verifier.js';

function matches(left: string, right: string): boolean {
  const leftHash = createHash('sha256').update(left).digest();
  const rightHash = createHash('sha256').update(right).digest();
  return timingSafeEqual(leftHash, rightHash);
}

export class BasicAuthenticationVerifier implements AuthenticationVerifier {
  constructor(
    private readonly username: string,
    private readonly password: string,
  ) {}

  verify(request: AuthenticationRequest) {
    const encoded = request.authorization?.match(/^Basic (.+)$/iu)?.[1];
    const decoded = encoded ? Buffer.from(encoded, 'base64').toString('utf8') : '';
    const separator = decoded.indexOf(':');
    const username = separator >= 0 ? decoded.slice(0, separator) : '';
    const password = separator >= 0 ? decoded.slice(separator + 1) : '';
    // As duas comparações rodam sempre: com `||`, usuário errado faria uma e usuário certo com
    // senha errada faria duas, e a diferença de tempo revelaria quais usuários existem.
    const usernameMatches = matches(username, this.username);
    const passwordMatches = matches(password, this.password);
    if (!usernameMatches || !passwordMatches) {
      return Promise.reject(new Error('Invalid Basic credentials.'));
    }
    return Promise.resolve({ subject: username, groups: [], scopes: new Set<string>() });
  }
}

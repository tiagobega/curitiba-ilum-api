import { createHash, timingSafeEqual } from 'node:crypto';

import type {
  AuthenticationRequest,
  AuthenticationVerifier,
} from '../../../core/contracts/authentication-verifier.js';

function sha256(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/**
 * Login do /docs em HOMOLOG e PROD (ADR 0037 da factory), separado do das rotas.
 *
 * O navegador so manda credencial que ele sabe pedir, e ele sabe pedir Basic. As rotas continuam com
 * a autenticacao do projeto: a senha do /docs nao autentica rota nenhuma, e a credencial das rotas
 * nao abre o /docs. O servidor guarda so o SHA-256 da senha, e aceita mais de um para a troca.
 */
export class DocsBasicAuthenticationVerifier implements AuthenticationVerifier {
  private readonly usernameDigest: Buffer;
  private readonly passwordDigests: readonly Buffer[];

  constructor(username: string, passwordSha256: readonly string[]) {
    if (passwordSha256.length === 0) throw new Error('At least one password digest is required.');
    this.usernameDigest = sha256(username);
    this.passwordDigests = passwordSha256.map((digest) => Buffer.from(digest, 'hex'));
  }

  verify(request: AuthenticationRequest) {
    const encoded = request.authorization?.match(/^Basic (.+)$/iu)?.[1];
    const decoded = encoded ? Buffer.from(encoded, 'base64').toString('utf8') : '';
    const separator = decoded.indexOf(':');
    const username = separator >= 0 ? decoded.slice(0, separator) : '';
    const password = separator >= 0 ? decoded.slice(separator + 1) : '';
    // Todas as comparacoes rodam sempre: parar na primeira que casa mediria, pelo tempo, qual
    // digest e o atual e se o usuario existe.
    const usernameMatches = timingSafeEqual(sha256(username), this.usernameDigest);
    const passwordDigest = sha256(password);
    let passwordMatches = false;
    for (const digest of this.passwordDigests) {
      passwordMatches = timingSafeEqual(passwordDigest, digest) || passwordMatches;
    }
    if (!usernameMatches || !passwordMatches) {
      return Promise.reject(new Error('Invalid documentation credentials.'));
    }
    return Promise.resolve({ subject: username, groups: [], scopes: new Set<string>() });
  }
}

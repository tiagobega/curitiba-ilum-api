import type { FastifyRequest } from 'fastify';
import type { AuthenticatedPrincipal } from '../../core/contracts/authenticated-principal.js';
import { ForbiddenError, UnauthorizedError } from '../../core/errors/application-error.js';

/**
 * Autorizacao e declarada por rota e negada por omissao.
 *
 * Rota sem `authorization` no config e recusada em tempo de execucao e reprovada pelo gate de
 * arquitetura. Esquecer de decidir quem pode chamar deixou de ser silencioso.
 */
export interface AuthorizationRule {
  readonly description: string;
  readonly public: boolean;
  authorize(principal: AuthenticatedPrincipal | undefined): void;
}

declare module 'fastify' {
  interface FastifyContextConfig {
    /**
     * A regra de autorizacao da rota. Opcional no tipo e obrigatoria na pratica: rota sem regra e
     * negada em runtime e reprovada pelo gate de arquitetura. Declarar aqui e o que permite ao
     * TypeScript aceitar `config: { authorization: ... }` em qualquer rota, inclusive nos modulos.
     */
    authorization?: AuthorizationRule;
  }
}

/** Rota deliberadamente aberta. Exige opt-in explicito para nao existir por descuido. */
export const PUBLIC: AuthorizationRule = {
  description: 'public',
  public: true,
  authorize: () => undefined,
};

/** Qualquer credencial valida serve. Use quando o recurso e realmente comum a todo autenticado. */
export const AUTHENTICATED: AuthorizationRule = {
  description: 'authenticated',
  public: false,
  authorize: (principal) => {
    if (!principal) throw new UnauthorizedError('Authentication required.');
  },
};

function deny(principal: AuthenticatedPrincipal | undefined, needed: string): never {
  if (!principal) throw new UnauthorizedError('Authentication required.');
  // A mensagem nomeia o que faltou, mas nunca o que o chamador possui: dizer os escopos que ele tem
  // entrega o mapa de permissoes do servico para quem esta sondando.
  throw new ForbiddenError(`Missing required ${needed}.`);
}

/** Exige todos os escopos informados. */
export function requireScopes(...scopes: readonly string[]): AuthorizationRule {
  if (scopes.length === 0) throw new Error('requireScopes needs at least one scope.');
  return {
    description: `scopes: ${scopes.join(', ')}`,
    public: false,
    authorize: (principal) => {
      if (!principal || !scopes.every((scope) => principal.scopes.has(scope))) {
        deny(principal, `scope(s): ${scopes.join(', ')}`);
      }
    },
  };
}

/** Exige pertencer a pelo menos um dos grupos informados. */
export function requireAnyGroup(...groups: readonly string[]): AuthorizationRule {
  if (groups.length === 0) throw new Error('requireAnyGroup needs at least one group.');
  return {
    description: `any group: ${groups.join(', ')}`,
    public: false,
    authorize: (principal) => {
      if (!principal || !groups.some((group) => principal.groups.includes(group))) {
        deny(principal, `group(s): ${groups.join(', ')}`);
      }
    },
  };
}

/** Combina regras: todas precisam passar. */
export function all(...rules: readonly AuthorizationRule[]): AuthorizationRule {
  return {
    description: rules.map((rule) => rule.description).join(' and '),
    public: false,
    authorize: (principal) => {
      for (const rule of rules) rule.authorize(principal);
    },
  };
}

export function ruleOf(request: FastifyRequest): AuthorizationRule | undefined {
  return request.routeOptions.config.authorization;
}

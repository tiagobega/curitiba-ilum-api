import {
  all,
  AUTHENTICATED,
  PUBLIC,
  requireAnyGroup,
  requireScopes,
  type AuthorizationRule,
} from '../../../src/apps/api/authorization.js';
import type { AuthenticatedPrincipal } from '../../../src/core/contracts/authenticated-principal.js';

function principal(scopes: string[] = [], groups: string[] = []): AuthenticatedPrincipal {
  return { subject: 'user-1', groups, scopes: new Set(scopes) };
}

function denialOf(rule: AuthorizationRule, who: AuthenticatedPrincipal | undefined): Error {
  try {
    rule.authorize(who);
  } catch (error) {
    return error as Error;
  }
  throw new Error('The rule allowed the call when it should have denied it.');
}

function allows(rule: AuthorizationRule, who: AuthenticatedPrincipal | undefined): boolean {
  try {
    rule.authorize(who);
    return true;
  } catch {
    return false;
  }
}

describe('authorization rules', () => {
  it('lets a public route through without any principal', () => {
    expect(PUBLIC.public).toBe(true);
    expect(allows(PUBLIC, undefined)).toBe(true);
  });

  it('requires a principal when the route is merely authenticated', () => {
    expect(denialOf(AUTHENTICATED, undefined)).toMatchObject({ code: 'UNAUTHORIZED' });
    expect(allows(AUTHENTICATED, principal())).toBe(true);
  });

  it('demands every declared scope', () => {
    const rule = requireScopes('order:read', 'order:write');

    expect(allows(rule, principal(['order:read', 'order:write']))).toBe(true);
    expect(denialOf(rule, principal(['order:read']))).toMatchObject({ code: 'FORBIDDEN' });
  });

  it('accepts any one of the declared groups', () => {
    const rule = requireAnyGroup('operations', 'support');

    expect(allows(rule, principal([], ['support']))).toBe(true);
    expect(denialOf(rule, principal([], ['finance']))).toMatchObject({ code: 'FORBIDDEN' });
  });

  it('answers 401 instead of 403 when there is no principal at all', () => {
    // Quem nao se identificou precisa saber que falta credencial, nao que falta permissao.
    expect(denialOf(requireScopes('order:read'), undefined)).toMatchObject({
      code: 'UNAUTHORIZED',
    });
  });

  it('never names the scopes the caller already holds', () => {
    // Dizer o que o chamador tem entrega o mapa de permissoes do servico para quem esta sondando.
    const denial = denialOf(requireScopes('order:write'), principal(['secret:scope']));

    expect(denial.message).toContain('order:write');
    expect(denial.message).not.toContain('secret:scope');
  });

  it('combines rules so that every one of them must pass', () => {
    const rule = all(requireScopes('order:read'), requireAnyGroup('operations'));

    expect(allows(rule, principal(['order:read'], ['operations']))).toBe(true);
    expect(denialOf(rule, principal(['order:read'], ['finance']))).toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('refuses to build a rule that would allow everything', () => {
    expect(() => requireScopes()).toThrow();
    expect(() => requireAnyGroup()).toThrow();
  });
});

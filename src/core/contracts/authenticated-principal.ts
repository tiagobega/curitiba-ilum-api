export interface AuthenticatedPrincipal {
  subject: string;
  groups: readonly string[];
  scopes: ReadonlySet<string>;
  /**
   * Tipo do token do Gates (`access` ou `id`). O Gates aceita os dois; a rota que so deve atender
   * token de acesso (chamada maquina a maquina, scopes) confere aqui. Ausente em Basic e API key.
   */
  tokenUse?: 'access' | 'id';
}

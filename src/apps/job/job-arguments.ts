/**
 * Le os argumentos de linha de comando de um job: `--chave=valor` e `--flag`.
 *
 * O resultado e sempre texto (ou `true`), e quem converte e valida e o DTO do job: a regra de que
 * uma data e uma data mora no contrato da entrada, nao no parser.
 */
export function parseJobArguments(argv: readonly string[]): Record<string, string | true> {
  const result: Record<string, string | true> = {};
  for (const argument of argv) {
    const match = /^--([a-z][a-z0-9-]*)(?:=(.*))?$/.exec(argument);
    if (!match?.[1]) {
      throw new Error(`Invalid job argument "${argument}". Use --name=value or --flag.`);
    }
    const key = match[1].replaceAll('-', '_');
    result[key] = match[2] ?? true;
  }
  return result;
}

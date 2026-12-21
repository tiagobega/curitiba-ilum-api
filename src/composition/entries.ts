/**
 * Coleta e escolha das entradas dos modulos pelo nome (ADR 0019 da factory).
 *
 * Todo nome e `<modulo>.<entrada>` e e unico no backend: e por ele que se escolhe o que sobe em cada
 * processo, e e ele que aparece em todo log e toda metrica.
 */
interface Named {
  readonly name: string;
}

const ENTRY_NAME = /^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/;

/** Junta as entradas de um canal e recusa nome fora do padrao ou repetido. */
export function collectEntries<Entry extends Named>(
  groups: readonly (readonly Entry[] | undefined)[],
  kind: string,
): readonly Entry[] {
  const entries = groups.flatMap((group) => group ?? []);
  const seen = new Set<string>();
  for (const entry of entries) {
    if (!ENTRY_NAME.test(entry.name)) {
      throw new Error(`The ${kind} "${entry.name}" must be named <module>.<entry>, in kebab-case.`);
    }
    if (seen.has(entry.name)) throw new Error(`Two ${kind}s are named "${entry.name}".`);
    seen.add(entry.name);
  }
  return entries;
}

/** As entradas pedidas, na ordem pedida. Nome desconhecido impede o processo de subir. */
export function selectEntries<Entry extends Named>(
  entries: readonly Entry[],
  names: readonly string[],
  kind: string,
): readonly Entry[] {
  const byName = new Map(entries.map((entry) => [entry.name, entry]));
  const unknown = names.filter((name) => !byName.has(name));
  if (unknown.length > 0) {
    const valid = entries.map((entry) => entry.name).join(', ') || '(none)';
    throw new Error(`Unknown ${kind}: ${unknown.join(', ')}. Valid ${kind}s: ${valid}.`);
  }
  return names.flatMap((name) => {
    const entry = byName.get(name);
    return entry === undefined ? [] : [entry];
  });
}

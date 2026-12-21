import type { Container } from './container.js';
import type { ModuleDefinition } from './module-definition.js';
// intelicity:module-imports
// ^ `intelicity backend add module` insere os imports dos módulos logo acima deste marcador.
//   Não remova os marcadores `intelicity:`: sem eles o comando não sabe onde escrever.

/**
 * Os módulos de negócio do backend.
 *
 * Este arquivo é do time — módulo é conteúdo do projeto, não do template (ADR 0012). Aqui o
 * composition root escolhe a implementação de cada porta e liga os módulos entre si: o adapter que
 * implementa a porta de um módulo chamando a API pública de outro recebe aqui o caso de uso dele
 * (ADR 0018). Cada módulo é montado uma vez, e todos os serviços usam a mesma montagem.
 */
export function createModules(core: Container): readonly ModuleDefinition[] {
  core.logger.debug('modules.creating');
  // intelicity:module-registrations
  return [
    // intelicity:module-list
  ];
}

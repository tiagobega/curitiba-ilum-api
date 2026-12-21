import { collectEntries, selectEntries } from '../../src/composition/entries.js';

const entries = [{ name: 'conecta.os-received' }, { name: 'conecta.enrichment' }];

describe('module entries', () => {
  it('collects every module entry of a channel', () => {
    expect(collectEntries([entries, undefined, [{ name: 'recape.planejar' }]], 'worker')).toEqual([
      ...entries,
      { name: 'recape.planejar' },
    ]);
  });

  it('refuses a name outside <module>.<entry> and a repeated name', () => {
    expect(() => collectEntries([[{ name: 'OsRecebida' }]], 'worker')).toThrow(/<module>.<entry>/);
    expect(() => collectEntries([entries, [{ name: 'conecta.os-received' }]], 'worker')).toThrow(
      /Two workers/,
    );
  });

  it('selects by name and lists the valid names when one is unknown', () => {
    expect(selectEntries(entries, ['conecta.enrichment'], 'worker')).toEqual([entries[1]]);
    expect(() => selectEntries(entries, ['conecta.nao-existe'], 'worker')).toThrow(
      /conecta.os-received, conecta.enrichment/,
    );
  });
});

import './shim/node-env.mjs';
import assert from './shim/assert.mjs';

// The methods citation-phoenix wraps in the Zotero client, called the way Zotero 10 calls them, and the field sync.
globalThis.Zotero = { debug() {}, logError(e) { throw e; } };
const { Patcher } = await import('../lib/services/patcher.mjs');

// ---- the info box: removeCreator(index, creatorRow), moveCreator(index, dir, newIndex, skipSave), modifyCreator
const calls = [];
const proto = {
  async removeCreator(index, creatorRow) { creatorRow.contains(null); calls.push(['remove', index, creatorRow.id]); },
  moveCreator(index, dir, newIndex, skipSave) { calls.push(['move', index, dir, newIndex, skipSave]); },
  modifyCreator(index, fields) { calls.push(['modify', index]); return true; },
  render() {},
  showEditor() {},
};
const patcher = new Patcher({ abbrevService: {} });
patcher._patchInfoBoxPrototype(proto);
const row = { id: 'row0', contains: () => false, closest: () => row, getAttribute: () => null, querySelector: () => null };
const box = Object.assign(Object.create(proto), { item: { numCreators: () => 2 }, querySelector: () => null, querySelectorAll: () => [] });

await box.removeCreator(1, row);
assert.deepEqual(calls.pop(), ['remove', 1, 'row0'], 'the "-" button reaches Zotero with the creator row');
box.moveCreator(0, null, 2, true);
assert.deepEqual(calls.pop(), ['move', 0, null, 2, true], 'reordering passes every argument');
box.moveCreator(0, null, 5);
assert.equal(calls.pop()[3], 2, 'a drop past the native creators is clamped to their end');

// a creator kept in Extra: "-" removes it from Extra (mouse or keyboard), and it cannot be reordered
const removed = [];
patcher._removeStoredExtraPersonAtIndex = (item, type, i) => removed.push([type.key, i]);
patcher._extraPersonTypes = [{ key: 'commenter' }];
const extraRow = { closest: () => extraRow, getAttribute: (n) => ({ 'data-ibcslm-extra-person-type': 'commenter', 'data-ibcslm-extra-person-index': '0' })[n] || null, parentNode: { removeChild() {} } };
let saved = 0;
const box2 = Object.assign(Object.create(proto), { item: { numCreators: () => 1, saveTx: async () => { saved++; } }, saveOnEdit: true, querySelector: () => ({ closest: () => extraRow }), querySelectorAll: () => [] });
await box2.removeCreator(1, extraRow);
assert.deepEqual(removed, [['commenter', 0]], 'the Extra creator is removed');
assert.equal(saved, 1, 'and the item saved');
assert.equal(calls.length, 0, 'without touching the native creators');
box2.moveCreator(1, 'up');
assert.equal(calls.length, 0, 'an Extra creator is not reordered');

// ---- the field sync: a field the user clears stays cleared; a value found only in Extra still fills the field
const jur = {
  getMLZExtraFields: (e) => (e ? JSON.parse(e) : null), getMLZJurisdiction: () => '', fromItem: () => '',
  updateMLZExtraField: (e, k, v) => { const o = e ? JSON.parse(e) : {}; if (v) o[k] = v; else delete o[k]; return JSON.stringify(o); },
  updateMLZJurisdiction: (e) => e,
};
function sync(fields, id) {
  const item = { id, itemTypeID: 1, deleted: false, getField: (n) => fields[n] || '', setField: (n, v) => { fields[n] = v; }, saveTx: async () => {} };
  const p = new Patcher({
    abbrevService: { normalizeKey: (v) => String(v || '').toLowerCase(), formatJurisdictionDisplay: (v) => v },
    jurisdiction: jur, caseCourtMapper: { mapCaseCourt: () => null },
    schemaConfig: { getFieldDefinitionsForItemType: () => [{ field: 'archive' }] },
  });
  Object.assign(p, { _getItemTypeName: () => 'case', _getZoteroItemByAnyID: () => item, _resolveNativeFieldName: (t, f) => f, _upgradeGenericCourtKey: () => '' });
  const run = async () => { await p._syncCaseReporterFromFieldsAndMLZ(id); await p._syncSchemaConfiguredFields(id); };
  return { p, item, run };
}

const a = { court: 'ca9', archive: 'PACER', extra: '' };
const s = sync(a, 1);
await s.run();
a.court = ''; a.archive = '';
await s.run();
await s.run();
assert.equal(a.court, '', 'a cleared Court is not restored');
assert.equal(a.archive, '', 'a cleared schema field is not restored');
assert.equal(a.extra, '{}', 'and the copies in Extra are removed');

// seen only by the info pane (just after a restart), then cleared
const b = { court: 'ca9', archive: 'PACER', extra: '{"court":"ca9","archive":"PACER"}' };
const t = sync(b, 2);
t.p._rememberNativeValues(t.item);
b.court = ''; b.archive = '';
t.p._rememberNativeValues(t.item); // the pane redraws before the sync runs
await t.run();
assert.equal(b.court + b.archive, '', 'cleared after only having been displayed');

// values that arrive only in Extra still fill empty fields
const c = { court: '', archive: '', extra: '{"court":"ca9","archive":"PACER"}' };
const u = sync(c, 3);
u.p._rememberNativeValues(u.item);
await u.run();
assert.equal(c.court, 'ca9', 'Court filled from Extra');
assert.equal(c.archive, 'PACER', 'schema field filled from Extra');

console.log('client patch tests passed');

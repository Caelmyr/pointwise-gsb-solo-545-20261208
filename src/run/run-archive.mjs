import { mark, restore } from '../archive.mjs';
import { rebuild, initial, cleanParams } from './engine.mjs';
import { ready } from '../orders.mjs';

// Run-level archives keep the exact original yard journal (card + real shunt
// entries), the practice parameters and the real action history. Reopening
// rebuilds every physical quantity from scratch: passed-in positions,
// pressures, contacts or outcome flags are never trusted.
export function bundleRun(state) {
  const log = {
    format: 'Loop Siding/run-1',
    card: state.yard.card,
    entries: state.yard.entries,
    params: state.params,
    commands: state.history,
  };
  return { ...log, key: mark(log) };
}

export function restoreRun(data) {
  if (!data || typeof data !== 'object') throw new Error('Invalid run archive');
  if (data.format !== 'Loop Siding/run-1') throw new Error('Unknown run archive format');
  // Canonical log: unknown fields (forged positions, outcome flags, cached
  // contacts) are dropped before any verification.
  const original = {
    format: data.format,
    card: data.card,
    entries: data.entries,
    params: data.params,
    commands: data.commands,
  };
  if (!Array.isArray(original.entries) || !Array.isArray(original.commands)) {
    throw new Error('Run archive is missing its histories');
  }
  if (original.commands.length > 256) throw new Error('Too many recorded beats');
  const params = cleanParams(original.params);
  // Rebuild every physical quantity from the genuine original manifest and
  // replay the action history. Then check the file key against the freshly
  // re-bundled canonical log: a forged extra field is simply ignored, while a
  // tampered canonical log cannot produce the stored key (key or no key).
  const rebuilt = rebuild(original.card, original.entries, params, original.commands);
  if (bundleRun(rebuilt).key !== data.key) throw new Error('Invalid run archive checksum');
  return rebuilt;
}

// Accept either a run archive or an original yard archive. Yard archives are
// verified by the original machinery before a fresh level is built from them.
export function openAny(data) {
  if (data && data.format === 'Loop Siding/run-1') return { kind: 'run', state: restoreRun(data) };
  if (data && data.format === 'Loop Siding/1') {
    const yard = restore(data); // original checksum + replay verification
    if (!ready(yard)) throw new Error('Yard is not staged A, B, D, C on Dock yet');
    return { kind: 'yard', state: initial(yard), card: data.card, entries: data.entries };
  }
  throw new Error('Unrecognised archive');
}

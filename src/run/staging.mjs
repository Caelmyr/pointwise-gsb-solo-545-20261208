import { push, start } from '../journal.mjs';

// The exact eight-transfer staging sequence from the brief:
// Buffer->Foundry, Buffer->Dock, Foundry->Buffer, Buffer->Dock,
// Foundry->Buffer, Buffer->Dock, Foundry->Buffer, Buffer->Dock.
export const EIGHT_SHUNTS = Object.freeze([
  [1, 0], [1, 2], [0, 1], [1, 2],
  [0, 1], [1, 2], [0, 1], [1, 2],
]);

export function stagedYard(card) {
  return EIGHT_SHUNTS.reduce((record, [from, to]) => push(record, from, to), start(card));
}

// Replay an arbitrary shunt list (e.g. a reopened yard archive) so the run
// page can stage any genuine manifest, never one faked from a ready flag.
export function yardFromEntries(card, entries) {
  return entries.reduce((record, move) => push(record, move.from, move.to), start(card));
}

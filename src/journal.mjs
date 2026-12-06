import { load } from './stock.mjs';
import { shunt } from './yard.mjs';
export function start(card) {
  return {...load(card),entries:[]};
}
export function push(record, from, to) {
  const {position,entry}=shunt(record,from,to);
  return {...position,entries:[...record.entries,entry]};
}
export function restoreTrack(card,moves) {
  if (!Array.isArray(moves) || moves.length>160) throw new Error('Invalid number of shunts');
  return moves.reduce((record,move)=>push(record,move.from,move.to),start(card));
}

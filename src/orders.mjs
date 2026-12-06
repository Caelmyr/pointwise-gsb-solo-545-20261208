import { train } from './stock.mjs';
import { shunt, valid } from './yard.mjs';
export function moves(record) {
  return record.lines.flatMap((_,from)=>record.lines.flatMap((__,to)=> {
    if (!valid(record.lines,from,to)) return [];
    return [shunt(record,from,to).entry];
  }));
}
export function ready(record) {
  return record.lines[0].length===0 && record.lines[1].length===0 &&
    record.lines[2].map(car=>car.id).join('')===train.join('');
}

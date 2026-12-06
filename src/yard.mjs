import { capacities } from './stock.mjs';
export function valid(lines, from, to) {
  return Number.isInteger(from) && Number.isInteger(to) && from!==to &&
    Boolean(lines[from]?.length) && Boolean(lines[to]) && lines[to].length<capacities[to];
}
export function turns(from,to) {
  return (from===0 && to===2) || (from===2 && to===0);
}
export function shunt(position, from, to) {
  if (!valid(position.lines,from,to)) throw new RangeError('Choose a nonempty gate and a different free gate.');
  const lines=position.lines.map(line=>line.slice());
  const car=lines[from].shift();
  const reverse=turns(from,to);
  const result={...car,hand:reverse?-car.hand:car.hand};
  lines[to].unshift(result);
  return {position:{...position,lines},entry:{from,to,id:car.id,hand:result.hand,reverse}};
}

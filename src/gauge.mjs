import { notch } from './stock.mjs';
const stations={straight:[4,13,19,32],offset:[4,14,19,32],hood:[4,13,19,null]};
const bases=[6,14,22,30];
export function lug(car,index) {
  if (!car || !Number.isInteger(index) || !bases[index]) throw new RangeError('No car at that rack position');
  return bases[index]+notch[car.id]*car.hand;
}
export function probe(site,index,car) {
  if (!Object.hasOwn(stations,site) || !Number.isInteger(index) || !bases[index]) throw new RangeError('No such local slot');
  const local=stations[site][index];
  const actual=lug(car,index);
  return {site,index,car:car.id,local,actual,outcome:local===null?'Pending':local===actual?'Fits':'Off'};
}

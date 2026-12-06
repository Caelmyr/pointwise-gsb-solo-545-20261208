const cards={ochre:{A:1,B:1,C:1,D:1},nickel:{A:-1,B:1,C:1,D:-1}};
export const lanes=Object.freeze(['Foundry','Buffer','Dock']);
export const capacities=Object.freeze([3,2,4]);
export const notch=Object.freeze({A:2,B:1,C:2,D:3});
export const train=Object.freeze(['A','B','D','C']);
export function load(card) {
  if (!Object.hasOwn(cards,card)) throw new RangeError('Unknown drawing card');
  const profiles=cards[card];
  const queue=cars=>cars.map(id=>({id,hand:profiles[id]}));
  return {card,lines:[queue(['B','A']),queue(['D','C']),[]]};
}
export function oldChart() {
  return load('ochre').lines.map(line=>line.map(item=>item.id));
}

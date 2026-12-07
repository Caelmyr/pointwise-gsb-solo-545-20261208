import { load } from './stock.mjs';
import { shunt, valid } from './yard.mjs';
import { lug } from './gauge.mjs';

export const pair=Object.freeze(['B','C']);
export const issued='P-27';
export const target=Object.freeze([
  {id:'C',hand:1},{id:'A',hand:-1},{id:'B',hand:1},{id:'D',hand:1}
]);
export const receipt=Object.freeze([8,12,23,33]);
export const limit=160;

export function touching(lines) {
  return lines.some(line=>line.some((car,index)=>{
    if(index+1>=line.length) return false;
    const other=line[index+1];
    return (car.id==='B'&&other.id==='C')||(car.id==='C'&&other.id==='B');
  }));
}

export function startSiding(card='ochre', {plates=1,serial=issued}={}) {
  if(!Number.isInteger(plates)||plates<0) throw new RangeError('Invalid insulation supply');
  const base=load(card);
  return {...base,scene:'insulated',supply:plates,plates,issued:serial,entries:[],uses:[],reads:[]};
}

export function pushSiding(record,from,to) {
  const {position,entry}=shunt(record,from,to);
  let plates=record.plates;
  const uses=record.uses.slice();
  if(touching(position.lines)) {
    if(plates<=0) throw new RangeError('B and C are adjacent and no insulation plate is left.');
    plates-=1;
    const use={step:record.entries.length+1,pair:pair.slice(),serial:record.issued};
    uses.push(use);
    entry.plate=record.issued;
  }
  return {...record,lines:position.lines,plates,uses,entries:[...record.entries,entry]};
}

export function movesSiding(record) {
  return record.lines.flatMap((_,from)=>record.lines.flatMap((__,to)=>{
    if(!valid(record.lines,from,to)) return [];
    try {
      const next=pushSiding(record,from,to);
      const entry=next.entries.at(-1);
      return [{...entry,plateUse:Boolean(entry.plate)}];
    } catch(error) {
      if(/no insulation plate/.test(error.message)) return [];
      throw error;
    }
  }));
}

export function readySiding(record) {
  return record.lines[0].length===0 && record.lines[1].length===0 &&
    record.lines[2].length===target.length &&
    record.lines[2].every((car,index)=>car.id===target[index].id&&car.hand===target[index].hand);
}

export function underframe(record) {
  return record.lines[2].map((car,index)=>lug(car,index));
}

export function receive(record) {
  const feel=underframe(record);
  const physical=readySiding(record)&&feel.every((value,index)=>value===receipt[index]);
  if(!physical) return {outcome:'Off',pair:null,serial:null,feel};
  if(record.uses.length===0) return {outcome:'Accepted',pair:null,serial:null,feel,plate:null};
  const actual=pair.slice();
  const local=record.reads.filter(read=>read.step===record.entries.length).at(-1);
  if(!local||local.serial===null) return {outcome:'Pending',pair:actual,serial:local?local.serial:null,feel};
  if(local.serial!==record.issued) return {outcome:'Returned',pair:actual,serial:local.serial,feel};
  if(!Array.isArray(local.pair)||local.pair.join('')!==actual.join('')) {
    return {outcome:'Returned',pair:actual,serial:local.serial,feel};
  }
  return {outcome:'Accepted',pair:actual,serial:local.serial,feel,plate:record.issued};
}

export function readPlate(record,{serial=null,pair:readPair=null}={}) {
  if(record.scene!=='insulated') throw new RangeError('This yard has no plate reader');
  const actual=record.uses.length?pair.slice():null;
  return {...record,reads:[...record.reads,
    {serial,pair:readPair??actual,step:record.entries.length}]};
}

export function restoreSiding(card,moves,{supply=1,serial=issued,reads=[]}={}) {
  if(!Array.isArray(moves)||moves.length>limit) throw new Error('Invalid number of shunts');
  if(!Array.isArray(reads)) throw new Error('Invalid number of readings');
  let record=startSiding(card,{plates:supply,serial});
  for(const move of moves) record=pushSiding(record,move.from,move.to);
  return {...record,reads:reads.map(item=>({serial:item.serial??null,pair:item.pair??null,step:item.step}))};
}

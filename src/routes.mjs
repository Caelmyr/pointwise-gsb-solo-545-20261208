import { movesSiding,pushSiding,readySiding,underframe } from './insulated.mjs';
import { lanes } from './stock.mjs';

function label(move) { return {from:lanes[move.from],to:lanes[move.to],fromIndex:move.from,toIndex:move.to,plateUse:Boolean(move.plate)}; }

function walk(record,path) {
  let working=record;
  const steps=[];
  for(const [from,to] of path) {
    working=pushSiding(working,from,to);
    steps.push(label(working.entries.at(-1)));
  }
  return {steps,platesLeft:working.plates,uses:working.uses.length,underframe:underframe(working)};
}

function search(record,{limit,plates,keepPlate}) {
  if(record.scene!=='insulated') throw new RangeError('Only the insulated level can be planned here');
  const start={...record,plates};
  if(!Number.isInteger(limit)||limit<0||limit>8) throw new RangeError('Choose a limit from 0 to 8 moves');
  const queue=[{record:start,path:[]}];
  const seen=new Set([JSON.stringify([start.lines,plates])]);
  while(queue.length) {
    const node=queue.shift();
    if(readySiding(node.record)) return walk(record,node.path);
    if(node.path.length===limit) continue;
    for(const move of movesSiding(node.record)) {
      if(keepPlate&&move.plateUse) continue;
      const next=pushSiding(node.record,move.from,move.to);
      const key=JSON.stringify([next.lines,next.plates]);
      if(seen.has(key)) continue;
      seen.add(key);
      queue.push({record:next,path:[...node.path,[move.from,move.to]]});
    }
  }
  return null;
}

export function plan(record,{limit=8,plates=1}={}) {
  const start={...record,plates};
  const early=search(start,{limit,plates,keepPlate:false});
  const keep=search(start,{limit,plates,keepPlate:true});
  return {
    limit,plates,
    early:early?{...early,available:true,plateHeld:early.platesLeft}:{available:false,reason:'no delivery within the limit'},
    keep:keep?{...keep,available:true,plateHeld:keep.platesLeft}:{available:false,reason:'needs more appended moves'}
  };
}

export {label};

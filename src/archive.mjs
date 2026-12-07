import { restoreTrack } from './journal.mjs';
import { restoreSiding } from './insulated.mjs';
export function mark(content) {
  let result=2166136261;
  for(const char of JSON.stringify(content)) result=Math.imul(result^char.charCodeAt(0),16777619);
  return (result>>>0).toString(16).padStart(8,'0');
}
export function bundle(journal) {
  const log={format:'Loop Siding/1',card:journal.card,entries:journal.entries,lines:journal.lines};
  return {...log,key:mark(log)};
}
function sidingLog(journal) {
  const log={format:'Loop Siding/2',scene:'insulated',card:journal.card,supply:journal.supply,
    plates:journal.plates,issued:journal.issued,entries:journal.entries,uses:journal.uses,
    reads:journal.reads,lines:journal.lines};
  return {...log,key:mark(log)};
}
export function sidingBundle(journal) {
  return sidingLog(journal);
}
export function restore(data) {
  const {key,...original}=data;
  if(!Object.hasOwn(original,'format')||typeof original.format!=='string') throw new Error('Invalid yard archive');
  if(!original.format.startsWith('Loop Siding/')) throw new Error('Invalid yard archive');
  if(original.format==='Loop Siding/1') {
    if(mark(original)!==key) throw new Error('Invalid yard archive');
    const result=restoreTrack(original.card,original.entries);
    if(JSON.stringify(bundle(result))!==JSON.stringify(data)) throw new Error('Yard archive disagrees with the real shunts');
    return result;
  }
  if(original.format!=='Loop Siding/2') throw new Error('Invalid yard archive');
  if(mark(original)!==key) throw new Error('Invalid yard archive');
  if(original.scene!=='insulated') throw new Error('Invalid yard archive');
  if(!Number.isInteger(original.supply)||original.supply<0||original.supply>8) throw new Error('Invalid yard archive');
  if(!Array.isArray(original.reads)||typeof original.issued!=='string') throw new Error('Invalid yard archive');
  const result=restoreSiding(original.card,original.entries,{
    supply:original.supply,serial:original.issued,reads:original.reads
  });
  if(JSON.stringify(sidingLog(result))!==JSON.stringify(data)) throw new Error('Yard archive disagrees with the real shunts');
  return result;
}
export function csv(journal) {
  const head=journal.scene==='insulated'?'step,from,to,car,orientation,turned,plate':'step,from,to,car,orientation,turned';
  return [head,...journal.entries.map((item,index)=>
    [...[index+1,item.from,item.to,item.id,item.hand,Number(item.reverse)],
      ...(journal.scene==='insulated'?[item.plate?item.plate:'-']:[])].join(','))
  ].join('\n')+'\n';
}

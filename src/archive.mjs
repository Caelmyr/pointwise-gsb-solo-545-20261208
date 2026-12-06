import { restoreTrack } from './journal.mjs';
export function mark(content) {
  let result=2166136261;
  for(const char of JSON.stringify(content)) result=Math.imul(result^char.charCodeAt(0),16777619);
  return (result>>>0).toString(16).padStart(8,'0');
}
export function bundle(journal) {
  const log={format:'Loop Siding/1',card:journal.card,entries:journal.entries,lines:journal.lines};
  return {...log,key:mark(log)};
}
export function restore(data) {
  const {key,...original}=data;
  if(original.format!=='Loop Siding/1'||mark(original)!==key) throw new Error('Invalid yard archive');
  const result=restoreTrack(original.card,original.entries);
  if(JSON.stringify(bundle(result))!==JSON.stringify(data)) throw new Error('Yard archive disagrees with the real shunts');
  return result;
}
export function csv(journal) {
  return ['step,from,to,car,orientation,turned',...journal.entries.map((item,index)=>
    [index+1,item.from,item.to,item.id,item.hand,Number(item.reverse)].join(','))].join('\n')+'\n';
}

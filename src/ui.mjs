import { bundle,csv,restore } from './archive.mjs';
import { probe } from './gauge.mjs';
import { push,start } from './journal.mjs';
import { moves,ready } from './orders.mjs';
import { draw } from './plate.mjs';
import { capacities,lanes,oldChart } from './stock.mjs';
const el=id=>document.getElementById(id);
let state=start('ochre');
let exposed=false;
function option(label,value) { const row=document.createElement('option'); row.textContent=label; row.value=value; return row; }
for(const id of ['from','to']) el(id).replaceChildren(...lanes.map(option));
el('to').value='2';
const text=(tag,content)=>Object.assign(document.createElement(tag),{textContent:content});
function render() {
  draw(el('chart'),state.lines.map(line=>line.map(car=>car.id)));
  el('tracks').replaceChildren(...state.lines.map((line,index)=>{
    const row=text('div','');row.className='lane';
    const slots=text('div','');slots.className='slots';
    for(let i=0;i<capacities[index];i++) {
      const car=line[i]; const span=text('span',car?`${car.id}${exposed?(car.hand>0?' +':' −'):''}`:'·');
      if(!car) span.className='empty'; slots.append(span);
    }
    row.append(text('span',lanes[index]),slots);return row;
  }));
  el('options').replaceChildren(...moves(state).map(m=>text('li',`${m.id}: ${lanes[m.from]} → ${lanes[m.to]}${m.reverse?' (turns)':''}`)));
  el('log').replaceChildren(...state.entries.map(m=>{
    const row=document.createElement('tr'); row.append(...[lanes[m.from],lanes[m.to],m.id,m.hand,m.reverse?'Yes':'No'].map(x=>text('td',x)));return row;
  }));
  el('target').textContent=ready(state)?'Dock manifest ready: A, B, D, C.':'Dock manifest: A, B, D, C.';
  el('output').value='';
}
function guarded(op) { try { op(); } catch(error) {el('status').textContent=error.message;} }
function download(name,source,type) {
  const address=type?URL.createObjectURL(new Blob([source],{type})):source;
  const node=document.createElement('a');node.href=address;node.download=name;node.click();
  if(type) setTimeout(()=>URL.revokeObjectURL(address),1000);
}
el('load').onclick=()=>{state=start(el('card').value);el('status').textContent='Drawing card loaded.';render();};
el('push').onclick=()=>guarded(()=>{
  state=push(state,Number(el('from').value),Number(el('to').value));
  el('status').textContent=`Shunted ${state.entries.at(-1).id}.`;render();
});
el('show').onclick=()=>{exposed=!exposed;el('show').textContent=exposed?'Hide underframes':'Show underframes';render();};
el('old').onclick=()=>{const canvas=document.createElement('canvas');canvas.width=480;canvas.height=198;draw(canvas,oldChart());download('yard-old.png',canvas.toDataURL());};
el('current').onclick=()=>download('yard-current.png',el('chart').toDataURL());
el('save').onclick=()=>download('yard-record.json',JSON.stringify(bundle(state),null,2),'application/json');
el('export').onclick=()=>download('yard-log.csv',csv(state),'text/csv');
el('open').onchange=async event=>{
  try {
    state=restore(JSON.parse(await event.target.files[0].text()));el('card').value=state.card;render();
    el('status').textContent=`Reopened ${state.entries.length} shunts.`;
  } catch(error) {el('status').textContent=error.message;}
  event.target.value='';
};
el('read').onclick=()=>guarded(()=>{
  const i=Number(el('index').value),reading=probe(el('site').value,i,state.lines[2][i]);
  el('output').value=reading.local===null?'Covered · Pending':`${reading.car} lug ${reading.actual} / fixture ${reading.local} · ${reading.outcome}`;
});
render();

import { bundle,csv,restore,sidingBundle } from './archive.mjs';
import { probe } from './gauge.mjs';
import { push,start } from './journal.mjs';
import { issued,pair,pushSiding,readPlate,readySiding,receive,startSiding,target } from './insulated.mjs';
import { moves,ready } from './orders.mjs';
import { draw,drawInsulated } from './plate.mjs';
import { plan } from './routes.mjs';
import { capacities,lanes,oldChart,train } from './stock.mjs';
const el=id=>document.getElementById(id);
let state=start('ochre');
let exposed=false;
function option(text,value) { const row=document.createElement('option'); row.textContent=text; row.value=value; return row; }
for(const id of ['from','to']) el(id).replaceChildren(...lanes.map(option));
el('to').value='2';
const text=(tag,content)=>Object.assign(document.createElement(tag),{textContent:content});
const insulated=()=>state.scene==='insulated';
function manifest() { return target.map(car=>`${car.id}${car.hand>0?' +':' −'}`).join(', '); }
function renderRoutes() {
  if(!insulated()) {
    el('routes').replaceChildren(text('span','Append limits and plates apply to the insulated level.'));
    return;
  }
  const limit=Number(el('limit').value),plates=Number(el('plates').value);
  const result=plan(state,{limit,plates});
  const line=(tag,path)=>path.available?
    `${tag} (plan supply ${result.plates}, ${limit} moves): ${path.steps.map(s=>`${s.from}→${s.to}${s.plateUse?' [plate]':''}`).join(' · ')} · plates left ${path.platesLeft} · dock ${path.underframe.join(',')}`
    :`${tag} (plan supply ${result.plates}, ${limit} moves): ${path.reason}`;
  el('routes').replaceChildren(
    text('p',line('Early delivery',result.early)),
    text('p',line('Plate held',result.keep))
  );
}
function render() {
  if(insulated()) drawInsulated(el('chart'),state);
  else draw(el('chart'),state.lines.map(line=>line.map(car=>car.id)));
  el('tracks').replaceChildren(...state.lines.map((line,index)=>{
    const row=text('div','');row.className='lane';
    const slots=text('div','');slots.className='slots';
    for(let i=0;i<capacities[index];i++) {
      const car=line[i]; const span=text('span',car?`${car.id}${exposed?(car.hand>0?' +':' −'):''}`:'·');
      if(!car) span.className='empty'; slots.append(span);
    }
    row.append(text('span',lanes[index]),slots);return row;
  }));
  el('options').replaceChildren(...(insulated()?[]:moves(state)).map(m=>text('li',`${m.id}: ${lanes[m.from]} → ${lanes[m.to]}${m.reverse?' (turns)':''}`)));
  el('log').replaceChildren(...state.entries.map(m=>{
    const cells=[lanes[m.from],lanes[m.to],m.id,m.hand,m.reverse?'Yes':'No'];
    if(insulated()) cells.push(m.plate?m.plate:'—');
    const row=document.createElement('tr'); row.append(...cells.map(x=>text('td',x)));return row;
  }));
  el('loghead').replaceChildren(...(insulated()
    ?['From','To','Car','Orientation','Turned','Plate']
    :['From','To','Car','Orientation','Turned']).map(x=>text('th',x)));
  el('plates').value=String(insulated()?state.plates:1);
  el('target').textContent=insulated()
    ?`Dock manifest: ${manifest()}.${readySiding(state)?' Ready.':''}${state.plates===0?' No plate left.':''}`
    :ready(state)?'Dock manifest ready: A, B, D, C.':'Dock manifest: A, B, D, C.';
  el('supply').textContent=insulated()
    ?`Insulation ${state.plates}/${state.supply} · issued ${state.issued} · pair ${pair.join('-')} · used ${state.uses.map(u=>u.serial).join(', ')||'none'}`
    :'';
  renderRoutes();
}
function guarded(op) { try { op(); } catch(error) {el('status').textContent=error.message;} }
function download(name,source,type) {
  const address=type?URL.createObjectURL(new Blob([source],{type})):source;
  const node=document.createElement('a');node.href=address;node.download=name;node.click();
  if(type) setTimeout(()=>URL.revokeObjectURL(address),1000);
}
el('load').onclick=()=>{state=start(el('card').value);el('level').value='plain';el('status').textContent='Drawing card loaded.';render();};
el('limit').onchange=()=>renderRoutes();
el('plates').onchange=()=>renderRoutes();
el('level').onchange=()=>{
  state=el('level').value==='insulated'?startSiding():start(el('card').value);
  el('plates').value=String(state.scene==='insulated'?state.plates:1);
  el('status').textContent=el('level').value==='insulated'?'Insulated siding loaded. One plate on hand.':'Yard loaded.';
  render();
};
el('push').onclick=()=>guarded(()=>{
  state=insulated()
    ?pushSiding(state,Number(el('from').value),Number(el('to').value))
    :push(state,Number(el('from').value),Number(el('to').value));
  el('status').textContent=`Shunted ${state.entries.at(-1).id}.`;
  render();
});
el('show').onclick=()=>{exposed=!exposed;el('show').textContent=exposed?'Hide underframes':'Show underframes';render();};
el('old').onclick=()=>{const canvas=document.createElement('canvas');canvas.width=480;canvas.height=198;draw(canvas,oldChart());download('yard-old.png',canvas.toDataURL());};
el('current').onclick=()=>download('yard-current.png',el('chart').toDataURL());
el('save').onclick=()=>download('yard-record.json',
  JSON.stringify(insulated()?sidingBundle(state):bundle(state),null,2),'application/json');
el('export').onclick=()=>download('yard-log.csv',csv(state),'text/csv');
el('open').onchange=async event=>{
  try {
    state=restore(JSON.parse(await event.target.files[0].text()));
    el('card').value=state.card;
    el('level').value=state.scene==='insulated'?'insulated':'plain';
    el('status').textContent=`Reopened ${state.entries.length} shunts.`;
    el('output').value='';render();
  } catch(error) {el('status').textContent=error.message;}
  event.target.value='';
};
el('check').onclick=()=>guarded(()=>{
  if(!insulated()) throw new RangeError('Receiving is only read at the insulated siding');
  const result=receive(state);
  el('output').value=result.outcome==='Accepted'
    ?`Accepted · ${result.pair?`pair ${result.pair.join('-')}, plate ${result.plate}`:'plate held'} · feel ${result.feel.join(',')}`
    :result.outcome==='Pending'
      ?`Covered · Pending · pair ${result.pair.join('-')}, feel ${result.feel.join(',')}`
      :result.outcome==='Returned'
        ?`Returned · plate ${result.serial} has a reading but was not issued here · feel ${result.feel.join(',')}`
        :`Off · feel ${result.feel.join(',')}`;
});
el('read').onclick=()=>guarded(()=>{
  if(insulated()) {
    const serial=el('serial').value==='null'?null:el('serial').value;
    state=readPlate(state,{serial});
    el('output').value=`Siding reader · ${serial??'covered'} · at step ${state.entries.length}`;
    render();return;
  }
  const i=Number(el('index').value),reading=probe(el('site').value,i,state.lines[2][i]);
  el('output').value=reading.local===null?'Covered · Pending':`${reading.car} lug ${reading.actual} / fixture ${reading.local} · ${reading.outcome}`;
});
render();

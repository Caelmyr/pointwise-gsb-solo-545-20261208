import test from 'node:test';
import assert from 'node:assert/strict';
import { capacities,load,oldChart,train } from '../src/stock.mjs';
import { shunt,turns,valid } from '../src/yard.mjs';
import { push,restoreTrack,start } from '../src/journal.mjs';
import { moves,ready } from '../src/orders.mjs';
import { lug,probe } from '../src/gauge.mjs';
import { bundle,csv,mark,restore } from '../src/archive.mjs';
const first=(card='ochre')=>push(start(card),1,0);
const route=(values,card='ochre')=>values.reduce((state,[from,to])=>push(state,from,to),first(card));
const quick=route([[1,2],[0,2],[0,2],[0,2]]);
const soft=route([[1,2],[0,1],[1,2],[0,1],[1,2],[0,1],[1,2]]);

test('stock / old chart agrees for both real underlying bodies',()=>{
  for(const card of ['ochre','nickel']) assert.deepEqual(load(card).lines.map(line=>line.map(car=>car.id)),oldChart());
  assert.notEqual(load('ochre').lines[0][1].hand,load('nickel').lines[0][1].hand);
});
test('stock / original direction D differs independently',()=>assert.notEqual(load('ochre').lines[1][0].hand,load('nickel').lines[1][0].hand));
test('stock / new mounted cards are separate copies',()=>{load('ochre').lines[0].pop();assert.equal(load('ochre').lines[0].length,2);});
test('stock / hard track bounds are unequal',()=>assert.deepEqual(capacities,[3,2,4]));
test('stock / unknown card fails',()=>assert.throws(()=>load('brass'),/drawing card/));

test('yard / only the first car can exit and arrivals become first',()=>{
  const {position,entry}=shunt(load('ochre'),1,0);
  assert.equal(entry.id,'D');assert.deepEqual(position.lines[0].map(car=>car.id),['D','B','A']);
});
test('yard / only the true two-way turntable reverses physical direction',()=>{
  assert.equal(shunt(load('ochre'),0,2).entry.hand,-1);
  assert.equal(shunt(load('ochre'),1,0).entry.hand,1);
  assert.equal(turns(2,0),true);assert.equal(turns(1,2),false);
});
test('yard / full gate rejects the whole actual move',()=>{
  const source=first();const old=structuredClone(source);
  assert.throws(()=>shunt(source,1,0),/free gate/);assert.deepEqual(source,old);
});
test('yard / self moves and absent gate are unavailable',()=>{
  assert.equal(valid(load('ochre').lines,0,0),false);assert.equal(valid(load('ochre').lines,0,8),false);
});
test('yard / two turns restore physical before and after positions',()=>{
  const init=load('nickel');const a=shunt(init,0,2);const b=shunt(a.position,2,0);
  assert.deepEqual(b.position,init);assert.equal(a.entry.reverse,true);assert.equal(b.entry.reverse,true);
});

test('orders / short and stable routes attain same actual dock order',()=>{
  assert.deepEqual(quick.lines[2].map(c=>c.id),train);assert.deepEqual(soft.lines[2].map(c=>c.id),train);
  assert.notDeepEqual(quick.lines[2],soft.lines[2]);assert.equal(ready(quick),true);assert.equal(ready(soft),true);
});
test('orders / list only what current real gate permits',()=>assert.deepEqual(moves(first()).map(m=>[m.from,m.to]),[[0,1],[0,2],[1,2]]));
test('orders / incomplete and wrong order cannot be ready',()=>{assert.equal(ready(first()),false);assert.equal(ready(route([[0,2],[0,2],[0,2],[1,2]])),false);});
test('orders / evaluation does not move a car',()=>{const s=first();const original=structuredClone(s);moves(s);assert.deepEqual(s,original);});
test('orders / short route really turns A B D but leaves C',()=>assert.deepEqual(quick.lines[2].map(c=>c.hand),[-1,-1,-1,1]));

test('journal / chronological replay restates true short state',()=>assert.deepEqual(restoreTrack('ochre',quick.entries),quick));
test('journal / sequential true moves retain their leading locked car',()=>assert.deepEqual(quick.entries[0],first().entries[0]));
test('journal / clean new card recorded no movements',()=>assert.equal(start('nickel').entries.length,0));
test('journal / planning a next actual result leaves original state reusable',()=>{
  const source=first(); const result=push(source,0,2);assert.equal(source.entries.length,1);assert.equal(result.entries.length,2);
});
test('journal / invalid list or later empty move rejects',()=>{
  assert.throws(()=>restoreTrack('ochre',null),/number/);assert.throws(()=>restoreTrack('ochre',[{from:2,to:0}]),/nonempty/);
});

test('gauge / same terminal order gives actual short and long lug positions',()=>{
  assert.deepEqual(quick.lines[2].map(lug),[4,13,19,32]);assert.deepEqual(soft.lines[2].map(lug),[8,15,25,32]);
});
test('gauge / real offset at second dock slot rejects the short car',()=>{
  assert.equal(probe('straight',1,quick.lines[2][1]).outcome,'Fits');assert.equal(probe('offset',1,quick.lines[2][1]).outcome,'Off');
});
test('gauge / covered point preserves null and a pending state',()=>assert.deepEqual(probe('hood',3,quick.lines[2][3]),{site:'hood',index:3,car:'C',local:null,actual:32,outcome:'Pending'}));
test('gauge / local input validated by site and position',()=>{
  assert.throws(()=>probe('front',0,quick.lines[2][0]),/slot/);assert.throws(()=>probe('straight',-1,quick.lines[2][0]),/slot/);
});
test('gauge / vacant rank is not filled with predicted car',()=>assert.throws(()=>probe('straight',0),/No car/));

test('archive / open and continue really preserves orientations',()=>{
  const halfway=route([[1,2],[0,2]]);const reopened=restore(bundle(halfway));
  assert.deepEqual(push(push(reopened,0,2),0,2),quick);
});
test('archive / rewritten hand with a recomputed key fails',()=>{
  const {key,...data}=bundle(quick);data.entries[2].hand=1;
  assert.throws(()=>restore({...data,key:mark(data)}),/disagrees/);
});
test('archive / rewrites to mounted original card cannot disguise positions',()=>{
  const {key,...data}=bundle(quick);data.card='nickel';
  assert.throws(()=>restore({...data,key:mark(data)}),/disagrees/);
});
test('archive / casual file corruption fails the checksum',()=>assert.throws(()=>restore({...bundle(quick),key:'free'}),/Invalid/));
test('archive / CSV has exactly one row per actual move',()=>assert.deepEqual(csv(first()).split('\n'),['step,from,to,car,orientation,turned','1,1,0,D,1,0','']));

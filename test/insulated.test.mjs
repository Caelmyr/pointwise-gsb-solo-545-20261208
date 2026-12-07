import test from 'node:test';
import assert from 'node:assert/strict';
import { shunt } from '../src/yard.mjs';
import { load,capacities,oldChart } from '../src/stock.mjs';
import { push,start } from '../src/journal.mjs';
import { bundle,csv,mark,restore,sidingBundle } from '../src/archive.mjs';
import { issued,pair,pushSiding,readPlate,readySiding,receive,restoreSiding,startSiding,target,touching,underframe } from '../src/insulated.mjs';
import { plan } from '../src/routes.mjs';

const first=()=>pushSiding(startSiding(),1,2);
const walk=(record,path)=>path.reduce((state,[from,to])=>pushSiding(state,from,to),record);
const fastTail=[[0,1],[1,2],[0,2],[1,2]];
const slowTail=[[1,2],[0,1],[0,1],[2,0],[1,0],[1,2],[0,2],[0,2]];
const fast=walk(first(),fastTail);
const slow=walk(first(),slowTail);

test('insulated / new siding mounts the original Ochre tracks and one plate',()=>{
  const state=startSiding();
  assert.deepEqual(state.lines.map(line=>line.map(car=>car.id)),oldChart());
  assert.deepEqual(state.lines[1].map(car=>car.id),['D','C']);
  assert.equal(state.plates,1);assert.equal(state.issued,issued);assert.deepEqual(state.uses,[]);
  assert.deepEqual(state.lines.map(line=>line.length),[2,2,0]);
  assert.deepEqual(capacities,[3,2,4]);
});
test('insulated / original gated level has no plate rules',()=>{
  const plain=push(start('ochre'),1,2);
  const next=push(plain,0,1);
  assert.deepEqual(next.lines[1].map(car=>car.id),['B','C']);
  assert.equal(next.plates,undefined);assert.equal(next.uses,undefined);
  assert.equal(touching(next.lines),true);
});
test('insulated / opening plate move is genuinely adjacent and consumes exactly one',()=>{
  const before=first();
  assert.equal(touching(before.lines),false);
  const after=pushSiding(before,0,1);
  assert.deepEqual(after.lines[1].map(car=>car.id),['B','C']);
  assert.equal(touching(after.lines),true);
  assert.equal(after.plates,0);assert.equal(after.uses.length,1);
  assert.equal(after.entries.at(-1).plate,issued);
  assert.deepEqual(after.uses[0],{step:2,pair:['B','C'],serial:issued});
});
test('insulated / rejected plate-free adjacency keeps the whole real state',()=>{
  const source={...pushSiding(startSiding('ochre',{plates:0}),1,2),entries:[],uses:[]};
  const before=structuredClone(source);
  assert.throws(()=>pushSiding(source,0,1),/no insulation plate/);
  assert.deepEqual(source,before);
  assert.equal(source.entries.length,0);assert.equal(source.lines[1][0].id,'C');
  const same={...first(),plates:0};
  assert.throws(()=>pushSiding(same,0,1),/no insulation plate/);
});
test('insulated / a second adjacent beat spends a second plate',()=>{
  const prepared={...first(),plates:2};
  const one=pushSiding(prepared,0,1);
  assert.deepEqual(one.lines[1].map(car=>car.id),['B','C']);
  assert.equal(one.plates,1);
  const still=pushSiding(one,0,2);
  assert.deepEqual(still.lines[2].map(car=>car.id),['A','D']);
  assert.deepEqual(still.lines[1].map(car=>car.id),['B','C']);
  assert.equal(touching(still.lines),true);
  assert.equal(still.plates,0);assert.equal(still.uses.length,2);
  const separated=pushSiding(one,1,2);
  assert.deepEqual(separated.lines[2].map(car=>car.id),['B','D']);
  assert.equal(touching(separated.lines),false);
  assert.equal(separated.plates,1);assert.equal(separated.uses.length,1);
});
test('insulated / plate use is per beat, not persistent cover',()=>{
  const source=first();
  const covered=pushSiding(source,0,1);
  const later=pushSiding(covered,1,2);
  assert.deepEqual(later.lines[2].map(car=>car.id),['B','D']);
  assert.equal(later.plates,0);
  assert.equal(touching(later.lines),false);
  assert.equal(later.uses.length,1);
});
test('insulated / twenty-four real moves fit the append limit',()=>{
  assert.ok(fast.entries.length<=160&&slow.entries.length<=160);
  assert.equal(restoreSiding('ochre',fast.entries).entries.length,fast.entries.length);
});
test('routes / four appended moves need the plate and reach the true dock order',()=>{
  const result=plan(first(),{limit:4,plates:1});
  assert.equal(result.early.available,true);assert.equal(result.early.steps.length,4);
  assert.deepEqual(result.early.steps.map(step=>step.plateUse),[true,false,false,false]);
  assert.deepEqual(result.early.steps.map(step=>step.fromIndex),[0,1,0,1]);
  assert.equal(result.early.platesLeft,0);
  assert.deepEqual(result.early.underframe,[8,12,23,33]);
  assert.deepEqual(fast.lines[2].map(car=>[car.id,car.hand]),target.map(car=>[car.id,car.hand]));
  assert.equal(readySiding(fast),true);
});
test('routes / zero plate and tight limit have no executable path',()=>{
  const result=plan(first(),{limit:4,plates:0});
  assert.equal(result.early.available,false);assert.equal(result.keep.available,false);
});
test('routes / eight appended moves can keep the plate',()=>{
  const result=plan(first(),{limit:8,plates:1});
  assert.equal(result.keep.available,true);
  assert.equal(result.keep.steps.length,8);
  assert.equal(result.keep.platesLeft,1);
  assert.ok(result.keep.steps.every(step=>!step.plateUse));
  assert.deepEqual(result.keep.underframe,[8,12,23,33]);
  assert.equal(slow.uses.length,0);assert.equal(slow.plates,1);
  assert.equal(readySiding(slow),true);
});
test('routes / planning does not shunt, and changed limits or plates recompute',()=>{
  const source=first();const old=structuredClone(source);
  const tight=plan(source,{limit:4,plates:1});
  const loose=plan(source,{limit:8,plates:1});
  const noPlate=plan(source,{limit:8,plates:0});
  assert.deepEqual(source,old);
  assert.deepEqual(tight.early.steps.map(step=>step.toIndex),[1,2,2,2]);
  assert.equal(loose.early.steps.length,4);
  assert.equal(loose.keep.platesLeft,1);
  assert.equal(noPlate.keep.available,true);
  assert.ok(noPlate.keep.steps.every(step=>!step.plateUse));
  assert.ok(noPlate.early.steps.every(step=>!step.plateUse));
});
test('receive / plate-free slow line is accepted on the real feel',()=>{
  assert.deepEqual(receive(slow),{outcome:'Accepted',pair:null,serial:null,feel:[8,12,23,33],plate:null});
});
test('receive / fast line needs the locally read car pair and issued serial',()=>{
  const pending=receive(fast);
  assert.equal(pending.outcome,'Pending');assert.deepEqual(pending.pair,['B','C']);
  assert.equal(receive(readPlate(fast,{serial:null})).outcome,'Pending');
  const wrongSerial=readPlate(fast,{serial:'P-31'});
  assert.equal(receive(wrongSerial).outcome,'Returned');
  const wrongPair=readPlate(fast,{serial:issued,pair:['B','D']});
  assert.equal(receive(wrongPair).outcome,'Returned');
  const right=readPlate(fast,{serial:issued});
  const accepted=receive(right);
  assert.equal(accepted.outcome,'Accepted');assert.equal(accepted.plate,issued);
  assert.deepEqual(accepted.pair,['B','C']);
});
test('receive / wrong order, wrong underframes and a feeder sibling are off',()=>{
  const untrue=walk(first(),fastTail.slice(0,3));
  assert.equal(receive(untrue).outcome,'Off');
  const wrongHand={...fast,lines:fast.lines.map(line=>line.map(car=>({...car}))),uses:[]};
  wrongHand.lines[2][1]={id:'A',hand:1};
  assert.equal(receive(wrongHand).outcome,'Off');
  const nickel=walk(walk(startSiding('nickel'),[[1,2]]),slowTail);
  assert.notDeepEqual(underframe(nickel),underframe(fast));
  assert.equal(receive(nickel).outcome,'Off');
});
test('archive / reopening restores shunts, plates, uses and readings independently',()=>{
  const journal=readPlate(fast,{serial:issued});
  const reopened=restore(sidingBundle(journal));
  assert.deepEqual(reopened.lines,fast.lines);
  assert.deepEqual(reopened.uses,fast.uses);
  assert.equal(reopened.plates,0);assert.equal(reopened.scene,'insulated');
  assert.deepEqual(reopened.reads,journal.reads);
  assert.equal(receive(reopened).outcome,'Accepted');
  const extra=pushSiding(reopened,2,0);
  assert.equal(receive(extra).outcome,'Off');
  const also=restore(sidingBundle(journal));
  assert.deepEqual(also,reopened);
});
test('archive / half-finished plate-free run reopens and continues to the plate-held order',()=>{
  const halfway=walk(first(),slowTail.slice(0,4));
  assert.equal(halfway.plates,1);
  const reopened=restore(sidingBundle(halfway));
  const finished=walk(reopened,slowTail.slice(4));
  assert.deepEqual(finished.lines,slow.lines);
  assert.equal(receive(finished).outcome,'Accepted');
});
test('archive / preview or lookalike lines cannot be pasted as a receipt',()=>{
  const journal=readPlate(fast,{serial:issued});
  const {key,...base}=sidingBundle(journal);
  const fake={...base,lines:fast.lines.map(line=>line.map(car=>({...car,hand:1}))),uses:[]};
  assert.throws(()=>restore({...fake,key:mark(fake)}),/disagrees/);
  const original={...base,uses:[]};
  assert.throws(()=>restore({...original,key:mark(original)}),/disagrees/);
  const shortened={...base,entries:base.entries.slice(0,3)};
  assert.throws(()=>restore({...shortened,key:mark(shortened)}),/disagrees/);
});
test('archive / plate serial and local reading survive a recomputed key only when real',()=>{
  const journal=readPlate(fast,{serial:'P-31'});
  const data=sidingBundle(journal);const {key,...original}=data;
  original.issued='P-31';
  assert.throws(()=>restore({...original,key:mark(original)}),/disagrees/);
  const another=readPlate(fast,{serial:issued});
  const forged=JSON.parse(JSON.stringify(sidingBundle(another)));
  forged.uses=[];
  assert.throws(()=>restore({...forged,key:mark((({key,...rest})=>rest)(forged))}),/disagrees/);
});
test('archive / insulated CSV marks one row per real move and the plate beat',()=>{
  const rows=csv(fast).split('\n');
  assert.equal(rows.length,fast.entries.length+2);
  assert.equal(rows[0],'step,from,to,car,orientation,turned,plate');
  assert.equal(rows[2],`2,0,1,B,1,0,${issued}`);
  assert.equal(rows[3],'3,1,2,B,1,0,-');
});
test('archive / insulated bundle differs from the plain archive format',()=>{
  const plain=bundle(start('ochre'));
  assert.throws(()=>restore(sidingBundle(startSiding()).entries?{...sidingBundle(startSiding()),lines:[]}:{}),/Invalid|disagrees/);
  assert.equal(plain.format,'Loop Siding/1');
  assert.equal(sidingBundle(startSiding()).format,'Loop Siding/2');
});

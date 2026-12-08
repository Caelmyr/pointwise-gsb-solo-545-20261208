import test from 'node:test';
import assert from 'node:assert/strict';
import { push, start, restoreTrack } from '../src/journal.mjs';
import { bundle, mark } from '../src/archive.mjs';
import {
  initial, step, validate, trial, runIntervals, switchOccupied, contactGroups,
  joints, jointOpen, cleanParams, rebuild, snapshot, ORDER,
} from '../src/run/engine.mjs';
import { evaluateCandidates, parseCandidate, simulate } from '../src/run/planner.mjs';
import { bundleRun, restoreRun, openAny } from '../src/run/run-archive.mjs';

const EIGHT = [[1,0],[1,2],[0,1],[1,2],[0,1],[1,2],[0,1],[1,2]];
function staged(card = 'ochre') {
  return EIGHT.reduce((s, [f, t]) => push(s, f, t), start(card));
}
function begin(card = 'ochre', params) {
  return initial(staged(card), params);
}
const P1 = 'RUN; RUN; RUN; COAST; COAST; SERVICE; SERVICE; EMERGENCY; SERVICE; PARK A; DETACH; SETTLE; SETTLE; SETTLE; SETTLE; SETTLE';
const P2 = 'RUN; RUN; RUN; COAST; SERVICE; COAST; SERVICE; SERVICE; SERVICE; SERVICE; PARK A; DETACH; SETTLE; SETTLE; SETTLE; SETTLE; SETTLE';
const P3 = 'RUN; RUN; COAST; COAST; COAST; COAST; SERVICE; SERVICE; SERVICE; COAST; EMERGENCY; PARK A; DETACH; SETTLE; SETTLE; SETTLE; SETTLE; SETTLE';

test('run start / needs a genuinely shunted dock, not a ready-looking fake', () => {
  const yard = staged();
  assert.deepEqual(yard.lines[2].map(c => c.id), ORDER);
  const s = initial(yard);
  assert.equal(s.head.x16, 128);
  assert.equal(s.head.v8, 0);
  assert.deepEqual(s.pressure, [0, 0, 0, 0]);
  assert.equal(s.park, null);
  assert.equal(s.switch, 'Dock');
  assert.equal(s.branch, null);
  assert.equal(s.phase, 'run');
  const fresh = start('ochre');
  assert.throws(() => initial(fresh), /really staged/);
  // the engine keeps each car's real hand rather than assuming all-plus cars
  const fake = structuredClone(staged());
  fake.lines[2][0].hand = -1;
  assert.equal(initial(fake).cars[0].hand, -1);
});

test('run start / real hands and exact rear geometry from lengths 2/1/3/2', () => {
  const s = begin();
  assert.deepEqual(s.cars.map(c => c.hand), [1, 1, 1, 1]);
  const iv = runIntervals(s);
  assert.deepEqual(iv.map(i => [i.front, i.rear]), [[128, 96], [96, 80], [80, 32], [32, 0]]);
  assert.deepEqual(s.cars.map(c => c.mass), [2, 1, 3, 2]);
});

test('run start / nickel same order keeps real reverse hands and closed air joints', () => {
  const s = begin('nickel');
  assert.deepEqual(s.cars.map(c => [c.id, c.hand]), [['A', -1], ['B', 1], ['D', -1], ['C', 1]]);
  assert.deepEqual(joints(s.cars), [false, false, false, false]);
});

test('run start / ochre all-plus train opens every joint independently', () => {
  const s = begin();
  assert.deepEqual(joints(s.cars), [true, true, true, true]);
  const mixed = begin('nickel');
  assert.equal(jointOpen(mixed.cars, 0), false); // loco plug meets -hand entrance plug
});

test('run params / defaults and integer boundary validation, bad input keeps old game', () => {
  assert.deepEqual(cleanParams(), cleanParams({}));
  const p = cleanParams({ point16: 200 });
  assert.equal(p.point16, 200);
  for (const bad of [
    { point16: 128 }, { point16: 320 }, { goal16: 160 }, { end16: 641 },
    { fuelCap: 21 }, { fuelCap: -1 }, { emergencyCap: 2 }, { limit: 0 }, { limit: 29 },
    { point16: 1.5 },
  ]) assert.throws(() => cleanParams(bad));
});

test('run beat / first RUN gives x133 v5 fuel 7, thrust and gravity only', () => {
  const s = step(begin(), { action: 'RUN' });
  assert.equal(s.head.x16, 133);
  assert.equal(s.head.v8, 5);
  assert.equal(s.fuel, 7);
  assert.equal(s.fuelUsed, 1);
  assert.deepEqual(s.pressure, [0, 0, 0, 0]);
});

test('run beat / SERVICE after RUN airs only the head car: 1000, x142 v4', () => {
  let s = step(begin(), { action: 'RUN' });
  s = step(s, { action: 'SERVICE' });
  assert.equal(s.head.x16, 142);
  assert.equal(s.head.v8, 4);
  assert.deepEqual(s.pressure, [1, 0, 0, 0]);
  s = step(s, { action: 'SERVICE' });
  assert.deepEqual(s.pressure, [1, 1, 0, 0]); // one joint per beat, never flood-filled
  s = step(s, { action: 'SERVICE' });
  assert.deepEqual(s.pressure, [1, 1, 1, 0]);
  s = step(s, { action: 'SERVICE' });
  assert.deepEqual(s.pressure, [1, 1, 1, 1]);
});

test('run beat / pressure breaks take 0 and a closed head joint means 0000', () => {
  let s = begin('nickel');
  s = step(s, { action: 'RUN' });
  s = step(s, { action: 'SERVICE' });
  assert.deepEqual(s.pressure, [0, 0, 0, 0]);
  // ochre: cut the middle joint by a hand flip and confirm the tail starves
  const cut = begin();
  cut.cars[1].hand = -1;
  const aired = step(step(cut, { action: 'SERVICE' }), { action: 'SERVICE' });
  assert.deepEqual(aired.pressure, [1, 0, 0, 0]);
});

test('run beat / COAST feed is zero so residual pressure drains one joint per beat', () => {
  let s = begin();
  for (const a of ['SERVICE', 'SERVICE', 'SERVICE', 'SERVICE']) s = step(s, { action: a });
  assert.deepEqual(s.pressure, [1, 1, 1, 1]);
  s = step(s, { action: 'COAST' });
  assert.deepEqual(s.pressure, [0, 1, 1, 1]);
  s = step(s, { action: 'COAST' });
  assert.deepEqual(s.pressure, [0, 0, 1, 1]);
});

test('run beat / BOOST thrust 8 costs 3 fuel and clamps v8 at 16', () => {
  const s = step(begin(), { action: 'BOOST' });
  assert.equal(s.head.v8, 9);
  assert.equal(s.fuel, 5);
  let fast = s;
  fast = step(fast, { action: 'BOOST' });
  assert.equal(fast.head.v8, 16);
  // v8 clamps at 16 while fuel still covers the beat
  const big = begin('ochre', { fuelCap: 20 });
  let clamped = big;
  for (let i = 0; i < 4; i++) clamped = step(clamped, { action: 'BOOST' });
  assert.equal(clamped.head.v8, 16);
  assert.throws(() => step(begin('ochre', { fuelCap: 0 }), { action: 'BOOST' }), /fuel/);
});

test('run beat / BOOST with fuelCap 1 is rejected atomically', () => {
  const s = begin('ochre', { fuelCap: 1 });
  const before = structuredClone(s);
  assert.throws(() => step(s, { action: 'BOOST' }), /fuel/);
  assert.deepEqual(s, before);
});

test('run beat / EMERGENCY spends the reserve and gives all cars 1111 directly', () => {
  let s = begin();
  s = step(s, { action: 'EMERGENCY' });
  assert.deepEqual(s.pressure, [1, 1, 1, 1]);
  assert.equal(s.emergency, 0);
  assert.equal(s.emergencyUsed, 1);
  assert.throws(() => step(s, { action: 'EMERGENCY' }), /emergency/);
  // closed joints do not block the per-car reservoirs
  let n = begin('nickel');
  n = step(n, { action: 'EMERGENCY' });
  assert.deepEqual(n.pressure, [1, 1, 1, 1]);
});

test('run switch / two BOOSTs put the head past point16 while the tail still occupies it', () => {
  let s = begin();
  s = step(s, { action: 'BOOST' });
  s = step(s, { action: 'BOOST' });
  assert.equal(s.head.x16, 162);
  const iv = runIntervals(s);
  assert.equal(iv.at(-1).rear, 34);
  assert.equal(switchOccupied(s), true);
});

test('run switch / RUN plus switch to Buffer is rejected as one whole beat, no state change', () => {
  let s = begin();
  s = step(s, { action: 'BOOST' });
  s = step(s, { action: 'BOOST' });
  const before = structuredClone(s);
  assert.throws(() => step(s, { action: 'RUN', switch: 'Buffer' }), /switch locked/);
  assert.deepEqual(s, before);
});

test('run switch / branch actually entered is locked when the head first crosses point16', () => {
  let s = begin();
  for (let i = 0; i < 6; i++) s = step(s, { action: 'COAST' });
  assert.equal(s.branch, 'Dock');
  assert.equal(s.switch, 'Dock');
  // later switching cannot redirect a train already committed
  let switched = s;
  if (!switchOccupied(switched)) switched = step(switched, { action: 'COAST', switch: 'Buffer' });
  assert.equal(switched.branch, 'Dock');
});

test('run switch / exact endpoint contact still occupies the point', () => {
  // RUN moves 128 -> 133, so the rear of A (len 2) sits exactly on 101.
  // Scale a legal point onto that boundary by choosing point16 = 129 and
  // checking the head-adjacent boundary instead: after COAST 128 -> 129 the
  // head endpoint itself lies on the point (closed interval includes ends).
  const s = begin('ochre', { point16: 129, goal16: 320, end16: 352 });
  const moved = step(s, { action: 'COAST' });
  assert.equal(moved.head.x16, 129);
  assert.equal(switchOccupied(moved), true);
  assert.throws(() => step(moved, { action: 'COAST', switch: 'Buffer' }), /locked/);
  // re-asserting the same setting is allowed and changes nothing physical
  const same = step(moved, { action: 'COAST', switch: 'Dock' });
  assert.equal(same.switch, 'Dock');
});

test('run switch / a Buffer-entered train can never DETACH at the Dock goal', () => {
  const s = begin('ochre', { point16: 140, goal16: 320, end16: 352 });
  let moved = step(s, { action: 'BOOST', switch: 'Buffer' }); // 128 -> 137, not yet across
  assert.equal(moved.branch, null);
  moved = step(moved, { action: 'BOOST' }); // 137 -> 155, crosses 140
  assert.equal(moved.branch, 'Buffer');
  moved.head = { x16: moved.params.goal16, v8: 0 };
  assert.throws(() => step(moved, { action: 'DETACH' }), /really on Dock/);
});

test('run chock / PARK only at v8=0, one movable chock, traction then forbidden', () => {
  const moving = step(begin(), { action: 'RUN' });
  assert.equal(moving.head.v8, 5);
  assert.throws(() => step(moving, { action: 'PARK', car: 'A' }), /v8 = 0/);
  const parked = step(begin(), { action: 'PARK', car: 'A' });
  assert.equal(parked.park, 'A');
  assert.throws(() => step(parked, { action: 'PARK', car: 'B' }), /UNPARK/);
  assert.throws(() => step(parked, { action: 'RUN' }), /chock/);
  assert.throws(() => step(parked, { action: 'BOOST' }), /chock/);
  const unparked = step(parked, { action: 'UNPARK', car: 'A' });
  assert.equal(unparked.park, null);
  assert.throws(() => step(parked, { action: 'UNPARK', car: 'B' }), /no chock/);
});

test('run chock / PARK feeds the head and applies finite extra braking', () => {
  const s = begin();
  const parked = step(s, { action: 'PARK', car: 'A' });
  assert.deepEqual(parked.pressure, [1, 0, 0, 0]);
  assert.equal(parked.head.v8, 0); // gravity 1 vs A brake mass 2 * 2
});

test('run detach / only at goal, v0 and on Dock; it preserves pressure and chock', () => {
  const s = begin();
  assert.throws(() => step(s, { action: 'DETACH' }), /DETACH/);
  const plan = ['RUN', 'RUN', 'RUN', 'COAST', 'COAST', 'SERVICE', 'SERVICE', 'EMERGENCY', 'SERVICE'];
  let driven = s;
  for (const a of plan) driven = step(driven, { action: a });
  assert.equal(driven.head.x16, 320);
  assert.equal(driven.head.v8, 0);
  let parked = step(driven, { action: 'PARK', car: 'A' });
  const detached = step(parked, { action: 'DETACH' });
  assert.equal(detached.phase, 'settle');
  assert.deepEqual(detached.entities.map(e => e.x16), [320, 288, 272, 224]);
  assert.deepEqual(detached.entities.map(e => e.v8), [0, 0, 0, 0]);
  assert.deepEqual(detached.pressure, [1, 1, 1, 1]);
  assert.equal(detached.park, 'A');
});

test('run settle / no chock: first beat A reaches 321 and the train finally rolls', () => {
  const t = trial(driveToStop());
  assert.equal(t.ok, true);
  assert.equal(t.outcome, 'rolled');
  assert.equal(t.frames[1].entities[0].x16, 321);
  assert.ok(t.unsafe > 0);
});

test('run settle / chock on A alone holds 320/288/272/224 for five beats -> won', () => {
  const parked = step(driveToStop(), { action: 'PARK', car: 'A' });
  const t = trial(parked);
  assert.equal(t.outcome, 'won');
  assert.equal(t.unsafe, 0);
  assert.deepEqual(t.final.entities.map(e => e.x16), [320, 288, 272, 224]);
});

test('run settle / chock on B cannot pull a separated A back: still rolled', () => {
  const parked = step(driveToStop(), { action: 'PARK', car: 'B' });
  const t = trial(parked);
  assert.equal(t.outcome, 'rolled');
  assert.ok(t.final.entities[0].x16 > 320); // A drifts forward alone
  const groups = contactGroups(t.final);
  assert.equal(groups[0].length, 1); // A ends isolated
});

test('run settle / contact rule uses beat-start touch only, separated cars stay free', () => {
  const t = trial(driveToStop());
  // After beat 1 A has moved while B,D,C stay: A/B separate, B-D-C still touch
  assert.deepEqual(t.frames[1].entities.map(e => e.x16), [321, 288, 272, 224]);
  assert.deepEqual(contactGroups(t.frames[1]), [['A'], ['B', 'D', 'C']]);
});

test('run settle / no negative speeds and all updates are non-penetrating', () => {
  for (const car of [null, 'A', 'B', 'D', 'C']) {
    let s = driveToStop();
    if (car) s = step(s, { action: 'PARK', car });
    const t = trial(s);
    for (const frame of t.frames) {
      for (const e of frame.entities) assert.ok(e.v8 >= -1e-8);
      for (let i = 1; i < frame.entities.length; i++) {
        const gap = frame.entities[i - 1].x16 - frame.entities[i].x16;
        assert.ok(gap >= frame.entities[i - 1].len * 16 - 1e-8);
      }
    }
  }
});

test('run outcomes / crossing end16 is runaway and beats beyond are rejected', () => {
  let s = begin();
  for (let i = 0; i < 40 && s.phase === 'run'; i++) s = step(s, { action: 'COAST' });
  assert.equal(s.phase, 'runaway');
  assert.ok(s.head.x16 > s.params.end16);
  assert.throws(() => step(s, { action: 'COAST' }), /finished/);
});

test('run outcomes / limit reached without finishing is timeout, completed result retained', () => {
  let s = begin('ochre', { limit: 3 });
  s = step(s, { action: 'COAST' });
  s = step(s, { action: 'COAST' });
  assert.equal(s.phase, 'run');
  s = step(s, { action: 'COAST' });
  assert.equal(s.phase, 'timeout');
  const clock = s.clock;
  assert.throws(() => step(s, { action: 'COAST' }), /finished/);
  assert.equal(s.clock, clock);
});

test('run atomicity / any illegal command changes nothing at all', () => {
  let s = begin();
  s = step(s, { action: 'BOOST' });
  s = step(s, { action: 'BOOST' }); // head past point16, tail still on it
  const before = structuredClone(s);
  assert.throws(() => step(s, { action: 'RUN', switch: 'Buffer' }));
  assert.deepEqual(s, before);
  assert.throws(() => step(s, { action: 'PARK', car: 'Z' }));
  assert.deepEqual(s, before);
  assert.throws(() => step(s, { action: 'NOPE' }));
  assert.deepEqual(s, before);
});

test('run plans / the three reference plans really win at 16/17/18 with fuel 3/3/2 emergency 1/0/1', () => {
  const base = begin();
  const outcomes = [P1, P2, P3].map(text => {
    const r = simulate(base, parseCandidate(text, 0).commands);
    assert.equal(r.ok, true, r.reason);
    return r.metrics;
  });
  assert.deepEqual(outcomes, [
    { beats: 16, fuel: 3, emergency: 1 },
    { beats: 17, fuel: 3, emergency: 0 },
    { beats: 18, fuel: 2, emergency: 1 },
  ]);
});

test('run plans / the three are mutually nondominated and adoption picks a real one', () => {
  const ev = evaluateCandidates(begin(), [P1, P2, P3].join('\n'));
  assert.equal(ev.ok, true);
  assert.deepEqual(ev.frontier.map(f => f.index), [0, 1, 2]);
  assert.equal(ev.adopted.index, 0); // deterministic first input among nondominated
  // replaying the adopted command on the live state really ends won
  const replayed = ev.adopted.commands.reduce((s, c) => step(s, c), begin());
  assert.equal(replayed.phase, 'won');
});

test('run plans / a dominated candidate loses; no legal candidate reports reasons and keeps state', () => {
  const dom = P1.replace('PARK A', 'COAST; PARK A'); // one extra coast -> slower everywhere-dominated
  const ev = evaluateCandidates(begin(), [P1, dom].join('\n'));
  assert.equal(ev.ok, true);
  assert.equal(ev.adopted.index, 0);
  const bad = evaluateCandidates(begin(), 'BOOST; BOOST; BOOST');
  assert.equal(bad.ok, false);
  assert.match(bad.reason, /No candidate completes/);
  const tooMany = evaluateCandidates(begin(), Array(9).fill(P1).join('\n'));
  assert.equal(tooMany.ok, false);
  assert.match(tooMany.reason, /At most 8/);
});

test('run plans / parser enforces shape and 28 beat cap', () => {
  assert.equal(parseCandidate('RUN; PARK A', 0).ok, true);
  assert.equal(parseCandidate('RUN Dock', 0).ok, true);
  assert.equal(parseCandidate('RUN Buffer; PARK B', 0).ok, true);
  assert.equal(parseCandidate('FLY', 0).ok, false);
  assert.equal(parseCandidate('PARK Z', 0).ok, false);
  assert.equal(parseCandidate('RUN Dock Buffer', 0).ok, false);
  assert.equal(parseCandidate(Array(29).fill('COAST').join(';'), 0).ok, false);
});

test('run archive / save mid-run and reopen rebuilds physics from the real yard + history', () => {
  let s = begin();
  s = step(s, { action: 'RUN' });
  s = step(s, { action: 'SERVICE' });
  s = step(s, { action: 'RUN', switch: 'Dock' });
  const file = bundleRun(s);
  const reopened = restoreRun(file);
  assert.equal(reopened.head.x16, s.head.x16);
  assert.deepEqual(reopened.pressure, s.pressure);
  assert.equal(reopened.clock, 3);
  // tampered positions / outcome flags are ignored because rebuild starts from zero
  const tampered = structuredClone(file);
  assert.throws(() => restoreRun({ ...tampered, key: 'deadbeef' }), /checksum/);
});

test('run archive / a forged file cannot shortcut to won', () => {
  const file = bundleRun(begin());
  // Extra derived fields are not part of the checksummed log and never reach
  // the rebuild: a forged win flag cannot shortcut the level.
  const forged = { ...file, phase: 'won', head: { x16: 320, v8: 0 }, pressure: [1, 1, 1, 1] };
  const restored = restoreRun(forged);
  assert.equal(restored.phase, 'run');
  assert.equal(restored.head.x16, 128);
  // A genuinely altered history with no new key fails the checksum
  const tampered = structuredClone(file);
  tampered.commands.push({ action: 'RUN' });
  assert.throws(() => restoreRun(tampered), /checksum/);
  // Tampering a replay-derived field while recomputing the key still fails:
  // the rebuilt archive cannot reproduce the forged extra content.
  const forgedKey = { ...forged, key: mark((({ key, ...rest }) => rest)(forged)) };
  assert.throws(() => restoreRun(forgedKey), /disagrees|checksum/);
});

test('run archive / corrupt extras inside the checksummed log are rejected', () => {
  const file = bundleRun(begin());
  const tampered = structuredClone(file);
  tampered.params = { ...file.params, fuelCap: 20 };
  assert.throws(() => restoreRun(tampered), /checksum/);
  // dropping a required history field also fails
  const broken = structuredClone(file);
  delete broken.commands;
  assert.throws(() => restoreRun(broken), /checksum|missing|histories/i);
});

test('run archive / reopen accepts original yard archives and run archives; bad file keeps old game', () => {
  const yardFile = bundle(staged());
  const opened = openAny(yardFile);
  assert.equal(opened.kind, 'yard');
  assert.equal(opened.state.head.x16, 128);
  const runFile = bundleRun(step(begin(), { action: 'RUN' }));
  assert.equal(openAny(runFile).kind, 'run');
  assert.throws(() => openAny({ format: 'nope' }), /Unrecognised/);
  assert.throws(() => openAny({ ...yardFile, key: 'xxxx' }), /checksum|Invalid/);
  // an unstaged yard archive cannot start the level
  const early = bundle(push(start('ochre'), 1, 0));
  assert.throws(() => openAny(early), /staged/);
});

test('run archive / rebuild from card and entries equals live replay and supports undo continuation', () => {
  let s = begin();
  for (const a of ['RUN', 'SERVICE', 'RUN']) s = step(s, { action: a });
  const again = rebuild(s.yard.card, s.yard.entries, s.params, s.history);
  assert.deepEqual(snapshot(again), snapshot(s));
  // undo: drop the last beat, then continue with a different command
  const undone = rebuild(s.yard.card, s.yard.entries, s.params, s.history.slice(0, -1));
  assert.equal(undone.clock, 2);
  const cont = step(undone, { action: 'COAST' });
  assert.equal(cont.clock, 3);
});

test('run archive / original three-track yard archive still verifies and restores', () => {
  const file = bundle(staged());
  const { key, ...rest } = file;
  assert.equal(mark(rest), key);
  const reopened = openAny(file);
  assert.equal(reopened.state.yard.card, 'ochre');
});

function driveToStop() {
  let s = begin();
  for (const a of ['RUN', 'RUN', 'RUN', 'COAST', 'COAST', 'SERVICE', 'SERVICE', 'EMERGENCY', 'SERVICE']) {
    s = step(s, { action: a });
  }
  return s;
}

// undo helper mirroring the page's undo button
export function undo(state) {
  return rebuild(state.yard.card, state.yard.entries, state.params, state.history.slice(0, -1));
}

test('run undo / each step is reversible back to the exact starting state', () => {
  let s = begin();
  const trail = [snapshot(s)];
  for (const a of ['RUN', 'BOOST', 'SERVICE', 'EMERGENCY']) {
    s = step(s, { action: a });
    trail.push(snapshot(s));
  }
  while (s.history.length) {
    s = undo(s);
    assert.deepEqual(snapshot(s), trail[s.clock]);
  }
  assert.equal(s.clock, 0);
  assert.equal(s.head.x16, 128);
});

test('run settle / DETACH is its own beat and no physics runs before the first SETTLE', () => {
  const d = step(driveToStop(), { action: 'DETACH' });
  assert.equal(d.clock, 10);
  assert.equal(d.settleCount, 0);
  assert.deepEqual(d.entities.map(e => e.x16), [320, 288, 272, 224]);
  assert.throws(() => step(d, { action: 'RUN' }), /Only SETTLE/);
  assert.throws(() => step(d, { action: 'PARK', car: 'A' }), /Only SETTLE/);
});

test('run settle / residual pressure still travels through original joints and empties', () => {
  const d = step(driveToStop(), { action: 'DETACH' });
  assert.deepEqual(d.pressure, [1, 1, 1, 1]);
  const one = step(d, { action: 'SETTLE' });
  assert.deepEqual(one.pressure, [0, 1, 1, 1]);
  const two = step(one, { action: 'SETTLE' });
  assert.deepEqual(two.pressure, [0, 0, 1, 1]);
});

test('run validation / switch changes survive only inside a full legal beat', () => {
  let s = begin();
  s = step(s, { action: 'COAST', switch: 'Dock' });
  assert.equal(s.switch, 'Dock');
  const before = structuredClone(s);
  assert.throws(() => step(s, { action: 'BOGUS', switch: 'Buffer' }));
  assert.deepEqual(s, before);
});

test('run validation / SETTLE before DETACH and DETACH after SETTLE are both rejected', () => {
  assert.throws(() => step(begin(), { action: 'SETTLE' }), /after DETACH/);
  const d = step(driveToStop(), { action: 'DETACH' });
  assert.throws(() => step(d, { action: 'DETACH' }), /Only SETTLE/);
});

test('run history / every accepted beat is recorded and carries switch and car', () => {
  let s = begin();
  s = step(s, { action: 'SERVICE', switch: 'Dock' }); // stationary, switch still recorded
  s = step(s, { action: 'PARK', car: 'A' });
  assert.deepEqual(s.history, [
    { action: 'SERVICE', switch: 'Dock' },
    { action: 'PARK', car: 'A' },
  ]);
});

test('run planner / adopted plan is stale after a manual move and must be rechecked live', () => {
  const ev = evaluateCandidates(begin(), [P1, P2, P3].join('\n'));
  let live = step(begin(), { action: 'BOOST' }); // manual divergence
  const result = simulate(live, ev.adopted.commands); // revalidation against the new reality
  assert.equal(result.ok, false);
});

import { restoreTrack } from '../journal.mjs';
import { ready } from '../orders.mjs';

// Long-train braking / anti-runaway level engine.
// All positions are x16 (1/16 of a cell), all speeds v8 (1/8 cell per beat).
export const ORDER = Object.freeze(['A', 'B', 'D', 'C']);
export const LENGTHS = Object.freeze({ A: 2, B: 1, D: 3, C: 2 });
export const MASSES = Object.freeze({ A: 2, B: 1, D: 3, C: 2 });
export const ACTIONS = Object.freeze([
  'COAST', 'RUN', 'BOOST', 'SERVICE', 'EMERGENCY',
  'PARK', 'UNPARK', 'DETACH', 'SETTLE',
]);
export const DEFAULT_PARAMS = Object.freeze({
  point16: 160, goal16: 320, end16: 352,
  fuelCap: 8, emergencyCap: 1, limit: 24,
});
const EPS = 1e-8;
const THRUST = { COAST: 0, RUN: 4, BOOST: 8, SERVICE: 0, EMERGENCY: 0, PARK: 0, UNPARK: 0, DETACH: 0, SETTLE: 0 };
const HEAD_FEED = { COAST: 0, RUN: 0, BOOST: 0, SERVICE: 1, PARK: 1, UNPARK: 1 };

export function cleanParams(input = {}) {
  const p = { ...DEFAULT_PARAMS, ...input };
  const ints = ['point16', 'goal16', 'end16', 'fuelCap', 'emergencyCap', 'limit'];
  for (const key of ints) {
    if (!Number.isInteger(p[key])) throw new RangeError(`Parameter ${key} must be an integer`);
  }
  if (!(p.point16 > 128 && p.point16 < p.goal16 && p.goal16 < p.end16 && p.end16 <= 640)) {
    throw new RangeError('Need 128 < point16 < goal16 < end16 <= 640');
  }
  if (p.fuelCap < 0 || p.fuelCap > 20) throw new RangeError('fuelCap must be 0..20');
  if (p.emergencyCap !== 0 && p.emergencyCap !== 1) throw new RangeError('emergencyCap must be 0..1');
  if (p.limit < 1 || p.limit > 28) throw new RangeError('limit must be 1..28 beats');
  return p;
}

// Joint i (0 = locomotive/head joint, i>=1 = joint between car i-1 and car i)
// passes air only when the two connector halves are opposite types.
// +hand car: entrance socket / outlet plug; -hand car: entrance plug / outlet socket.
// Locomotive outlet is a plug. Each joint is decided independently.
export function jointOpen(cars, index) {
  if (index === 0) return cars[0].hand > 0;
  return cars[index - 1].hand === cars[index].hand;
}
export function joints(cars) {
  return cars.map((_, i) => jointOpen(cars, i));
}

// Build the level from a genuinely shunted yard journal (the same record the
// original page produces). A ready flag alone is never enough: the dock must
// really hold A,B,D,C with the cars' real hands.
export function initial(yard, rawParams = {}) {
  if (!yard || !Array.isArray(yard.lines) || !ready(yard)) {
    throw new Error('Start the level from a yard really staged A, B, D, C on Dock');
  }
  const dock = yard.lines[2];
  if (dock.map(car => car.id).join('') !== ORDER.join('')) {
    throw new Error('Dock manifest is not A, B, D, C');
  }
  const cars = ORDER.map(id => {
    const car = dock.find(item => item.id === id);
    return { id, hand: car.hand, len: LENGTHS[id], mass: MASSES[id] };
  });
  const params = cleanParams(rawParams);
  return {
    phase: 'run',
    cars,
    head: { x16: 128, v8: 0 },
    pressure: [0, 0, 0, 0],
    branch: null,
    switch: 'Dock',
    park: null,
    clock: 0,
    fuel: params.fuelCap,
    emergency: params.emergencyCap,
    fuelUsed: 0,
    emergencyUsed: 0,
    params,
    yard: { card: yard.card, entries: yard.entries.map(entry => ({ ...entry })) },
    history: [],
    entities: null,
    detach: null,
    settleCount: 0,
    unsafe: 0,
  };
}

export function rebuild(card, entries, params, commands) {
  const yard = restoreTrack(card, entries);
  let state = initial(yard, params);
  for (const command of commands) state = step(state, command);
  return state;
}

// Closed [rear, front] x16 interval of every car while the train is coupled.
export function runIntervals(state) {
  const intervals = [];
  let front = state.head.x16;
  for (const car of state.cars) {
    intervals.push({ id: car.id, front, rear: front - car.len * 16 });
    intervals.at(-1).len = car.len * 16;
    front -= car.len * 16;
  }
  return intervals;
}

export function switchOccupied(state) {
  const point = state.params.point16;
  return runIntervals(state).some(iv => point >= iv.rear - EPS && point <= iv.front + EPS);
}

function nextPressure(state, feed) {
  const open = joints(state.cars);
  const next = [0, 0, 0, 0];
  next[0] = open[0] ? feed : 0;
  for (let i = 1; i < state.cars.length; i++) {
    next[i] = open[i] ? state.pressure[i - 1] : 0;
  }
  return next;
}

export function validate(state, command) {
  if (!command || typeof command !== 'object') return new Error('Malformed command');
  const { action, switch: sw, car } = command;
  if (!ACTIONS.includes(action)) return new Error(`Unknown action ${String(action)}`);
  if (sw !== undefined && sw !== 'Dock' && sw !== 'Buffer') return new Error('Switch must be Dock or Buffer');
  const namesCar = action === 'PARK' || action === 'UNPARK';
  if (namesCar && !ORDER.includes(car)) return new Error('PARK/UNPARK needs a real car id');
  if (!namesCar && car !== undefined) return new Error('Only PARK/UNPARK name a car');
  if (state.phase !== 'run' && state.phase !== 'settle') {
    return new Error(`Level already finished (${state.phase})`);
  }
  if (state.phase === 'settle') {
    if (action !== 'SETTLE' || sw !== undefined) return new Error('Only SETTLE is possible after DETACH');
    return null;
  }
  if (action === 'SETTLE') return new Error('SETTLE is only possible after DETACH');
  if (state.clock >= state.params.limit) return new Error('Beat limit already reached');
  if (action === 'RUN' && state.fuel < 1) return new Error('Not enough fuel for RUN');
  if (action === 'BOOST' && state.fuel < 3) return new Error('Not enough fuel for BOOST');
  if (action === 'EMERGENCY' && state.emergency < 1) return new Error('No emergency reserve left');
  if ((action === 'RUN' || action === 'BOOST') && state.park !== null) {
    return new Error('The movable chock is fitted: traction forbidden');
  }
  if (action === 'PARK') {
    if (state.head.v8 !== 0) return new Error('PARK is only possible at v8 = 0');
    if (state.park !== null) return new Error('UNPARK the current car before PARK elsewhere');
  }
  if (action === 'UNPARK') {
    if (state.head.v8 !== 0) return new Error('UNPARK is only possible at v8 = 0');
    if (state.park !== car) return new Error('That car has no chock fitted');
  }
  if (action === 'DETACH' && !(
    state.head.x16 === state.params.goal16 &&
    state.head.v8 === 0 &&
    state.branch === 'Dock'
  )) {
    return new Error('DETACH needs v8 = 0, head at goal16, train really on Dock');
  }
  if (sw !== undefined && sw !== state.switch && switchOccupied(state)) {
    return new Error('The point sits inside a car interval this beat: switch locked');
  }
  return null;
}

function detachCoupled(state) {
  const intervals = runIntervals(state);
  state.entities = state.cars.map((car, i) => ({
    id: car.id, hand: car.hand, len: car.len, mass: car.mass,
    x16: intervals[i].front, v8: 0,
  }));
  state.detach = { fronts: intervals.map(iv => iv.front) };
  state.settleCount = 0;
  state.unsafe = 0;
  state.phase = 'settle';
}

// Weighted least squares under v_front >= v_rear for cars touching at beat
// start, and every new speed >= 0. Pool-adjacent-violators gives the unique
// weighted isotonic solution; non-touching neighbours form separate runs.
function solveVelocities(entities, targets, touching) {
  const runs = [];
  let start = 0;
  for (let i = 1; i < entities.length; i++) {
    if (!touching[i]) { runs.push([start, i - 1]); start = i; }
  }
  runs.push([start, entities.length - 1]);
  const velocities = new Array(entities.length).fill(0);
  for (const [a, b] of runs) {
    const blocks = [];
    for (let i = a; i <= b; i++) {
      blocks.push({ l: i, r: i, sum: entities[i].mass * targets[i], mass: entities[i].mass });
    }
    let merging = true;
    while (merging) {
      merging = false;
      for (let k = 0; k < blocks.length - 1; k++) {
        const left = blocks[k];
        const right = blocks[k + 1];
        if (left.sum / left.mass < right.sum / right.mass - 1e-12) {
          blocks.splice(k, 2, {
            l: left.l, r: right.r,
            sum: left.sum + right.sum, mass: left.mass + right.mass,
          });
          merging = true;
          break;
        }
      }
    }
    for (const block of blocks) {
      const mean = Math.max(0, block.sum / block.mass);
      for (let i = block.l; i <= block.r; i++) velocities[i] = mean;
    }
  }
  return velocities;
}

function settleBeat(state) {
  state.pressure = nextPressure(state, 0);
  const entities = state.entities;
  const touching = [false];
  for (let i = 1; i < entities.length; i++) {
    const gap = entities[i - 1].x16 - entities[i].x16;
    touching.push(Math.abs(gap - entities[i - 1].len * 16) <= EPS);
  }
  const targets = entities.map((entity, i) =>
    entity.v8 + 1 - 8 * state.pressure[i] - 8 * (state.park === entity.id ? 1 : 0));
  let velocities = solveVelocities(entities, targets, touching);
  // Safety net: the beat-start contact rule must never let a rear car pass
  // through a front car. If it ever did, treat the pair as coupled and redo.
  for (let guard = 0; guard < entities.length; guard++) {
    let collision = -1;
    for (let i = 1; i < entities.length; i++) {
      const frontNext = entities[i - 1].x16 + entities[i - 1].v8 + velocities[i - 1];
      const rearNext = entities[i].x16 + entities[i].v8 + velocities[i];
      if (frontNext - rearNext < entities[i - 1].len * 16 - EPS) { collision = i; break; }
    }
    if (collision < 0) break;
    touching[collision] = true;
    velocities = solveVelocities(entities, targets, touching);
  }
  entities.forEach((entity, i) => {
    entity.x16 = entity.x16 + entity.v8 + velocities[i];
    entity.v8 = velocities[i];
  });
  state.settleCount += 1;
  entities.forEach((entity, i) => {
    if (Math.abs(entity.x16 - state.detach.fronts[i]) > EPS) state.unsafe += 1;
  });
  if (state.settleCount >= 5) {
    state.phase = state.unsafe > 0 ? 'rolled' : 'won';
  }
}

// One validated beat. Either the whole command is legal and the state advances,
// or it throws and nothing observable changes (callers keep the old state).
export function step(state, command) {
  const error = validate(state, command);
  if (error) throw error;
  const next = structuredClone(state);
  next.clock += 1;
  next.history.push(structuredClone(command));
  if (command.switch !== undefined) next.switch = command.switch;

  if (next.phase === 'settle') {
    settleBeat(next);
  } else if (command.action === 'DETACH') {
    detachCoupled(next);
  } else {
    if (command.action === 'RUN') { next.fuel -= 1; next.fuelUsed += 1; }
    if (command.action === 'BOOST') { next.fuel -= 3; next.fuelUsed += 3; }
    if (command.action === 'EMERGENCY') {
      next.emergency -= 1;
      next.emergencyUsed += 1;
      next.pressure = [1, 1, 1, 1]; // each car's own reservoir, no joint bypass
    } else {
      next.pressure = nextPressure(next, HEAD_FEED[command.action] ?? 0);
    }
    if (command.action === 'PARK') next.park = command.car;
    if (command.action === 'UNPARK') next.park = null;

    let brake = 0;
    next.cars.forEach((car, i) => {
      brake += car.mass * (next.pressure[i] + (next.park === car.id ? 1 : 0));
    });
    const v8 = Math.min(16, Math.max(0, next.head.v8 + THRUST[command.action] + 1 - brake));
    const x16 = next.head.x16 + next.head.v8 + v8;
    if (x16 > next.params.end16 + EPS) {
      next.head = { x16, v8 };
      next.phase = 'runaway';
      return next;
    }
    if (next.head.x16 <= next.params.point16 + EPS && x16 > next.params.point16 + EPS) {
      next.branch = next.switch; // the branch actually entered
    }
    next.head = { x16, v8 };
  }

  if ((next.phase === 'run' || next.phase === 'settle') && next.clock >= next.params.limit) {
    next.phase = 'timeout';
  }
  return next;
}

// Which cars actually touch at the current beat (coupled run = one group).
export function contactGroups(state) {
  if (state.phase === 'run') return [state.cars.map(car => car.id)];
  if (!state.entities) return [];
  const groups = [];
  let group = [state.entities[0].id];
  for (let i = 1; i < state.entities.length; i++) {
    const gap = state.entities[i - 1].x16 - state.entities[i].x16;
    if (Math.abs(gap - state.entities[i - 1].len * 16) <= EPS) group.push(state.entities[i].id);
    else { groups.push(group); group = [state.entities[i].id]; }
  }
  groups.push(group);
  return groups;
}

export function snapshot(state) {
  return structuredClone({
    phase: state.phase,
    head: state.head,
    pressure: state.pressure,
    park: state.park,
    branch: state.branch,
    switch: state.switch,
    entities: state.entities,
    unsafe: state.unsafe,
    settleCount: state.settleCount,
    clock: state.clock,
    contacts: contactGroups(state),
    intervals: state.phase === 'run' ? runIntervals(state) : null,
  });
}

// Dry run of DETACH + five SETTLE beats. Never mutates the live state.
export function trial(state) {
  const detachError = validate(state, { action: 'DETACH' });
  if (detachError) return { ok: false, reason: detachError.message };
  let probe = structuredClone(state);
  probe = step(probe, { action: 'DETACH' });
  const frames = [snapshot(probe)];
  while (probe.phase === 'settle') {
    probe = step(probe, { action: 'SETTLE' });
    frames.push(snapshot(probe));
  }
  return { ok: true, outcome: probe.phase, unsafe: probe.unsafe, frames, final: snapshot(probe) };
}

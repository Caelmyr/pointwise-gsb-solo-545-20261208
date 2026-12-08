import { push, start } from '../journal.mjs';
import { ready } from '../orders.mjs';
import {
  initial, step, trial, contactGroups, runIntervals, cleanParams, ORDER,
} from './engine.mjs';
import { evaluateCandidates } from './planner.mjs';
import { bundleRun, openAny } from './run-archive.mjs';
import { stagedYard } from './staging.mjs';
import { drawRun } from './run-plate.mjs';

const el = id => document.getElementById(id);
const text = (tag, content) => Object.assign(document.createElement(tag), { textContent: content });

let yard = null;            // genuine staged yard journal (original page data)
let state = null;           // live level state, only ever changed by step()/rebuild
let paramsDraft = null;     // parameter form values
let adopted = null;         // { commands, index, baseClock } adopted from the planner

function say(message) { el('run-status').textContent = message; }

function invalidateAdoption(reason) {
  if (adopted) {
    adopted = null;
    el('adopted-box').textContent = reason;
  }
}

function option(label, value) {
  const row = document.createElement('option');
  row.textContent = label;
  row.value = value;
  return row;
}

// ---------- staging from the original yard machinery ----------
function renderYard() {
  const box = el('yard-view');
  box.replaceChildren();
  const rows = [['Foundry', 0], ['Buffer', 1], ['Dock', 2]];
  for (const [name, index] of rows) {
    const row = text('div', '');
    row.className = 'lane';
    const cars = text('div', yard.lines[index].map(c => `${c.id}${c.hand > 0 ? '+' : '−'}`).join(' ') || 'empty');
    row.append(text('span', name), cars);
    box.append(row);
  }
  el('yard-ready').textContent = ready(yard)
    ? 'Manifest ready: A, B, D, C — open the level below.'
    : 'Shunt until Dock holds A, B, D, C head-to-tail.';
}

function ensureYard() {
  if (!yard) {
    yard = stagedYard(el('card-select').value);
    renderYard();
  }
}

el('stage-eight').onclick = () => {
  yard = stagedYard(el('card-select').value);
  renderYard();
  say('Staged with the eight real Buffer/Foundry/Dock transfers.');
};
el('shunt-do').onclick = () => {
  ensureYard();
  const from = Number(el('shunt-from').value);
  const to = Number(el('shunt-to').value);
  try {
    yard = push(yard, from, to);
    renderYard();
    invalidateAdoption('Yard changed: adopted plan paused.');
  } catch (error) { say(error.message); }
};
el('card-select').onchange = () => {
  yard = start(el('card-select').value);
  renderYard();
};
for (const id of ['shunt-from', 'shunt-to']) {
  el(id).replaceChildren(...['Foundry', 'Buffer', 'Dock'].map((label, i) => option(label, i)));
}
el('shunt-to').value = '2';
el('car-select').replaceChildren(...ORDER.map(id => option(id, id)));

el('open-level').onclick = () => {
  ensureYard();
  if (!ready(yard)) { say('The yard is not staged A, B, D, C on Dock yet.'); return; }
  startLevel(cleanParams(paramsDraft));
};

function startLevel(params) {
  state = initial(yard, params);
  adopted = null;
  render();
  say('Level opened from the real staged yard. Heads: A B D C with their true hands.');
}

// ---------- parameters ----------
function readParams() {
  const params = {
    point16: Number(el('p-point').value),
    goal16: Number(el('p-goal').value),
    end16: Number(el('p-end').value),
    fuelCap: Number(el('p-fuel').value),
    emergencyCap: Number(el('p-emergency').value),
    limit: Number(el('p-limit').value),
  };
  return cleanParams(params);
}
function fillParams() {
  const p = state?.params ?? cleanParams({});
  el('p-point').value = p.point16;
  el('p-goal').value = p.goal16;
  el('p-end').value = p.end16;
  el('p-fuel').value = p.fuelCap;
  el('p-emergency').value = p.emergencyCap;
  el('p-limit').value = p.limit;
  paramsDraft = { ...p };
}
el('apply-params').onclick = () => {
  let params;
  try { params = readParams(); }
  catch (error) { say(`Bad parameters — old game kept: ${error.message}`); return; }
  if (!yard || !ready(yard)) { say('Stage the yard first.'); return; }
  startLevel(params);
  say('Practice parameters applied; level restarted from the same real manifest.');
};

// ---------- single-beat driving ----------
function currentCommand() {
  const action = el('action-select').value;
  const command = { action };
  const sw = el('beat-switch').value;
  if (sw !== 'keep') command.switch = sw;
  if (action === 'PARK' || action === 'UNPARK') command.car = el('car-select').value;
  return command;
}
el('beat-go').onclick = () => {
  if (!state) { say('Open the level first.'); return; }
  try {
    const command = currentCommand();
    state = step(state, command);
    invalidateAdoption('Manual beat played: adopted plan paused and must be rechecked.');
    render();
    const detail = [command.action, command.switch, command.car].filter(Boolean).join(' ');
    if (state.phase !== 'run' && state.phase !== 'settle') say(`Beat ${state.clock} (${detail}) — level ended: ${state.phase}.`);
    else say(`Beat ${state.clock} accepted: ${detail}.`);
  } catch (error) { say(`Rejected, nothing changed: ${error.message}`); }
};
el('undo').onclick = () => {
  if (!state) { say('Open the level first.'); return; }
  if (state.history.length === 0) { say('Nothing to undo.'); return; }
  state = rebuildFromHistory(state.history.slice(0, -1));
  invalidateAdoption('Undo: adopted plan paused and must be rechecked.');
  render();
  say('Last beat undone; physics rebuilt from the real history.');
};
el('refresh').onclick = () => {
  if (!state) { say('Open the level first.'); return; }
  startLevel(state.params);
  say('Level refreshed to the opening state.');
};
function rebuildFromHistory(commands) {
  // Replay through the engine rather than trusting any cached quantities.
  let fresh = initial(yard, state.params);
  for (const command of commands) fresh = step(fresh, command);
  return fresh;
}

// ---------- trial five-beat settle (never executes) ----------
el('trial').onclick = () => {
  if (!state) { say('Open the level first.'); return; }
  const result = trial(state);
  const box = el('trial-box');
  box.replaceChildren();
  if (!result.ok) { say(`Trial unavailable: ${result.reason}`); box.textContent = '—'; return; }
  box.append(text('p', `Dry run only — the live level is unchanged. Predicted outcome: ${result.outcome}, unsafe car-beats: ${result.unsafe}.`));
  const table = document.createElement('table');
  table.append(...result.frames.map((frame, i) => {
    const row = document.createElement('tr');
    const fronts = frame.entities.map(e => e.id + '=' + Math.round(e.x16 * 1e6) / 1e6).join(' ');
    row.append(text('td', String(i)), text('td', fronts), text('td', frame.pressure.join('')), text('td', frame.contacts.map(g => g.join('·')).join(' | ')));
    return row;
  }));
  box.append(table);
  say('Five-beat detach trial computed; press DETACH yourself to really run it.');
};

// ---------- candidates and adoption ----------
el('evaluate').onclick = () => {
  if (!state) { say('Open the level first.'); return; }
  const result = evaluateCandidates(state, el('candidates').value);
  const box = el('adopted-box');
  box.replaceChildren();
  if (!result.ok) { say(result.reason); box.textContent = 'No plan adopted; live state unchanged.'; return; }
  adopted = { commands: result.adopted.commands, index: result.adopted.index, baseClock: state.clock };
  const summary = result.results.map(r => r.ok
    ? `#${r.index + 1}: beats ${r.metrics.beats}, fuel ${r.metrics.fuel}, emergency ${r.metrics.emergency}`
    : `#${r.index + 1}: ${r.reason}`).join(' · ');
  box.append(
    text('p', `Frontier: ${result.frontier.map(f => '#' + (f.index + 1)).join(', ')} (no plan dominates another on all three metrics). Adopted #${result.adopted.index + 1} deterministically as the first nondominated input.`),
    text('p', summary),
  );
  say('Plan adopted from the current live state. Execute beat by beat below.');
};
el('run-adopted').onclick = () => {
  if (!state) { say('Open the level first.'); return; }
  if (!adopted) { say('Adopt a plan first.'); return; }
  const executed = state.clock - adopted.baseClock;
  if (executed < 0) {
    invalidateAdoption('Clock moved before adoption point: plan paused.');
    say('Adopted plan is stale against the current state — paused, nothing executed.');
    return;
  }
  const remaining = adopted.commands.slice(executed);
  // Re-validate every remaining beat against the live state before anything
  // advances. A manual change that broke the plan throws here and keeps the
  // live game untouched.
  let probe = structuredClone(state);
  for (const command of remaining) probe = step(probe, command);
  if (probe.phase !== 'won') {
    invalidateAdoption('Adopted plan no longer completes from the live state.');
    say('Adopted plan is stale against the current state — paused, nothing executed.');
    return;
  }
  state = probe;
  adopted = null;
  render();
  say('Adopted plan executed beat by beat through the real engine.');
};

// ---------- save / reopen ----------
function download(name, source, type) {
  const address = type ? URL.createObjectURL(new Blob([source], { type })) : source;
  const node = document.createElement('a');
  node.href = address;
  node.download = name;
  node.click();
  if (type) setTimeout(() => URL.revokeObjectURL(address), 1000);
}
el('save-run').onclick = () => {
  if (!state) { say('Open the level first.'); return; }
  download('loop-siding-run.json', JSON.stringify(bundleRun(state), null, 2), 'application/json');
  say('Run archive saved: real yard journal, parameters and action history.');
};
el('open-run').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const opened = openAny(data);
    // Rebuild the matching yard journal for the mini shunter view.
    yard = opened.state.yard.entries.reduce(
      (record, move) => push(record, move.from, move.to), start(opened.state.yard.card),
    );
    el('card-select').value = opened.state.card;
    state = opened.state;
    adopted = null;
    fillParams();
    renderYard();
    render();
    say(`Reopened ${opened.kind} archive and rebuilt every quantity from the real histories (${state.clock} beats).`);
  } catch (error) {
    say(`Bad archive — current game kept: ${error.message}`);
  }
  event.target.value = '';
};

// ---------- rendering ----------
function render() {
  if (!state) return;
  drawRun(el('run-chart'), state);
  const rows = [];
  const entities = state.entities;
  state.cars.forEach((car, i) => {
    const interval = entities
      ? { front: entities[i].x16, rear: entities[i].x16 - entities[i].len * 16 }
      : runIntervals(state)[i];
    rows.push({
      id: car.id,
      hand: car.hand,
      front: Math.round(interval.front * 1e6) / 1e6,
      rear: Math.round(interval.rear * 1e6) / 1e6,
      v8: entities ? Math.round(entities[i].v8 * 1e6) / 1e6 : state.head.v8,
      pressure: state.pressure[i],
      park: state.park === car.id,
    });
  });
  el('car-table').replaceChildren(...rows.map(r => {
    const tr = document.createElement('tr');
    tr.append(
      text('td', `${r.id}${r.hand > 0 ? '+' : '−'}`),
      text('td', String(r.front)),
      text('td', String(r.rear)),
      text('td', String(r.v8)),
      text('td', String(r.pressure)),
      text('td', r.park ? 'CHOCK' : '—'),
    );
    return tr;
  }));
  el('meta-box').replaceChildren(
    text('p', `Phase: ${state.phase} · beat ${state.clock}/${state.params.limit} · head x16 ${state.head.x16} · v8 ${state.head.v8}`),
    text('p', `Switch: ${state.switch} · branch actually entered: ${state.branch ?? 'not yet'} · chock: ${state.park ?? 'none'}`),
    text('p', `Fuel ${state.fuel}/${state.params.fuelCap} (used ${state.fuelUsed}) · emergency ${state.emergency}/${state.params.emergencyCap} (used ${state.emergencyUsed})`),
    text('p', `Contact groups: ${contactGroups(state).map(g => g.join('·')).join(' | ')}${state.phase === 'settle' || state.phase === 'rolled' || state.phase === 'won' ? ` · settle ${state.settleCount}/5 · unsafe ${state.unsafe}` : ''}`),
  );
  el('history-view').replaceChildren(...state.history.map((command, i) => {
    const parts = [command.action];
    if (command.switch) parts.push(command.switch);
    if (command.car) parts.push(command.car);
    return text('li', `${i + 1}. ${parts.join(' ')}`);
  }));
  el('beat-switch').value = 'keep';
}

// ---------- boot ----------
el('action-select').replaceChildren(...[
  'COAST', 'RUN', 'BOOST', 'SERVICE', 'EMERGENCY', 'PARK', 'UNPARK', 'DETACH', 'SETTLE',
].map(a => option(a, a)));
el('beat-switch').replaceChildren(
  option('keep switch', 'keep'), option('Dock', 'Dock'), option('Buffer', 'Buffer'),
);
yard = start('ochre');
renderYard();
fillParams();
el('candidates').value = [
  'RUN; RUN; RUN; COAST; COAST; SERVICE; SERVICE; EMERGENCY; SERVICE; PARK A; DETACH; SETTLE; SETTLE; SETTLE; SETTLE; SETTLE',
  'RUN; RUN; RUN; COAST; SERVICE; COAST; SERVICE; SERVICE; SERVICE; SERVICE; PARK A; DETACH; SETTLE; SETTLE; SETTLE; SETTLE; SETTLE',
  'RUN; RUN; COAST; COAST; COAST; COAST; SERVICE; SERVICE; SERVICE; COAST; EMERGENCY; PARK A; DETACH; SETTLE; SETTLE; SETTLE; SETTLE; SETTLE',
].join('\n');
say('Choose a card, stage the yard, then open the level.');

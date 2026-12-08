import { step, validate, ACTIONS } from './engine.mjs';

// Candidate text: 1..8 lines; each line is a plan of 1..28 beats.
// Beats are separated by ';' or ','; tokens separated by spaces.
// ACTION [Dock|Buffer] [car-id].
export function parseCandidate(text, index) {
  const beatTexts = text.split(/[;,]/).map(part => part.trim()).filter(Boolean);
  if (beatTexts.length < 1) return { ok: false, reason: `Candidate ${index + 1} is empty`, index };
  if (beatTexts.length > 28) {
    return { ok: false, reason: `Candidate ${index + 1} exceeds 28 beats`, index };
  }
  const commands = [];
  for (const beatText of beatTexts) {
    const tokens = beatText.split(/\s+/).filter(Boolean);
    const action = tokens[0];
    if (!ACTIONS.includes(action)) {
      return { ok: false, reason: `Candidate ${index + 1}: unknown action "${beatText}"`, index };
    }
    const command = { action };
    for (const token of tokens.slice(1)) {
      if (token === 'Dock' || token === 'Buffer') {
        if (command.switch !== undefined) {
          return { ok: false, reason: `Candidate ${index + 1}: two switches in one beat`, index };
        }
        command.switch = token;
      } else if (/^[A-D]$/.test(token)) {
        if (command.car !== undefined) {
          return { ok: false, reason: `Candidate ${index + 1}: two car ids in one beat`, index };
        }
        command.car = token;
      } else {
        return { ok: false, reason: `Candidate ${index + 1}: bad token "${token}"`, index };
      }
    }
    commands.push(command);
  }
  return { ok: true, commands, index };
}

// Validate every beat against the actual current state before advancing.
// A rejected candidate leaves the caller's state untouched.
export function simulate(state, commands) {
  let probe = structuredClone(state);
  for (let i = 0; i < commands.length; i++) {
    const error = validate(probe, commands[i]);
    if (error) return { ok: false, reason: `Beat ${i + 1}: ${error.message}` };
    probe = step(probe, commands[i]);
  }
  if (probe.phase !== 'won') {
    return { ok: false, reason: `Plan ends ${probe.phase}, not won` };
  }
  return {
    ok: true,
    state: probe,
    metrics: {
      beats: probe.clock,
      fuel: probe.fuelUsed,
      emergency: probe.emergencyUsed,
    },
  };
}

function dominates(a, b) {
  const noWorse = a.beats <= b.beats && a.fuel <= b.fuel && a.emergency <= b.emergency;
  const better = a.beats < b.beats || a.fuel < b.fuel || a.emergency < b.emergency;
  return noWorse && better;
}

// Evaluate up to 8 candidate lines from the current live state and adopt one
// nondominated completion. The search never leaves the supplied candidates and
// uses no weights: with multiple nondominated picks the first input wins,
// deterministically, after every dominated plan has been eliminated.
export function evaluateCandidates(state, text) {
  const lines = text.split(/\n+/).map(line => line.trim()).filter(Boolean);
  if (lines.length < 1) return { ok: false, reason: 'Give at least one candidate plan' };
  if (lines.length > 8) return { ok: false, reason: 'At most 8 candidate plans' };
  const parsed = lines.map((line, i) => parseCandidate(line, i));
  const parseError = parsed.find(item => !item.ok);
  if (parseError) return { ok: false, reason: parseError.reason };

  const results = [];
  for (const item of parsed) {
    const result = simulate(state, item.commands);
    results.push({
      index: item.index,
      commands: item.commands,
      ok: result.ok,
      reason: result.reason,
      metrics: result.metrics ?? null,
    });
  }
  const winners = results.filter(r => r.ok);
  if (winners.length === 0) {
    return { ok: false, reason: 'No candidate completes: ' + results.map(r => `#${r.index + 1} ${r.reason}`).join('; '), results };
  }
  const frontier = winners.filter(candidate =>
    !winners.some(other => other !== candidate && dominates(other.metrics, candidate.metrics)));
  frontier.sort((a, b) => a.index - b.index);
  const adopted = frontier[0];
  return { ok: true, adopted, frontier, results };
}

import { LENGTHS, runIntervals } from './engine.mjs';

const W = 760;
const H = 230;
const MARGIN = 28;
const COLORS = { A: '#a64832', B: '#c07a2e', D: '#7d5a36', C: '#8c3929' };

function scaleOf(params) {
  return (W - MARGIN * 2) / (params.end16 + 48);
}

export function drawRun(canvas, state) {
  const ctx = canvas.getContext('2d');
  const scale = scaleOf(state.params);
  const x = x16 => MARGIN + x16 * scale;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#f6e9cc';
  ctx.fillRect(0, 0, W, H);

  // rails
  const railY = 118;
  ctx.strokeStyle = '#5a534b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(MARGIN, railY - 9);
  ctx.lineTo(W - MARGIN, railY - 9);
  ctx.moveTo(MARGIN, railY + 9);
  ctx.lineTo(W - MARGIN, railY + 9);
  ctx.stroke();

  const marker = (x16, label, color) => {
    const px = x(x16);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, railY - 34);
    ctx.lineTo(px, railY + 34);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.font = '600 11px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(label, px, railY - 42);
  };
  marker(state.params.point16, `point ${state.params.point16}`, '#34506b');
  marker(state.params.goal16, `goal ${state.params.goal16}`, '#3f6b3f');
  marker(state.params.end16, `end ${state.params.end16}`, '#8c2f29');

  // cars
  const drawCar = (front, rear, id, hand, parked) => {
    const left = x(rear);
    const width = Math.max(3, (front - rear) * scale);
    ctx.fillStyle = COLORS[id] ?? '#8c3929';
    ctx.fillRect(left, railY - 16, width, 32);
    ctx.strokeStyle = parked ? '#f2c14e' : '#412b26';
    ctx.lineWidth = parked ? 3 : 1;
    ctx.strokeRect(left, railY - 16, width, 32);
    ctx.fillStyle = '#fff0d5';
    ctx.font = '700 12px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${id}${hand > 0 ? '+' : '−'}`, left + width / 2, railY);
    if (parked) {
      ctx.fillStyle = '#f2c14e';
      ctx.beginPath();
      ctx.moveTo(left + width / 2, railY + 22);
      ctx.lineTo(left + width / 2 - 7, railY + 34);
      ctx.lineTo(left + width / 2 + 7, railY + 34);
      ctx.closePath();
      ctx.fill();
    }
  };

  if (state.entities) {
    // detached: every body has its own real position, gaps are visible
    state.entities.forEach(entity => {
      drawCar(entity.x16, entity.x16 - entity.len * 16, entity.id, entity.hand, state.park === entity.id);
    });
  } else {
    const intervals = runIntervals(state);
    state.cars.forEach((car, i) => {
      drawCar(intervals[i].front, intervals[i].rear, car.id, car.hand, state.park === car.id);
    });
  }

  // head marker
  const headX = x(state.entities ? state.entities[0].x16 : state.head.x16);
  ctx.fillStyle = '#412b26';
  ctx.beginPath();
  ctx.arc(headX, railY - 26, 4, 0, Math.PI * 2);
  ctx.fill();

  // status strip
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#5a534b';
  ctx.font = '600 12px system-ui';
  ctx.fillText(`beat ${state.clock}/${state.params.limit} · ${state.phase}`, MARGIN, 24);
  ctx.textAlign = 'right';
  ctx.fillText(`switch ${state.switch} · branch ${state.branch ?? '—'}`, W - MARGIN, 24);
  ctx.textAlign = 'left';
  ctx.fillText(`fuel ${state.fuel}/${state.params.fuelCap} · emergency ${state.emergency}/${state.params.emergencyCap}`, MARGIN, H - 12);
  ctx.textAlign = 'right';
  if (state.phase === 'settle' || state.phase === 'rolled' || state.phase === 'won') {
    ctx.fillText(`settle ${state.settleCount}/5 · unsafe ${state.unsafe}`, W - MARGIN, H - 12);
  } else {
    ctx.fillText(`v8 ${state.head.v8} · head x16 ${state.head.x16}`, W - MARGIN, H - 12);
  }
  return { width: W, height: H, scale, lengths: LENGTHS };
}

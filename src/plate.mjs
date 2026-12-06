import { capacities, lanes } from './stock.mjs';
export function draw(canvas,lines) {
  const brush=canvas.getContext('2d');
  brush.fillStyle='#f6e9cc'; brush.fillRect(0,0,480,198);
  brush.font='600 12px system-ui'; brush.textBaseline='middle';
  for(let index=0;index<lines.length;index++) {
    const y=44+53*index;
    brush.fillStyle='#5a534b'; brush.fillText(lanes[index],18,y);
    brush.fillRect(89,y-13,372,2); brush.fillRect(89,y+11,372,2);
    for(let sl=0;sl<capacities[index];sl++) {
      const x=106+sl*80; const car=lines[index][sl];
      brush.fillStyle=car?'#a64832':'#e4d5b8'; brush.fillRect(x,y-10,63,20);
      if(car) { brush.fillStyle='#fff0d5'; brush.fillText(car,x+26,y); }
    }
  }
}

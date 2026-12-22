// Corners are clockwise in image coordinates. The first is the output's top left.
export const fullFrame = () => [{x:0,y:0}, {x:1,y:0}, {x:1,y:1}, {x:0,y:1}];
export const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
export const distance = (a, b) => Math.hypot(b.x-a.x, b.y-a.y);
export const cross = (a,b,c) => (b.x-a.x)*(c.y-a.y) - (b.y-a.y)*(c.x-a.x);
export const scalePoints = (points, w, h) => points.map(p => ({x:p.x*w, y:p.y*h}));

export function validCrop(points) {
  return points.length === 4 && points.every((a,i) => {
    const b=points[(i+1)%4], c=points[(i+2)%4];
    return a.x>=0 && a.x<=1 && a.y>=0 && a.y<=1 &&
      distance(a,b) >= .024 && cross(a,b,c) > .001;
  });
}

// Each drag uses its initial shape and the total pointer delta. Stop at the
// closest valid position, even when the finger jumps across another corner.
export function moveCrop(points, indices, dx, dy) {
  for (const i of indices) {
    dx=clamp(dx, -points[i].x, 1-points[i].x);
    dy=clamp(dy, -points[i].y, 1-points[i].y);
  }
  const move = t => points.map((p,i) => indices.includes(i)
    ? {x:clamp(p.x+dx*t,0,1), y:clamp(p.y+dy*t,0,1)} : p);
  const result=move(1);
  if (validCrop(result)) return result;
  let lo=0, hi=1;
  for (let step=0; step<12; step++) {
    const mid=(lo+hi)/2;
    if (validCrop(move(mid))) lo=mid;
    else hi=mid;
  }
  return move(lo);
}

export function rotateRight(points) {
  return [points[3], ...points.slice(0,3)].map(p => ({x:1-p.y, y:p.x}));
}

export function outputSize([a,b,c,d]) {
  const w=Math.max(distance(a,b),distance(d,c));
  const h=Math.max(distance(a,d),distance(b,c));
  // Keep both canvases below mobile browser allocation limits.
  const scale=Math.min(1, 8192/Math.max(w,h), Math.sqrt(15e6/(w*h)));
  return {width:Math.max(1,Math.round(w*scale)), height:Math.max(1,Math.round(h*scale))};
}

// Inverse map the output unit square into the photographed quadrilateral.
// Using pixel centres and bilinear sampling keeps small text readable.
export function rectify({pixels, width, height, points, outWidth, outHeight}) {
  const [a,b,c,d]=points;
  const sx=a.x-b.x+c.x-d.x, sy=a.y-b.y+c.y-d.y;
  const den=cross(c,b,d);
  if (Math.abs(den)<1e-7) throw new Error('Choose a wider crop.');
  const g=(sx*(d.y-c.y)-sy*(d.x-c.x))/den;
  const h=(sy*(b.x-c.x)-sx*(b.y-c.y))/den;
  const ax=(b.x-a.x+g*b.x)/outWidth, ay=(b.y-a.y+g*b.y)/outWidth;
  const bx=(d.x-a.x+h*d.x)/outHeight, by=(d.y-a.y+h*d.y)/outHeight;
  const du=g/outWidth, dv=h/outHeight;
  const out=new Uint8ClampedArray(outWidth*outHeight*4);
  let dst=0;
  for(let y=0;y<outHeight;y++) {
    let px=a.x+bx*(y+.5)+ax*.5, py=a.y+by*(y+.5)+ay*.5, z=1+dv*(y+.5)+du*.5;
    for(let x=0;x<outWidth;x++,px+=ax,py+=ay,z+=du) {
      const ix=clamp(px/z-.5,0,width-1), iy=clamp(py/z-.5,0,height-1);
      const left=ix|0, top=iy|0, fx=ix-left, fy=iy-top;
      const i=(top*width+left)*4, j=left+1<width?i+4:i;
      const row=top+1<height?width*4:0;
      for(let k=0;k<3;k++) {
        const v=pixels[i+k]*(1-fx)+pixels[j+k]*fx;
        const w=pixels[i+row+k]*(1-fx)+pixels[j+row+k]*fx;
        out[dst++]=v+(w-v)*fy;
      }
      out[dst++]=255;
    }
  }
  return out;
}

import { clamp, cross, distance, scalePoints, validCrop } from './geometry.js';

// Component scanlines supply only their two outermost points. The convex
// hull ignores gaps in the printing and most fingers crossing the paper.
function outline(left, right, top, bottom) {
  const a=[], b=[];
  for(let y=top;y<=bottom;y++) {
    const p={x:left[y]+.5, y:y+.5}, q={x:right[y]+.5, y:y+.5};
    while(a.length>=2 && cross(a.at(-2),a.at(-1),p)>=0) a.pop();
    while(b.length>=2 && cross(b.at(-2),b.at(-1),q)<=0) b.pop();
    a.push(p);
    b.push(q);
  }
  const hull=b.concat(a.reverse());
  if(hull.length<4) return null;
  // Drop the least significant bend first, leaving the four dominant corners.
  while(hull.length>4) {
    const n=hull.length;
    let min=Infinity, index=0;
    for(let i=0;i<n;i++) {
      const area=Math.abs(cross(hull[(i+n-1)%n], hull[i], hull[(i+1)%n]));
      if(area<min) { min=area; index=i; }
    }
    hull.splice(index,1);
  }
  // Choose the top edge by direction, including for narrow, angled paper.
  let first=0, score=-Infinity;
  hull.forEach((p,i) => {
    const q=hull[(i+1)%4], s=(q.x-p.x)/Math.max(.01,distance(p,q));
    if(s>score) { first=i; score=s; }
  });
  return hull.slice(first).concat(hull.slice(0,first));
}

function intersection(a,b) {
  const det=a.nx*b.ny-b.nx*a.ny;
  if(Math.abs(det)<.38) return null;
  return {x:(a.r*b.ny-b.r*a.ny)/det, y:(a.nx*b.r-b.nx*a.r)/det};
}

function quantile(histogram,n) {
  for(let i=0;i<256;i++) if((n-=histogram[i])<=0) return i;
  return 255;
}

// Fit straight lines through local contrast peaks, rather than treating the
// extremes of a curled corner or a cast shadow as the entire edge.
function fitEdge(a,b,field,w,h,reach) {
  const length=distance(a,b);
  const ux=(b.x-a.x)/length, uy=(b.y-a.y)/length;
  const count=clamp(Math.round(length/4),16,64), points=[];
  const sample=(x,y)=>field[clamp(y|0,1,h-2)*w+clamp(x|0,1,w-2)];
  for(let j=0;j<count;j++) {
    const t=((j+.5)/count*.92+.04)*length;
    const x=a.x+ux*t, y=a.y+uy*t;
    let best=0, offset=0, delta=0;
    for(let k=-reach;k<=reach;k++) {
      const ix=x-k*uy, iy=y+k*ux;
      const contrast=sample(ix-uy*2,iy+ux*2)-sample(ix+uy*2,iy-ux*2);
      const value=Math.abs(contrast)/(1+.12*Math.abs(k));
      if(value>best) { best=value; offset=k; delta=contrast; }
    }
    if(best>=3.8) points.push({t,offset,delta});
  }
  if(points.length<count*.36) return null;
  // Robust regression. Reject text, grain and other peaks off the main line.
  let slope=0, intercept=0, support=0, contrast=0;
  for(const radius of [reach+1,Math.max(2,reach*.45),Math.max(1.6,reach*.23)]) {
    let x=0,y=0,xx=0,xy=0,n=0,pos=0,neg=0;
    for(const p of points) {
      if(Math.abs(p.offset-slope*p.t-intercept)>radius) continue;
      x+=p.t; y+=p.offset; xx+=p.t*p.t; xy+=p.t*p.offset; n++;
      if(p.delta>0) pos+=Math.min(80,p.delta);
      else neg-=Math.max(-80,p.delta);
    }
    if(n<count*.32) return null;
    slope=(n*xy-x*y)/(n*xx-x*x);
    intercept=(y-slope*x)/n;
    support=n/count;
    contrast=Math.max(pos,neg)/count;
  }
  const norm=Math.hypot(1,slope);
  const nx=(-uy-slope*ux)/norm, ny=(ux-slope*uy)/norm;
  return {nx,ny,r:nx*a.x+ny*a.y+intercept/norm,support,contrast};
}

// A printed frame can have four very strong straight edges. Sample a strip
// beyond the ink on either side. Paper continuing around the entire outline
// is a poor crop, even when a rule or a grid makes a perfect rectangle.
function separatesPaper(points,field,w,h) {
  const width=Math.min(w,h);
  const changes=[];
  let inside=0,outside=0;
  const sample=(x,y)=>field[clamp(y|0,1,h-2)*w+clamp(x|0,1,w-2)];
  for(let i=0;i<4;i++) {
    const a=points[i], b=points[(i+1)%4], len=distance(a,b);
    const dx=(b.x-a.x)/len, dy=(b.y-a.y)/len;
    const deltas=[];
    for(let j=0;j<25;j++) {
      const t=(.1+.8*j/24)*len;
      const x=a.x+t*dx, y=a.y+t*dy;
      const d=width*(.037+.008*(j%3));
      const inner=sample(x-dy*d,y+dx*d), outer=sample(x+dy*d,y-dx*d);
      deltas.push(inner-outer);
      inside+=inner;
      outside+=outer;
    }
    changes.push(deltas.sort((a,b)=>a-b)[12]);
  }
  return changes.filter(n=>Math.abs(n)>=5).length>=2 &&
    !(inside/100<65 && outside/100>160);
}

function refine(quad,field,w,h) {
  const span=Math.min(w,h);
  const reach=clamp(Math.round(span*.035),4,15);
  const edges=[];
  for(let i=0;i<4;i++) {
    const edge=fitEdge(quad[i],quad[(i+1)%4],field,w,h,reach);
    if(!edge || edge.contrast<3) return null;
    edges.push(edge);
  }
  const points=edges.map((e,i)=>intersection(edges[(i+3)%4],e));
  if(points.some((p,i)=>!p || distance(p,quad[i])>reach*2.5 ||
    p.x<1 || p.y<1 || p.x>w-1 || p.y>h-1)) return null;
  const total=edges.reduce((n,e)=>n+e.support,0)/4;
  const contrast=edges.reduce((n,e)=>n+Math.min(1,e.contrast/32),0)/4;
  if(total<.57 || contrast<.17 || !separatesPaper(points,field,w,h)) return null;
  // A slight outward margin prevents clipping at a crease or torn end.
  const pad=Math.max(1.5,span*.009);
  for(const edge of edges) edge.r-=pad;
  const expanded=edges.map((e,i)=>intersection(edges[(i+3)%4],e));
  const padded=expanded.map(p=>({x:clamp(p.x,0,w),y:clamp(p.y,0,h)}));
  if(!validCrop(scalePoints(padded,1/w,1/h))) return null;
  return {points:padded,quality:total*.65+contrast*.35};
}

function shapeScore(quad, w, h, count, isEdge) {
  const sides=quad.map((p,i)=>distance(p,quad[(i+1)%4]));
  const area=(cross(quad[0],quad[1],quad[2])+cross(quad[0],quad[2],quad[3]))*.5;
  if(area<w*h*.055 || Math.min(...sides)<Math.min(w,h)*.09 ||
    Math.max(...sides)<Math.min(w,h)*.41 || (!isEdge && count/area<.44)) return 0;
  let worst=1;
  for(let i=0;i<4;i++) {
    const a=quad[i], b=quad[(i+1)%4], c=quad[(i+2)%4];
    worst=Math.min(worst,cross(a,b,c)/(sides[i]*sides[(i+1)%4]));
    if(sides[i]>sides[(i+2)%4]*1.95) return 0;
  }
  if(worst<.65) return 0;
  const x=quad.reduce((sum,p)=>sum+p.x,0)/(4*w);
  const y=quad.reduce((sum,p)=>sum+p.y,0)/(4*h);
  return Math.sqrt(area/(w*h))*(.55+.45*worst)*(1-.7*Math.hypot(x-.5,y-.5));
}

function components(mask,w,h,queue,left,right,visit) {
  // The one-pixel guard border is always zero. Mark on enqueue, so the
  // queue never needs more than one entry per pixel.
  for(let i=0;i<mask.length;i++) {
    if(!mask[i]) continue;
    let head=0,tail=1,top=h,bottom=0,min=w,max=0;
    mask[i]=0;
    queue[0]=i;
    while(head<tail) {
      const p=queue[head++], y=(p/w)|0, x=p-y*w;
      if(y<top) top=y;
      if(y>bottom) bottom=y;
      if(x<min) min=x;
      if(x>max) max=x;
      if(x<left[y]) left[y]=x;
      if(x>right[y]) right[y]=x;
      if(mask[p-1]) { mask[p-1]=0; queue[tail++]=p-1; }
      if(mask[p+1]) { mask[p+1]=0; queue[tail++]=p+1; }
      if(mask[p-w]) { mask[p-w]=0; queue[tail++]=p-w; }
      if(mask[p+w]) { mask[p+w]=0; queue[tail++]=p+w; }
    }
    if(min>1 && max<w-2 && top>1 && bottom<h-2 && (max-min)*(bottom-top)>w*h*.05) {
      visit(tail,top,bottom);
    }
    left.fill(w,top,bottom+1);
    right.fill(-1,top,bottom+1);
  }
}

// Detection runs only on downsampled, upright frames. Keep colour information
// by penalising saturation, so a pale sheet can stand out on coloured wood.
export function detectReceipt(data,w,h) {
  if(w<24 || h<24 || data.length!==w*h*4) return null;
  const size=w*h, raw=new Uint8Array(size), field=new Uint8Array(size);
  const hist=new Uint32Array(256), rim=new Uint32Array(256);
  let borderSize=0;
  for(let i=0;i<size;i++) {
    const r=data[4*i],g=data[4*i+1],b=data[4*i+2];
    raw[i]=(.25*r+.6*g+.15*b+Math.min(r,g,b))*.5;
  }
  for(let y=1;y<h-1;y++) for(let x=1;x<w-1;x++) {
    const i=y*w+x;
    const v=field[i]=(4*raw[i]+2*(raw[i-1]+raw[i+1]+raw[i-w]+raw[i+w])+
      raw[i-w-1]+raw[i-w+1]+raw[i+w+1]+raw[i+w-1])>>4;
    hist[v]++;
    if(x<w*.05 || x>w*.95 || y<h*.05 || y>h*.95) {
      rim[v]++;
      borderSize++;
    }
  }
  const background=quantile(rim,borderSize*.5);
  const light=quantile(hist,(w-2)*(h-2)*.96);
  const dark=quantile(hist,(w-2)*(h-2)*.12);
  const thresholds=[];
  for(const value of [(background+light)/2, background+7, light-8,
    dark+(light-dark)*.32, dark+(light-dark)*.72, background-8]) {
    const t=Math.round(value);
    if(t>8 && t<255 && !thresholds.some(n=>Math.abs(t-n)<4)) thresholds.push(t);
  }
  const mask=new Uint8Array(size), queue=new Int32Array(size);
  const left=new Int32Array(h).fill(w), right=new Int32Array(h).fill(-1);
  let best=null;
  function consider(count,top,bottom,isEdge=false,channel=field) {
    if(count<(isEdge?Math.min(w,h)*.65:size*.023)) return;
    const quad=outline(left,right,top,bottom);
    if(!quad) return;
    const score=shapeScore(quad,w,h,count,isEdge);
    if(score<=(best?.score ?? 0)) return;
    const refined=refine(quad,channel,w,h);
    if(!refined) return;
    const weighted=score*(.45+.55*refined.quality);
    if(weighted>(best?.score||0)) best={points:refined.points,score:weighted};
  }
  for(const t of thresholds) {
    const inverse=t<background && t===background-8;
    for(let i=0;i<size;i++) mask[i]=inverse ? field[i]<=t : field[i]>=t;
    if(inverse) {
      mask.fill(0,0,w); mask.fill(0,size-w);
      for(let y=0;y<h;y++) mask[y*w]=mask[y*w+w-1]=0;
    }
    components(mask,w,h,queue,left,right,consider);
  }
  // Local contrast survives illumination changes which split the paper
  // across multiple intensity bands. Join small breaks in the perimeter.
  const edges=new Uint8Array(size);
  for(let y=2;y<h-2;y++) for(let x=2;x<w-2;x++) {
    const i=y*w+x;
    edges[i]=Math.max(Math.abs(field[i+1]-field[i-1]),Math.abs(field[i+w]-field[i-w]));
  }
  for(const threshold of [18,6,3]) {
    for(let y=2;y<h-2;y++) for(let x=2;x<w-2;x++) {
      const i=y*w+x;
      mask[i]=Math.max(edges[i],edges[i-1],edges[i+1],edges[i-w],edges[i+w])>=threshold;
    }
    components(mask,w,h,queue,left,right,(count,top,bottom)=>consider(count,top,bottom,true));
  }
  // A shadow can split a sheet into two brightness regions. On a coloured
  // surface a change of hue often isolates the whole sheet, even in shade.
  const colour=raw;
  for(const green of [false,true]) {
    rim.fill(0);
    hist.fill(0);
    for(let y=1;y<h-1;y++) for(let x=1;x<w-1;x++) {
      const i=y*w+x, r=data[4*i],g=data[4*i+1],b=data[4*i+2];
      const v=colour[i]=clamp(128+(green ? 2*g-r-b : b-r),0,255);
      hist[v]++;
      if(x<w*.05 || x>w*.95 || y<h*.05 || y>h*.95) rim[v]++;
    }
    const base=quantile(rim,borderSize*.5);
    const low=quantile(hist,(w-2)*(h-2)*.12);
    const high=quantile(hist,(w-2)*(h-2)*.88);
    if(high-low<14) continue;
    const threshold=(high+low)*.5;
    for(let y=1;y<h-1;y++) for(let x=1;x<w-1;x++) {
      const i=y*w+x;
      mask[i]=base<threshold ? colour[i]>threshold : colour[i]<threshold;
    }
    components(mask,w,h,queue,left,right,(n,t,b)=>consider(n,t,b,false,colour));
  }
  return best?.points || null;
}

// Keep the original bounding-box interface for consumers of this module.
export function findReceipt(data,w,h) {
  const points=detectReceipt(data,w,h);
  if(!points) return null;
  const xs=points.map(p=>p.x), ys=points.map(p=>p.y);
  const x=Math.floor(Math.min(...xs)), y=Math.floor(Math.min(...ys));
  return {x,y,width:Math.ceil(Math.max(...xs))-x,height:Math.ceil(Math.max(...ys))-y};
}

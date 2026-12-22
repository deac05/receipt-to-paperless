import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cross, distance } from '../public/geometry.js';
import { detectReceipt, findReceipt } from '../public/crop.js';
function photo(width,height,rect) {
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const p=(y*width+x)*4, inside=rect && x>=rect.x && x<rect.x+rect.width && y>=rect.y && y<rect.y+rect.height;
    data[p]=data[p+1]=data[p+2]=inside?240:40; data[p+3]=255;
  }
  return data;
}
test('finds a contrasting receipt and preserves a margin',()=>{
  const box=findReceipt(photo(200,300,{x:55,y:30,width:90,height:235}),200,300);
  assert.ok(box); assert.ok(box.x < 55 && box.y < 30); assert.ok(box.x+box.width > 145 && box.y+box.height > 265);
  assert.ok(box.width < 120 && box.height < 270);
});
test('keeps the original when no reliable edges are visible',()=>{
  assert.equal(findReceipt(photo(200,300,null),200,300),null);
  assert.equal(findReceipt(photo(200,300,{x:0,y:20,width:100,height:250}),200,300),null);
});

test('detects a receipt with printing and uneven lighting on a textured surface',()=>{
  const w=240,h=320,data=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const p=(y*w+x)*4,inside=x>=57&&x<181&&y>=34&&y<288;
    let v=inside?190+Math.floor(35*x/w)+Math.floor(15*y/h):118+((x*17+y*13)%31);
    if(inside && y>68 && y<255 && y%22<3 && x>75 && x<160)v=45;
    data[p]=data[p+1]=data[p+2]=v;data[p+3]=255;
  }
  const box=findReceipt(data,w,h);assert.ok(box);assert.ok(box.x<=57 && box.y<=34);assert.ok(box.x+box.width>=181 && box.y+box.height>=288);
});
test('detects a slightly rotated receipt without clipping its corners',()=>{
  const w=240,h=320,data=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const p=(y*w+x)*4,shift=(y-160)*.08,inside=x>=58+shift&&x<180+shift&&y>=40&&y<280;
    const v=inside?225:110+((x*7+y*11)%20);data[p]=data[p+1]=data[p+2]=v;data[p+3]=255;
  }
  const box=findReceipt(data,w,h);assert.ok(box);assert.ok(box.x<=50 && box.y<=40);assert.ok(box.x+box.width>=188 && box.y+box.height>=280);
});

function scene(quad, paper, background) {
  const w=288,h=400;
  const data=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    const inside=quad.every((p,i)=>cross(p,quad[(i+1)%4],{x,y})>=0);
    const rgb=(inside?paper:background)(x,y);
    const i=(y*w+x)*4;
    data[i]=rgb[0]; data[i+1]=rgb[1]; data[i+2]=rgb[2]; data[i+3]=255;
  }
  return detectReceipt(data,w,h);
}

function covers(points,quad) {
  assert.ok(points,'Expected a receipt outline');
  for(let i=0;i<4;i++) {
    assert.ok(distance(points[i],quad[i])<9,'Expected a tight fit at corner '+i);
    for(const p of quad) assert.ok(cross(points[i],points[(i+1)%4],p)>=0,'Clipped a corner');
  }
}

const grey=v=>[v,v,v];
const tilted=[{x:98,y:22},{x:236,y:61},{x:199,y:373},{x:22,y:318}];

test('fits all four sides of a perspective-skewed, printed receipt',()=>{
  const points=scene(tilted,(x,y)=>{
    if(x>102 && x<177 && y>80 && y<310 && y%14<3) return grey(45);
    return grey(235-y/9);
  },(x,y)=>grey(105+((x*7+y*11)%24)));
  covers(points,tilted);
});

test('distinguishes paper from a pale table even with dark print',()=>{
  const points=scene(tilted,(x,y)=>grey(y%20<3 && y>80 && y<300 && x>101 && x<174?40:240),
    (x,y)=>grey(223+((x+y)%3)));
  covers(points,tilted);
});

test('does not stop at a strong shadow on a coloured background',()=>{
  const points=scene(tilted,(x,y)=>y<221?[217,223,230]:[101,107,114],()=>[124,110,90]);
  covers(points,tilted);
});

test('finds a long, narrow, off-centre till receipt',()=>{
  const strip=[{x:30,y:28},{x:75,y:24},{x:99,y:365},{x:52,y:370}];
  covers(scene(strip,()=>grey(238),()=>grey(80)),strip);
});

test('a coloured surface or scattered lines of type alone are not paper',()=>{
  const w=288,h=400, data=photo(w,h,{x:0,y:0,width:w,height:h});
  for(let y=80;y<330;y+=12) for(let x=50;x<230;x++) {
    if (x%12<4) continue;
    for(let row=0;row<4;row++) {
      const i=((y+row)*w+x)*4;
      data.fill(40,i,i+3);
    }
  }
  assert.equal(detectReceipt(data,w,h),null);
  assert.equal(scene(tilted,(x,y)=>[x/2,y/3,140],(x,y)=>[x/2,y/3,140]),null);
});

test('ignores tiny objects, partial frames and incomplete input',()=>{
  assert.equal(detectReceipt(photo(180,240,{x:62,y:40,width:33,height:43}),180,240),null);
  assert.equal(detectReceipt(photo(180,240,{x:55,y:40,width:73,height:200}),180,240),null);
  assert.equal(detectReceipt(new Uint8Array(12),200,300),null);
});

test('does not crop to a dark printed border or a solid logo on white paper',()=>{
  const w=240,h=320;
  const data=photo(w,h,{x:0,y:0,width:w,height:h});
  for(let y=60;y<245;y++) for(let x=45;x<176;x++){
    if(x>49 && x<171 && y>64 && y<240) continue;
    const i=(y*w+x)*4;
    data.fill(25,i,i+3);
  }
  assert.equal(detectReceipt(data,w,h),null);
  for(let y=60;y<245;y++) for(let x=45;x<176;x++){
    const i=(y*w+x)*4;
    data.fill(25,i,i+3);
  }
  assert.equal(detectReceipt(data,w,h),null);
});

test('keeps both sides of a deep shadow on a dark, neutral surface',()=>{
  const sheet=[{x:46,y:30},{x:253,y:30},{x:253,y:360},{x:46,y:360}];
  covers(scene(sheet,x=>grey(x<160?65:220),()=>grey(70)),sheet);
});

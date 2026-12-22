import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distance, fullFrame, moveCrop, outputSize, rectify, rotateRight, scalePoints, validCrop } from '../public/geometry.js';
import { isFull } from '../public/imaging.js';

test('manual drags cannot cross or collapse the outline',()=>{
  const frame=fullFrame();
  for(const indices of [[0],[2],[0,1],[3,2]]) {
    for (const x of [-1,.4,1]) for(const y of [-1,.7,1]) {
      assert.ok(validCrop(moveCrop(frame,indices,x,y)));
    }
  }
  const next=moveCrop(frame,[0,1],.2,.15);
  assert.deepEqual(next.slice(0,2),[{x:0,y:.15},{x:1,y:.15}]);
  assert.equal(isFull(frame),true);
  assert.equal(isFull(next),false);
});

test('dragging the whole outline stops at the frame without distortion',()=>{
  const a=[{x:.2,y:.1},{x:.8,y:.2},{x:.7,y:.8},{x:.2,y:.9}];
  const b=moveCrop(a,[0,1,2,3],-.5,1);
  assert.equal(b[0].x,0);
  assert.equal(b[3].y,1);
  for(let i=0;i<4;i++) assert.ok(Math.abs(distance(a[i],a[0])-distance(b[i],b[0]))<1e-10);
});

test('rotation preserves a hand-edited shape and swaps its output dimensions',()=>{
  const a=moveCrop(fullFrame(),[0],.07,.15);
  let b=rotateRight(a);
  assert.equal(b[1].x,.85);
  assert.deepEqual(outputSize(scalePoints(b,1200,900)),{width:1200,height:900});
  for(let i=0;i<3;i++) b=rotateRight(b);
  assert.ok(b.every((p,i)=>distance(p,a[i])<1e-10));
});

test('keeps camera resolution and bounds memory for very large photos',()=>{
  const size=(w,h)=>outputSize(scalePoints(fullFrame(),w,h));
  assert.deepEqual(size(3024,4032),{width:3024,height:4032});
  const large=size(8000,6000);
  assert.ok(large.width*large.height<15.01e6);
  assert.equal(size(900,20000).height,8192);
});

function gradient(width,height) {
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) data.set([x,y,8,255],(y*width+x)*4);
  return data;
}
test('identity crop samples the original pixels exactly, including the last row',()=>{
  const pixels=gradient(19,25);
  const image=rectify({pixels,width:19,height:25,points:scalePoints(fullFrame(),19,25),outWidth:19,outHeight:25});
  assert.deepEqual(image,pixels);
});

test('perspective mapping sends the centre to the diagonal intersection',()=>{
  const pixels=gradient(100,100);
  const points=[{x:30,y:10},{x:70,y:10},{x:90,y:85},{x:10,y:85}];
  const image=rectify({pixels,width:100,height:100,points,outWidth:51,outHeight:75});
  const centre=(37*51+25)*4;
  assert.ok(Math.abs(image[centre]-49.5)<=1);
  assert.ok(Math.abs(image[centre+1]-34.5)<=1);
  assert.ok(Math.abs(image[0]-30)<=1);
  assert.ok(Math.abs(image.at(-4)-89)<=2);
  assert.throws(()=>rectify({pixels,width:100,height:100,points:points.map(()=>points[0]),outWidth:1,outHeight:1}));
});

import { clamp, cross, distance, fullFrame, moveCrop, rotateRight, scalePoints } from './geometry.js';
import { capture, detect, dimensions, drawPhoto, exportPhoto, isFull, openPhoto } from './imaging.js';

const $=id=>document.getElementById(id);
const editor=$('editor'), viewport=$('viewport'), frame=$('scan-frame');
const video=$('video'), still=$('still'), loupe=$('loupe');
const status=$('crop-status'), done=$('editor-done'), shutter=$('shutter');
const corners=['Top left','Top right','Bottom right','Bottom left'];
const edges=['Top','Right','Bottom','Left'];
const all=[0,1,2,3];
const grips=[...corners,...edges].map((label,i)=>{
  const grip=document.createElement('button');
  grip.className=i<4?'grip':'grip edge';
  grip.setAttribute('aria-label',label+(i<4?' corner':' edge')+'. Use arrow keys to adjust.');
  grip.addEventListener('keydown',event=>adjust(event,indices(i)));
  frame.append(grip);
  return grip;
});
const indices=i=>i<4?[i]:[i-4,(i-3)%4];

let photo, stream, live, ready, busy, timer, drag;
let session=0, detection=0, history=[], state;
let accept, zoom;

function say(message) {
  if (status.textContent!==message) status.textContent=message;
}

function describe() {
  const messages={
    searching:'Keep all four corners in view',
    automatic:live?'Receipt found · Hold steady':'Edges found · Drag to fine-tune',
    manual:'Drag a corner, side or the whole outline',
    full:'Full photo · Drag the handles to crop',
    missed:'Full photo kept · Drag the handles to crop'
  };
  say(messages[state.mode]);
}

function controls() {
  $('editor-title').textContent=live?'Scan receipt':'Adjust crop';
  $('undo').disabled=busy || !history.length;
  $('rotate').hidden=live;
  $('fit').hidden=live;
  $('torch').hidden=!live || !stream?.getVideoTracks()[0]?.getCapabilities?.().torch;
  $('live-actions').hidden=!live;
  done.hidden=live;
  shutter.disabled=done.disabled=busy || !ready;
  for (const button of editor.querySelectorAll('.tools button, .grip, #camera-file')) {
    button.disabled=busy || !ready;
  }
  frame.hidden=!ready;
  if (!live && ready && isFull(state.points)) $('fit').disabled=true;
}

function paint() {
  if (!live && ready && !busy) done.disabled=state.mode==='searching';
  const {points}=state;
  const coords=points.map(p=>p.x*1000+','+p.y*1000).join(' ');
  $('shade').setAttribute('d','M0 0H1000V1000H0Z M'+coords+'Z');
  $('outline').setAttribute('points',coords);
  const w=frame.clientWidth, h=frame.clientHeight;
  for (let i=0;i<8;i++) {
    const a=points[i%4], b=i<4?a:points[(i+1)%4];
    const grip=grips[i];
    grip.style.left=50*(a.x+b.x)+'%';
    grip.style.top=50*(a.y+b.y)+'%';
    if (i>=4) {
      const dx=(b.x-a.x)*w, dy=(b.y-a.y)*h;
      grip.style.setProperty('--angle',Math.atan2(dy,dx)+'rad');
      grip.hidden=Math.hypot(dx,dy)<70;
    }
  }
  done.querySelector('span').textContent=isFull(points)?'Use full photo':'Apply crop';
  $('detect').setAttribute('aria-pressed',String(state.mode==='automatic' || state.mode==='searching'));
}

// Size the image and its overlay together. Keep every point in photo space
// so moving the toolbar, hiding browser chrome or rotating cannot shift it.
function layout() {
  if (!editor.open || !ready) return;
  const source=live?video:photo.source;
  const {width,height}=dimensions(source,state.turns);
  if (!width || !height) return;
  const vw=viewport.clientWidth,vh=viewport.clientHeight;
  const fit=Math.min((vw-28)/width,(vh-28)/height);
  let scale=fit, cx=.5, cy=.5, canZoom=false;
  if (!live && !isFull(state.points)) {
    const xs=state.points.map(p=>p.x),ys=state.points.map(p=>p.y);
    const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys);
    // Leave space outside the handles for outward adjustments. Keep the
    // framing fixed until the finger lifts, even when the shape changes.
    const closer=Math.min(fit*3,(vw-68)/((r-l)*width),(vh-68)/((b-t)*height));
    canZoom=closer>fit*1.03;
    if (canZoom && zoom) {
      scale=closer;
      cx=(l+r)/2;
      cy=(t+b)/2;
    }
  }
  $('fit').setAttribute('aria-pressed',String(zoom && scale>fit));
  $('fit').querySelector('span').textContent=zoom && scale>fit?'Zoom out':'Zoom in';
  $('fit').querySelector('path').setAttribute('d','M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6M7 10h6'+
    (zoom && scale>fit?'':'m-3-3v6'));
  $('fit').disabled=!canZoom || busy;
  if (scale<=0) return;
  frame.style.left=Math.round(vw/2-width*scale*cx)+'px';
  frame.style.top=Math.round(vh/2-height*scale*cy)+'px';
  frame.style.width=Math.round(width*scale)+'px';
  frame.style.height=Math.round(height*scale)+'px';
  if (!live) {
    const ratio=Math.min(scale*(window.devicePixelRatio||1),1,2048/Math.max(width,height));
    drawPhoto(still,source,state.turns,Math.max(1,Math.round(width*ratio)),Math.max(1,Math.round(height*ratio)));
  }
  paint();
}
new ResizeObserver(layout).observe(viewport);
video.addEventListener('resize',layout);

function stopDetection() {
  detection++;
  clearTimeout(timer);
}

function stopCamera() {
  stopDetection();
  stream?.getTracks().forEach(track=>track.stop());
  stream=null;
  video.srcObject=null;
  video.hidden=true;
  live=false;
}

function finish() {
  session++;
  stopCamera();
  ready=false;
  endDrag();
  photo=null;
  history=[];
  still.width=still.height=0;
  editor.close();
}

function remember() {
  history.push(state);
  if (history.length>30) history.shift();
  $('undo').disabled=false;
}

async function findEdges() {
  stopDetection();
  const current=detection;
  let misses=0;
  async function check() {
    if (current!==detection || !ready || busy) return;
    let points=null;
    try {
      points=await detect(live?video:photo.source,state.turns,live?320:640);
    } catch { /* Manual cropping is still available. */ }
    if (current!==detection) return;
    if (points) {
      // Dampen small movements, but follow a deliberate reframe immediately.
      if (live && state.mode==='automatic' && points.every((p,i)=>distance(p,state.points[i])<.05)) {
        points=points.map((p,i)=>({x:p.x*.48+state.points[i].x*.52,y:p.y*.48+state.points[i].y*.52}));
      }
      state={...state,points,mode:'automatic'};
      misses=0;
    } else if (!live || ++misses>=2) {
      state={...state,points:fullFrame(),mode:live?'searching':'missed'};
    }
    describe();
    if (live) {
      paint();
      timer=setTimeout(check,235);
    } else {
      zoom=!!points;
      layout();
    }
  }
  if (!live) {
    done.disabled=true;
    say('Looking for edges…');
  }
  await check();
}

function begin(camera, onAccept) {
  session++;
  accept=onAccept;
  zoom=false;
  ready=busy=false;
  history=[];
  live=camera;
  state={points:fullFrame(),turns:0,mode:'searching'};
  video.hidden=!camera;
  still.hidden=camera;
  $('torch').setAttribute('aria-pressed','false');
  controls();
  say(camera?'Starting camera…':'Opening photo…');
  editor.showModal();
  return session;
}

function showStill(original, saved) {
  stopCamera();
  photo=original;
  history=[];
  zoom=!!saved && !isFull(saved.points);
  state=saved || {points:fullFrame(),turns:0,mode:'searching'};
  still.hidden=false;
  ready=true;
  busy=false;
  controls();
  layout();
  if (saved) describe();
  else findEdges();
}

export async function editFile(file, onAccept, onError) {
  const current=begin(false,onAccept);
  try {
    const original=await openPhoto(file);
    if (current===session) showStill(original);
  } catch {
    if (current!==session) return;
    finish();
    onError('This browser cannot open the photo. Try a JPEG or PNG instead.');
  }
}

export function adjustPhoto(receipt, onAccept) {
  begin(false,onAccept);
  showStill(receipt.photo,receipt.state);
}

export async function openCamera(onAccept,onError) {
  if (!navigator.mediaDevices?.getUserMedia) {
    onError('Live scanning needs HTTPS and camera access. Use Take photo or Choose file instead.');
    return;
  }
  const current=begin(true,onAccept);
  try {
    const opened=await navigator.mediaDevices.getUserMedia({
      video:{facingMode:{ideal:'environment'},width:{ideal:3840},height:{ideal:2160}},audio:false
    });
    if (current!==session) {
      opened.getTracks().forEach(track=>track.stop());
      return;
    }
    stream=opened;
    video.srcObject=stream;
    await video.play();
    if (current!==session) return;
    ready=true;
    controls();
    layout();
    describe();
    findEdges();
  } catch {
    if (current!==session) return;
    finish();
    onError('Camera unavailable. Allow access or use Take photo or Choose file.');
  }
}

shutter.addEventListener('click',async()=>{
  if (!ready || !live || busy || !video.videoWidth) return;
  endDrag();
  stopDetection();
  const current=session;
  const saved=['manual','full'].includes(state.mode) ? state : null;
  busy=true;
  controls();
  say('Taking photo…');
  try {
    const original=await capture(video,saved?.mode==='manual');
    // Never transfer an automatic preview outline to a higher resolution
    // still. Its framing, lighting and orientation can all be different.
    if (current===session) showStill(original,saved);
  } catch {
    if (current!==session) return;
    busy=false;
    controls();
    say('Could not take photo. Try again.');
    if (!saved) findEdges();
  }
});

done.addEventListener('click',async()=>{
  if (!ready || live || busy) return;
  const current=session;
  endDrag();
  stopDetection();
  busy=true;
  controls();
  say('Preparing your receipt…');
  try {
    const file=await exportPhoto(photo,state);
    if (current!==session) return;
    const receipt={photo,state,file};
    finish();
    accept(receipt);
  } catch {
    if (current!==session) return;
    busy=false;
    controls();
    say('Could not crop this image. Try Full photo.');
  }
});

function handleAt(p,box) {
  const points=scalePoints(state.points,box.width,box.height);
  let best=null, nearest=28;
  for (let i=0;i<4;i++) {
    const d=distance(p,points[i]);
    if (d<nearest) { best=[i]; nearest=d; }
  }
  if (best) return best;
  nearest=23;
  for (let i=0;i<4;i++) {
    const a=points[i], b=points[(i+1)%4], dx=b.x-a.x, dy=b.y-a.y;
    const t=clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy),0,1);
    const d=distance(p,{x:a.x+t*dx,y:a.y+t*dy});
    if (d<nearest) { best=indices(i+4); nearest=d; }
  }
  return best || (points.every((a,i)=>cross(a,points[(i+1)%4],p)>=0)?all:null);
}

function magnify() {
  const {handles,box}=drag;
  if (handles.length>2) return;
  const a=state.points[handles[0]], b=state.points[handles.at(-1)];
  const x=a.x+(b.x-a.x)*drag.fraction, y=a.y+(b.y-a.y)*drag.fraction;
  loupe.hidden=false;
  const view=viewport.getBoundingClientRect();
  loupe.classList.toggle('right',box.left+x*box.width<view.left+view.width/2);
  const ctx=loupe.getContext('2d');
  const scale=3*loupe.width/loupe.clientWidth;
  const w=box.width*scale, h=box.height*scale;
  ctx.clearRect(0,0,256,256);
  ctx.save();
  ctx.translate(128+(.5-x)*w,128+(.5-y)*h);
  ctx.rotate(state.turns*Math.PI/2);
  const source=live?video:photo.source;
  if (state.turns%2) ctx.drawImage(source,-h/2,-w/2,h,w);
  else ctx.drawImage(source,-w/2,-h/2,w,h);
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(88,128); ctx.lineTo(120,128);
  ctx.moveTo(136,128); ctx.lineTo(168,128);
  ctx.moveTo(128,88); ctx.lineTo(128,120);
  ctx.moveTo(128,136); ctx.lineTo(128,168);
  ctx.lineWidth=6; ctx.strokeStyle='#083d2c'; ctx.stroke();
  ctx.lineWidth=3; ctx.strokeStyle='#75ffba'; ctx.stroke();
}

viewport.addEventListener('pointerdown',event=>{
  if (drag || !ready || busy || event.button!==0) return;
  const box=frame.getBoundingClientRect();
  const p={x:event.clientX-box.left,y:event.clientY-box.top};
  const handles=handleAt(p,box);
  if (!handles) return;
  event.preventDefault();
  viewport.setPointerCapture(event.pointerId);
  stopDetection();
  const [a,b]=scalePoints(handles.map(i=>state.points[i]),box.width,box.height);
  const fraction=b?clamp(((p.x-a.x)*(b.x-a.x)+(p.y-a.y)*(b.y-a.y))/distance(a,b)**2,0,1):0;
  drag={handles,box,fraction,x:event.clientX,y:event.clientY,id:event.pointerId,points:state.points,moved:false};
  magnify();
});

viewport.addEventListener('pointermove',event=>{
  if (drag?.id!==event.pointerId) return;
  let dx=(event.clientX-drag.x)/drag.box.width,dy=(event.clientY-drag.y)/drag.box.height;
  if (drag.handles.length===2) {
    // Move edges along their normal, ignoring a finger slipping sideways.
    const [a,b]=scalePoints(drag.handles.map(i=>drag.points[i]),drag.box.width,drag.box.height);
    const nx=(b.y-a.y)/distance(a,b), ny=(a.x-b.x)/distance(a,b);
    const amount=dx*drag.box.width*nx + dy*drag.box.height*ny;
    dx=amount*nx/drag.box.width;
    dy=amount*ny/drag.box.height;
  }
  if (!drag.moved) {
    if (Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<2) return;
    remember();
    drag.moved=true;
  }
  state={...state,points:moveCrop(drag.points,drag.handles,dx,dy),mode:'manual'};
  describe();
  paint();
  magnify();
});

function endDrag() {
  if (!drag) return;
  const {id,moved}=drag;
  drag=null;
  if (viewport.hasPointerCapture(id)) viewport.releasePointerCapture(id);
  loupe.hidden=true;
  if (!ready) return;
  if (moved && !live) layout();
  if (!moved && (state.mode==='searching' || (live && state.mode==='automatic'))) findEdges();
}
for (const name of ['pointerup','pointercancel','lostpointercapture']) {
  viewport.addEventListener(name,event=>{if (drag?.id===event.pointerId) endDrag();});
}

function adjust(event,handles) {
  const offset={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
  if (!offset || busy || !ready) return;
  event.preventDefault();
  stopDetection();
  if (!event.repeat) remember();
  const n=event.shiftKey?8:1;
  const points=moveCrop(state.points,handles,offset[0]*n/frame.clientWidth,offset[1]*n/frame.clientHeight);
  state={...state,points,mode:'manual'};
  paint();
  describe();
  if (!live) layout();
}

$('fit').addEventListener('click',()=>{
  zoom=$('fit').getAttribute('aria-pressed')!=='true';
  layout();
});

$('undo').addEventListener('click',()=>{
  if (!history.length) return;
  stopDetection();
  state=history.pop();
  controls();
  layout();
  describe();
  if (state.mode==='searching' || (live && state.mode==='automatic')) findEdges();
});
$('detect').addEventListener('click',()=>{
  remember();
  state={...state,mode:'searching'};
  findEdges();
});
$('toggle-crop').addEventListener('click',()=>{
  stopDetection();
  remember();
  state={...state,points:fullFrame(),mode:'full'};
  zoom=false;
  layout();
  describe();
});
$('rotate').addEventListener('click',()=>{
  stopDetection();
  remember();
  state={...state,points:rotateRight(state.points),turns:(state.turns+1)%4};
  layout();
  if (state.mode==='searching') findEdges();
  else describe();
});
$('torch').addEventListener('click',async()=>{
  const current=session;
  const on=$('torch').getAttribute('aria-pressed')!=='true';
  try {
    await stream.getVideoTracks()[0].applyConstraints({advanced:[{torch:on}]});
    if (session===current) $('torch').setAttribute('aria-pressed',String(on));
  } catch { say('Camera light unavailable'); }
});
$('camera-file').addEventListener('click',()=>{finish(); $('photo').click();});
$('editor-cancel').addEventListener('click',finish);
editor.addEventListener('cancel',event=>{event.preventDefault(); finish();});
window.addEventListener('pagehide',()=>{if (live) finish();});
document.addEventListener('visibilitychange',()=>{if (document.hidden && live && stream) finish();});

import { fullFrame, outputSize, rectify, scalePoints } from './geometry.js';
import { detectReceipt } from './crop.js';

// Transfer the pixel buffer instead of cloning it. If a browser cannot load
// module workers, read the pixels again and perform the same operation locally.
let worker, sequence=0;
const waiting=new Map();
function startWorker() {
  try {
    worker=new Worker(new URL('./scan-worker.js', import.meta.url), {type:'module'});
    worker.onmessage=({data}) => {
      waiting.get(data.id)?.(data);
      waiting.delete(data.id);
    };
    worker.onerror=() => {
      worker.terminate();
      worker=null;
      for (const finish of waiting.values()) finish(null);
      waiting.clear();
    };
  } catch { worker=null; }
}

async function processImage(type, read, options={}) {
  if (worker===undefined) startWorker();
  if (worker) {
    const id=++sequence;
    const result=await new Promise(resolve => {
      const data=read();
      waiting.set(id,resolve);
      try {
        worker.postMessage({type,id,...data,...options},[data.pixels.buffer]);
      } catch {
        waiting.delete(id);
        resolve(null);
      }
    });
    if (result?.error) throw new Error('Image processing failed.');
    if (result) return type==='detect' ? result.points : result.pixels;
  }
  const data=read();
  return type==='detect' ? detectReceipt(data.pixels,data.width,data.height) : rectify({...data,...options});
}

export function dimensions(source, turns=0) {
  const width=source.videoWidth || source.naturalWidth || source.width;
  const height=source.videoHeight || source.naturalHeight || source.height;
  return turns%2 ? {width:height,height:width} : {width,height};
}

export function drawPhoto(canvas, source, turns, width, height) {
  canvas.width=width;
  canvas.height=height;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#fff';
  ctx.fillRect(0,0,width,height);
  ctx.save();
  ctx.translate(width/2,height/2);
  ctx.rotate(turns*Math.PI/2);
  if (turns%2) ctx.drawImage(source,-height/2,-width/2,height,width);
  else ctx.drawImage(source,-width/2,-height/2,width,height);
  ctx.restore();
  return ctx;
}

function readPixels(source,turns,width,height) {
  const canvas=document.createElement('canvas');
  try {
    const ctx=drawPhoto(canvas,source,turns,width,height);
    return {pixels:ctx.getImageData(0,0,width,height).data,width,height};
  } finally {
    // Release the backing store before allocating the corrected image.
    canvas.width=canvas.height=0;
  }
}

export async function detect(source,turns=0,limit=640) {
  const size=dimensions(source,turns);
  const scale=Math.min(1,limit/Math.max(size.width,size.height));
  const width=Math.round(size.width*scale), height=Math.round(size.height*scale);
  if (!width || !height) return null;
  const points=await processImage('detect',()=>readPixels(source,turns,width,height));
  return points && scalePoints(points,1/width,1/height);
}

export async function openPhoto(file) {
  const image=new Image();
  image.src=URL.createObjectURL(file);
  try {
    await image.decode();
    return {source:image,file};
  } finally {
    URL.revokeObjectURL(image.src);
  }
}

export async function capture(video,manual) {
  const track=video.srcObject.getVideoTracks()[0];
  const {width,height}=dimensions(video);
  if (typeof ImageCapture!=='undefined' && track) {
    let timer;
    try {
      const camera=new ImageCapture(track);
      const blob=await Promise.race([
        camera.takePhoto(),
        new Promise((_,reject)=>{timer=setTimeout(reject,4500);})
      ]);
      const file=new File([blob],'receipt.jpg',{type:blob.type||'image/jpeg'});
      const photo=await openPhoto(file);
      const size=dimensions(photo.source);
      const aligned=Math.abs((size.width/size.height)/(width/height)-1)<.025;
      // Automatic detection runs on the still itself, so it can use more
      // sensor area. A hand-adjusted live outline needs the same framing.
      if ((!manual || aligned) && size.width*size.height>=width*height) return photo;
    } catch { /* Fall through to the full video frame. */ }
    finally { clearTimeout(timer); }
  }
  if (!video.srcObject || video.readyState<2) throw new Error('Camera stopped.');
  const source=document.createElement('canvas');
  drawPhoto(source,video,0,width,height);
  return {source};
}

export const isFull = points => fullFrame().every((p,i) => p.x===points[i].x && p.y===points[i].y);

function encode(canvas,name) {
  return new Promise((resolve,reject) => canvas.toBlob(blob => {
    if (blob) resolve(new File([blob],name,{type:blob.type}));
    else reject(new Error('Could not save the image.'));
  },'image/jpeg',.97));
}

export async function exportPhoto({source,file}, {points,turns}) {
  const full=isFull(points);
  if (full && !turns && file) return file;
  const size=dimensions(source,turns);
  const {width,height}=outputSize(scalePoints(fullFrame(),size.width,size.height));
  const canvas=document.createElement('canvas');
  try {
    if (full) {
      drawPhoto(canvas,source,turns,width,height);
    } else {
      const quad=scalePoints(points,width,height);
      const out=outputSize(quad);
      const pixels=await processImage('rectify',()=>readPixels(source,turns,width,height),{
        points:quad, outWidth:out.width, outHeight:out.height
      });
      canvas.width=out.width;
      canvas.height=out.height;
      canvas.getContext('2d').putImageData(new ImageData(pixels,out.width,out.height),0,0);
    }
    const base=file?.name.replace(/\.[^.]*$/,'') || 'receipt';
    return await encode(canvas,base+(full?'':'-cropped')+'.jpg');
  } finally {
    canvas.width=canvas.height=0;
  }
}

import { spawn } from 'node:child_process';

const maxText=1024*1024;

// Run native readers with bounded output, fixed arguments and no shell.
// Keep receipt bytes on pipes. Never pass app credentials to OCR tools.
function run(tool,args,input,signal,limit=maxText) {
  return new Promise((resolve,reject)=>{
    const child=spawn(tool,args,{
      signal:AbortSignal.any([signal,AbortSignal.timeout(25000)]),
      killSignal:'SIGKILL',stdio:['pipe','pipe','ignore'],
      env:{PATH:process.env.PATH,LANG:'C',OMP_THREAD_LIMIT:'2'}
    });
    let size=0;
    const chunks=[];
    child.on('error',reject);
    child.stdout.on('data',chunk=>{
      size+=chunk.length;
      if (size<=limit) chunks.push(chunk);
      else child.kill('SIGKILL');
    });
    child.on('close',code=>{
      if (code!==0 || size>limit) reject(new Error('Unable to read this document.'));
      else resolve(Buffer.concat(chunks));
    });
    child.stdin.on('error',()=>{}); // A rejected file can close stdin early.
    child.stdin.end(input);
  });
}

export function fileKind(bytes) {
  if (bytes.subarray(0,5).toString()==='%PDF-') return 'pdf';
  if (bytes[0]===0xff && bytes[1]===0xd8 && bytes[2]===0xff ||
      bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')) ||
      bytes.subarray(0,4).toString()==='RIFF' && bytes.subarray(8,12).toString()==='WEBP') return 'image';
  return null;
}

async function readImage(bytes,signal,mode) {
  const result=await run('tesseract',['stdin','stdout','-l','eng','--psm',mode,'tsv'],bytes,signal,4*maxText);
  const lines=[];
  let last='',score=0,length=0;
  for (const line of result.toString().split('\n')) {
    if (!line.startsWith('5\t')) continue;
    const fields=line.split('\t');
    const word=fields[11]?.trim();
    if (!word) continue;
    const key=fields.slice(1,5).join('/');
    if (last!==key) lines.push([]);
    lines.at(-1).push(word);
    last=key;
    score+=Number(fields[10])*word.length;
    length+=word.length;
  }
  return {text:lines.map(row=>row.join(' ')).join('\n'),confidence:length?score/length:0,length};
}

async function recognise(bytes,signal) {
  let best=await readImage(bytes,signal,'6');
  if (best.confidence<65 || best.length<25) {
    // Try sparse text layout if treating the receipt as a single text
    // block failed. Avoid replacing the whole page with one clear word.
    const fallback=await readImage(bytes,signal,'11');
    if (fallback.confidence>best.confidence && fallback.length>=best.length*.35) best=fallback;
  }
  if (best.confidence<55 || best.length<18) {
    const auto=await readImage(bytes,signal,'3');
    if (auto.confidence>best.confidence && auto.length>=best.length*.35) best=auto;
  }
  return {text:best.text,uncertain:best.confidence<55 || best.length<18};
}

export async function extractText(bytes,signal) {
  const kind=fileKind(bytes);
  if (kind==='image') return recognise(bytes,signal);
  if (kind!=='pdf') throw new Error('Unsupported file.');
  const info=await run('pdfinfo',['-'],bytes,signal);
  const pages=Number(/^Pages:\s+(\d+)/m.exec(info.toString())?.[1]);
  if (!pages || pages>15) throw new Error('PDF cannot be checked in full.');
  const raw=await run('pdftotext',['-layout','-enc','UTF-8','-','-'],bytes,signal);
  const parts=raw.toString().split('\f');
  let uncertain=false;
  const text=[];
  for (let page=1;page<=pages;page++) {
    const embedded=parts[page-1]?.trim()||'';
    if (embedded.replace(/\s/g,'').length>=30 && embedded.split(/\s+/).length>=5) {
      text.push(embedded);
    } else {
      // A PDF can contain both searchable and scanned pages.
      const n=String(page);
      const image=await run('pdftoppm',['-f',n,'-l',n,'-singlefile','-scale-to','2600','-png','-'],bytes,signal,24*maxText);
      const ocr=await recognise(image,signal);
      uncertain ||= ocr.uncertain;
      if (embedded && !ocr.text.includes(embedded)) text.push(embedded);
      text.push(ocr.text);
    }
  }
  return {text:text.join('\n'),uncertain};
}

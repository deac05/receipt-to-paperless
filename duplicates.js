import { describe, compare } from './match.js';
import { extractText } from './ocr.js';

async function get(target,path,signal,limit=20*1024*1024) {
  const response=await fetch(new URL(path,target.url),{
    headers:{Authorization:'Token '+target.token},redirect:'manual',
    signal:AbortSignal.any([signal,AbortSignal.timeout(15000)])
  });
  if (!response.ok || !response.body) throw new Error('Paperless request failed.');
  const chunks=[];
  let size=0;
  for await (const chunk of response.body) {
    size+=chunk.length;
    if (size>limit) throw new Error('Paperless response too large.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

// Cache only recovered OCR for an unchanged file, scoped to this exact
// connection. A fresh Paperless listing always determines visibility.
const recoveredText=new WeakMap();
async function recover(target,doc,signal,read) {
  let cache=recoveredText.get(target);
  if (!cache) {
    cache=new Map();
    recoveredText.set(target,cache);
  }
  const entry=cache.get(doc.id);
  if (entry && entry.modified===doc.modified) return entry.result;
  const file=await get(target,'api/documents/'+doc.id+'/download/',signal);
  const result=await read(file,signal);
  if (doc.modified && cache.size<6 && result.text.length<=100000) {
    const item={modified:doc.modified,result};
    cache.set(doc.id,item);
    setTimeout(()=>{
      if (cache.get(doc.id)===item) cache.delete(doc.id);
    },10*60*1000).unref();
  }
  return result;
}

// Fetch every page afresh, ordered by ID. Rebuild the URL for each request
// instead of sending the token to an arbitrary pagination link.
export async function checkArchive(target,scan,signal,read=extractText) {
  const seen=new Set(), matches=[];
  let checked=0,uncertain=0,fallbacks=0,expected=null;
  for (let page=1;;page++) {
    const path='api/documents/?ordering=id&fields=id,title,content,created,modified&page_size=100&page='+page;
    const {results,count,next}=JSON.parse((await get(target,path,signal)).toString());
    if (!Array.isArray(results) || !Number.isSafeInteger(count) || count<0 ||
        (expected!==null && expected!==count) || (!results.length && next)) {
      throw new Error('Incomplete archive.');
    }
    expected=count;
    for (const doc of results) {
      signal.throwIfAborted();
      if (!Number.isSafeInteger(doc.id) || seen.has(doc.id) || seen.size>=count) throw new Error('Archive changed.');
      seen.add(doc.id);
      const created=String(doc.created||'').slice(0,10);
      let other=describe(String(doc.content||''));
      let weak=false;
      if (!other.readable && fallbacks<6) {
        fallbacks++;
        try {
          // Recover missing OCR locally without modifying the archived file.
          const result=await recover(target,doc,signal,read);
          const recovered=describe(result.text);
          if (recovered.readable) {
            other=recovered;
            weak=result.uncertain;
          }
        } catch { signal.throwIfAborted(); }
      }
      if (!other.readable) continue;
      checked++;
      if (weak) uncertain++;
      const match=compare(scan,other,created);
      if (match) {
        if (weak) match.likely=false;
        matches.push({...match,id:doc.id,title:String(doc.title||'Document '+doc.id).slice(0,150)});
      }
    }
    if (!next) break;
  }
  if (expected!==seen.size) throw new Error('Incomplete archive.');
  matches.sort((a,b)=>Number(b.likely)-Number(a.likely)||b.rank-a.rank);
  // Only return a short summary of plausible matches, never archive text.
  return {total:expected,checked,uncertain,count:matches.length,
    matches:matches.slice(0,5).map(({rank,...match})=>match)};
}

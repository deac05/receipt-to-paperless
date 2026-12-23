import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import http from 'node:http';
import {compare,dates,describe} from '../match.js';
import {checkArchive} from '../duplicates.js';
import {fileKind} from '../ocr.js';

const text='Eastfield Market\n123 Example Street\nReceipt No. 570091\n11/12/2025 18:06\nCarrots 12.30\nRice 2.80\nTotal £15.10\nThank you for visiting';
const scan=describe(text);

test('normalises printed dates, including leap days, and keeps all distinct dates',()=>{
  assert.deepEqual(new Set(dates('11 / 12 / 25, 2025-12-11, 11 Dec 2025, 29.02.2024, 29/02/2025, Dec 20, 2025')),
    new Set(['2025-12-11','2024-02-29','2025-12-20']));
  assert.deepEqual(dates('Sale 04/05/2025 14:15:13'),['2025-05-04']);
  assert.deepEqual(dates('Total 5.76   2025-02-30 0000-25-31'),[]);
});

test('whole OCR text matches across line wraps, spacing, date formats and OCR errors',()=>{
  const variant=text.replace('11/12/2025','11 Dec 2025').replace('Market','Mar ket').replace('Rice','R1ce').replace('Street','Streel').replace('12.30','12,30');
  const match=compare(scan,describe(variant),'2026-01-01');
  assert.ok(match.likely);
  assert.equal(match.date,'2025-12-11');
  assert.ok(match.reasons.includes('Total matches'));
  assert.ok(match.reasons.includes('Reference matches'));
  assert.ok(compare(scan,scan).reasons.includes('100% text similarity'));
  assert.ok(compare(scan,describe(text.replace('11/12/2025','')),'2025-12-11').reasons.includes('Paperless date matches'));
});

test('conflicting references, totals or dates prevent a confident match',()=>{
  for (const other of [text.replace('570091','570092'),text.replace('11/12','10/12'),text.replace('15.10','65.10')]) {
    assert.ok(!compare(scan,describe(other),'2025-12-11')?.likely);
  }
  const after=describe(text+'\nExchange by 15 Dec 2025');
  const before=describe(text.replace('11/12','10/12')+'\nExchange by 15 Dec 2025');
  assert.equal(compare(after,before).likely,false);
});

test('date, merchant or total alone cannot identify a receipt',()=>{
  const different=describe('Eastfield Market\n11/12/2025\nTinned tomatoes 6.00\nOlive Oil 4.00\nBagels 5.10\nTotal £15.10');
  assert.ok(!compare(scan,different)?.likely);
  assert.equal(compare(scan,describe('High Road Petrol 11/12/2025 fuel diesel unleaded pump 5 London')) ,null);
  assert.equal(describe('*** 1.30').readable,false);
  assert.equal(compare(scan,describe('Carrots')),null);
});

test('rejects unsupported input before starting the OCR tools',()=>{
  assert.equal(fileKind(Buffer.from('receipt.txt')),null);
  assert.equal(fileKind(Buffer.from('%PDF-1.5')),'pdf');
  assert.equal(fileKind(Buffer.from([255,216,255,224])),'image');
});

async function archive(t,handle) {
  const mock=http.createServer((req,res)=>{
    const url=new URL(req.url,'http://localhost');
    assert.equal(req.method,'GET');
    assert.equal(req.headers.authorization,'Token local-test');
    assert.ok(url.pathname.startsWith('/inbox/api/documents/'));
    handle(url,res);
  });
  mock.listen(0,'127.0.0.1');
  await once(mock,'listening');
  t.after(()=>mock.close());
  return {url:'http://127.0.0.1:'+mock.address().port+'/inbox/',token:'local-test'};
}

test('examines every page, preserves the URL prefix, and returns only match summaries',async t=>{
  const pages=[];
  const target=await archive(t,(url,res)=>{
    const p=Number(url.searchParams.get('page'));
    pages.push(p);
    const doc=p===1?{id:3,content:'An unrelated document from a private archive',title:'Private title'}:
      {id:14,title:'Grocery shopping',content:text,created:'2025-12-11'};
    res.end(JSON.stringify({count:2,results:[doc],next:p===1?'https://untrusted.invalid/':null}));
  });
  const result=await checkArchive(target,scan,AbortSignal.timeout(3000));
  assert.deepEqual(pages,[1,2]);
  assert.equal(result.checked,2);
  assert.equal(result.count,1);
  assert.equal(result.matches[0].id,14);
  assert.doesNotMatch(JSON.stringify(result),/Private title|Carrots|570091|local-test/);
});

test('recovers sparse text, invalidates it on changes, and reports unreadable files',async t=>{
  let downloads=0,modified='first';
  const target=await archive(t,(url,res)=>{
    if (url.pathname.endsWith('/download/')) {
      downloads++;
      if (url.pathname.includes('/2/')) { res.writeHead(404);res.end();return; }
      res.end('scanned document');
    } else {
      res.end(JSON.stringify({count:2,results:[{id:1,content:'',modified},{id:2,content:''}]}));
    }
  });
  const read=async()=>({text,uncertain:true});
  const check=()=>checkArchive(target,scan,AbortSignal.timeout(3000),read);
  const result=await check();
  assert.equal(result.total,2);
  assert.equal(result.checked,1);
  assert.equal(result.uncertain,1);
  assert.equal(result.matches[0].likely,false);
  await check();
  assert.equal(downloads,3);
  modified='changed';
  await check();
  assert.equal(downloads,5);
});

test('missing pages or a repeated document cannot produce a clean result',async t=>{
  const target=await archive(t,(url,res)=>res.end(JSON.stringify({count:2,results:[{id:4,content:text}]})));
  await assert.rejects(checkArchive(target,scan,AbortSignal.timeout(3000)),/Incomplete archive/);
  const second=await archive(t,(url,res)=>res.end(JSON.stringify({count:2,results:[{id:5,content:text}],next:'more'})));
  await assert.rejects(checkArchive(second,scan,AbortSignal.timeout(3000)),/Archive changed/);
});

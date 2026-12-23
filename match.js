// Compare the entire OCR text, independent of line breaks and file names.
// Numeric dates use day-first order unless a leading year or a day > 12
// unambiguously identifies ISO or US order.
const months='jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const pad=n=>String(n).padStart(2,'0');

export function dates(text) {
  const found=new Set();
  function add(y,m,d) {
    const year=+y+(y.length===2?2000:0);
    const date=new Date(Date.UTC(year,+m-1,+d));
    if (year>=1900 && year<=2100 && date.getUTCFullYear()===year &&
        date.getUTCMonth()===+m-1 && date.getUTCDate()===+d) {
      found.add(year+'-'+pad(+m)+'-'+pad(+d));
    }
  }
  const clean=text.toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g,'$1')
    .replace(/(\d)[ \t]*([./-])[ \t]*(?=\d)/g,'$1$2');
  for (const [,y,m,d] of clean.matchAll(/\b((?:19|20)\d{2})[./-](\d{1,2})[./-](\d{1,2})(?!\d)/g)) add(y,m,d);
  for (const [,a,b,y] of clean.matchAll(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})\b/g)) {
    if (+b>12 && +a<=12) add(y,a,b);
    else add(y,b,a);
  }
  for (const [,d,m,y] of clean.matchAll(/\b(\d{1,2})[ ./-]*([a-z]{3,9})[ ,./-]*(\d{4}|\d{2})\b/g)) {
    add(y,months.indexOf(m.slice(0,3))+1,d);
  }
  for (const [,m,d,y] of clean.matchAll(/\b([a-z]{3,9})[ ./-]+(\d{1,2})[ ,./-]+(\d{4}|\d{2})\b/g)) {
    add(y,months.indexOf(m.slice(0,3))+1,d);
  }
  return [...found];
}

function bag(values) {
  const counts=new Map();
  for (const v of values) counts.set(v,(counts.get(v)||0)+1);
  return {counts,size:values.length};
}

// Multiset Dice coefficient. Repeated products and amounts count each time.
function overlap(a,b) {
  if (!a.size || !b.size) return 0;
  if (a.counts.size>b.counts.size) return overlap(b,a);
  let common=0;
  for (const [word,n] of a.counts) common+=Math.min(n,b.counts.get(word)||0);
  return 2*common/(a.size+b.size);
}
function shares(a,b) {
  return a.some(val=>b.includes(val));
}

export function describe(text) {
  const normal=text.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
    .replace(/\b(\d{1,3}(?:,\d{3})+)\.(\d{2})\b/g,(_,n,d)=>n.replaceAll(',','')+'.'+d);
  const words=normal.match(/[\p{L}\p{N}]+/gu)||[];
  const compact=words.join('');
  // Overlapping trigrams preserve local word order and tolerate isolated
  // recognition errors, spaces within a word and broken receipt lines.
  const grams=[];
  for (let i=0;i+2<compact.length;i++) grams.push(compact.slice(i,i+3));
  const amounts=[...normal.matchAll(/\b(\d{1,8})[.,](\d{2})(?![./\d])/g)].map(m=>m[1]+'.'+m[2]);
  const totals=[];
  for (const line of normal.split(/\r?\n/)) {
    if (!/\b(?:total|amount due|balance due|to pay|paid)\b/.test(line) || /\b(?:sub|vat|tax|saving|discount)\b/.test(line)) continue;
    const value=[...line.matchAll(/\b(\d{1,8})[.,](\d{2})\b/g)].at(-1);
    if (value) totals.push(value[1]+'.'+value[2]);
  }
  const references=[];
  for (const [,id] of normal.matchAll(/\b(?:receipt|transaction|txn|trans|invoice|order|reference|ref|ticket)\b[ \t]*(?:(?:no|id|number|num)\.?)?[ \t:#-]*([a-z0-9-]{4,40})\b/g)) {
    if (/\d{3}/.test(id)) references.push(id.replace(/-/g,''));
  }
  return {words:bag(words),grams:bag(grams),dates:dates(normal),amounts:bag(amounts),
    references,totals,readable:compact.length>=18 && words.length>=4 && /\p{L}{2}/u.test(normal)};
}

export function compare(scan,other,created='') {
  const text=overlap(scan.grams,other.grams)*.62+overlap(scan.words,other.words)*.38;
  const amounts=overlap(scan.amounts,other.amounts);
  const sharedDates=scan.dates.filter(date=>other.dates.includes(date));
  const printed=sharedDates.length>0;
  const dateConflict=scan.dates.length>0 && other.dates.length>0 &&
    (sharedDates.length!==scan.dates.length || sharedDates.length!==other.dates.length);
  const metadata=!printed && !dateConflict && scan.dates.includes(created);
  const reference=shares(scan.references,other.references);
  const total=shares(scan.totals,other.totals);
  const refConflict=scan.references.length>0 && other.references.length>0 && !reference;
  const totalConflict=scan.totals.length>0 && other.totals.length>0 && !total;
  const conflict=refConflict || totalConflict || dateConflict;

  // A chain's header/footer, a date or a price alone is weak evidence.
  // Conflicting printed details never become a high-confidence match.
  const corroborated=reference || (printed && (total || amounts>=.5));
  const candidate=text>=.75 || (text>=.51 && (printed || metadata)) ||
    (text>=.37 && corroborated) || (text>=.25 && reference && (printed || total));
  if (!candidate) return null;
  const reasons=[Math.round(text*100)+'% text similarity'];
  if (printed && dateConflict) reasons.push('Some printed dates differ');
  else if (printed) reasons.push('Printed date matches');
  else if (metadata) reasons.push('Paperless date matches');
  else if (dateConflict) reasons.push('Printed dates differ');
  if (reference) reasons.push('Reference matches');
  else if (refConflict) reasons.push('References differ');
  if (total) reasons.push('Total matches');
  else if (totalConflict) reasons.push('Totals differ');
  const likely=!conflict && (text>=.93 || (text>=.68 && corroborated) ||
    (text>=.78 && printed) || (text>=.53 && reference && printed));
  const rank=text+(printed ? .15 : metadata ? .06 : 0)+(reference ? .2 : 0)+
    (total ? .1 : 0)+amounts*.06-(conflict ? .22 : 0);
  return {likely,rank,reasons,date:sharedDates[0]||other.dates[0]||created};
}

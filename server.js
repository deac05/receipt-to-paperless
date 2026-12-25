import http from 'node:http';
import { extractText, fileKind } from './ocr.js';
import { describe } from './match.js';
import { checkArchive } from './duplicates.js';
import { readFile, mkdir, writeFile, rename, unlink } from 'node:fs/promises';
import { createLogin, loadAccess, matchesLogin, validCode } from './access.js';
import { randomUUID, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const dataDir = process.env.APP_DATA_DIR || './data';
let access=await loadAccess(dataDir,process.env);
const configPath = join(dataDir, 'paperless.json');
function validateConnection(base, token) {
  if (typeof base !== 'string' || typeof token !== 'string' || !token.trim() || token.length > 4096 || /[\r\n]/.test(token)) throw new Error('Enter a Paperless URL and API token.');
  const url = new URL(base.endsWith('/') ? base : base + '/');
  if (url.search || url.hash || !url.hostname) throw new Error('Enter the base URL of your Paperless server.');
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Enter a valid HTTP or HTTPS Paperless URL.');
  return {url: url.href, token: token.trim()};
}
let connection = null;
try {
  const saved = JSON.parse(await readFile(configPath, 'utf8'));
  connection = validateConnection(saved.url, saved.token);
} catch (error) {
  if (error.code !== 'ENOENT') throw new Error('Unable to read saved Paperless connection.');
  if (process.env.PAPERLESS_URL && process.env.PAPERLESS_TOKEN) connection = validateConnection(process.env.PAPERLESS_URL, process.env.PAPERLESS_TOKEN);
}
const maxBytes = 20 * 1024 * 1024;
const files = {
  '/': ['index.html','text/html; charset=utf-8'],
  '/setup': ['setup.html','text/html; charset=utf-8'],
  '/login': ['login.html','text/html; charset=utf-8'],
  '/style.css': ['style.css','text/css; charset=utf-8'],
  '/icon.svg': ['icon.svg','image/svg+xml'],
  '/icon-192.png': ['icon-192.png','image/png'],
  '/icon-512.png': ['icon-512.png','image/png'],
  '/manifest.webmanifest': ['manifest.webmanifest','application/manifest+json']
};
for (const name of ['login','setup','app','crop','geometry','scanner','scan-worker','imaging']) {
  files['/'+name+'.js'] = [name+'.js','text/javascript; charset=utf-8'];
}
const publicFiles=new Set(['/setup','/setup.js','/login','/login.js','/style.css','/icon.svg','/icon-192.png','/icon-512.png','/manifest.webmanifest']);
const sessions=new Map(), sessionLifetime=24*60*60*1000;
function sessionId(req) {return (req.headers.cookie || '').split(';').map(s=>s.trim()).find(s=>s.startsWith('receipt_session='))?.slice('receipt_session='.length);}
function authorised(req) {
  if(access.disabled)return true;
  const id=sessionId(req), expiry=sessions.get(id);
  if(!expiry)return false;
  if(expiry<Date.now()){sessions.delete(id);return false;}
  return true;
}
function cookie(req,id,maxAge){
  const secure=req.socket.encrypted || req.headers['x-forwarded-proto']==='https';
  return `receipt_session=${id}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure?'; Secure':''}`;
}
async function body(req, limit) {
  if (Number(req.headers['content-length']) > limit) throw new Error('too large');
  let size=0; const chunks=[];
  for await (const chunk of req) {size+=chunk.length; if (size>limit) throw new Error('too large'); chunks.push(chunk);}
  return Buffer.concat(chunks);
}
function json(res, status, value) {res.writeHead(status, {'Content-Type':'application/json; charset=utf-8'}); res.end(JSON.stringify(value));}
async function savePrivate(path, value) {
  await mkdir(dataDir, {recursive:true, mode:0o700});
  const temp=join(dataDir, '.' + randomUUID() + '.tmp');
  try {
    await writeFile(temp, JSON.stringify(value), {mode:0o600, flag:'wx'});
    await rename(temp, path);
  } finally {
    await unlink(temp).catch(()=>{});
  }
}

function signIn(req, res) {
  if (!access.disabled) {
    for (const [id,expiry] of sessions) if (expiry<Date.now()) sessions.delete(id);
    if (sessions.size>=1000) sessions.delete(sessions.keys().next().value);
    const id=randomBytes(32).toString('hex');
    sessions.set(id,Date.now()+sessionLifetime);
    res.setHeader('Set-Cookie',cookie(req,id,sessionLifetime/1000));
  }
  return json(res,200,{authenticated:true});
}

// One shared account per installation. Serialise expensive password checks
// and setup claims so concurrent requests cannot replace a saved login.
let verifying=false, attempts=0, resetAt=0;
async function authenticate(req,res,setup) {
  if (req.headers['x-receipt-upload']!=='1' || !req.headers['content-type']?.startsWith('application/json')) {
    return json(res,403,{error:'Invalid request.'});
  }
  let input;
  try { input=JSON.parse((await body(req,8192)).toString('utf8')); }
  catch { return json(res,400,{error:'Invalid sign-in request.'}); }

  if (setup!==Boolean(access.code)) {
    return json(res,409,{error:setup?'Setup is complete. Reload to sign in.':'Set up the scanner first.'});
  }
  if (access.disabled) return signIn(req,res);
  if (Date.now()>=resetAt) {attempts=0;resetAt=Date.now()+60000;}
  if (verifying || attempts>=12) {
    return json(res,429,{error:'Please wait a moment before trying again.'});
  }
  attempts++;
  verifying=true;
  try {
    if (setup) {
      if (!validCode(access,input?.code)) return json(res,401,{error:'Use the latest setup code from the scanner logs.'});
      let saved;
      try {saved=await createLogin(input);}
      catch (error) {
        if (error.code) throw error;
        return json(res,400,{error:error.message});
      }
      await savePrivate(join(dataDir,'access.json'),saved);
      access=saved;
    } else if (!await matchesLogin(access,input)) {
      return json(res,401,{error:'Incorrect username or password.'});
    }
    attempts=0;
    return signIn(req,res);
  } catch {
    return json(res,500,{error:'Could not process the login. Check memory and permissions on the data volume.'});
  } finally {
    verifying=false;
  }
}

function redirect(res, location) {
  res.writeHead(303,{Location:location});
  res.end();
}

let checking=false;
async function duplicates(req,res) {
  if (req.headers['x-receipt-upload']!=='1' || req.headers['content-type']!=='application/octet-stream') {
    return json(res,403,{error:'Invalid check request.'});
  }
  if (!connection) return json(res,400,{error:'Connect Paperless first.'});
  if (checking) return json(res,429,{error:'Another receipt is being checked. Try again shortly.'});
  checking=true;
  const target=connection;
  const stop=new AbortController();
  const signal=AbortSignal.any([stop.signal,AbortSignal.timeout(80000)]);
  res.once('close',()=>stop.abort());
  try {
    let bytes;
    try { bytes=await body(req,19*1024*1024); }
    catch { return json(res,413,{error:'Choose a file under 19 MB.'}); }
    if (!fileKind(bytes)) return json(res,415,{error:'Check a JPEG, PNG, WebP or PDF. Try taking a new photo.'});
    let result;
    try { result=await extractText(bytes,signal); }
    catch (error) {
      const unavailable=error.code==='ENOENT';
      return json(res,unavailable?503:422,{error:unavailable?'The scanner needs Tesseract and Poppler installed.':
        'Could not read the full file. Try a clearer image or a PDF with up to 15 pages.'});
    }
    const scan=describe(result.text);
    if (!scan.readable) return json(res,422,{error:'Too little text to compare. Retake the photo in good light.'});
    const summary=await checkArchive(target,scan,signal);
    if (target!==connection) return json(res,409,{error:'Paperless connection changed. Check again.'});
    json(res,200,{...summary,dates:scan.dates,lowConfidence:result.uncertain});
  } catch {
    json(res,502,{error:'Could not check the complete Paperless archive. Check your connection and try again.'});
  } finally {
    checking=false;
  }
}

const server = http.createServer(async (req,res) => {
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' blob:; style-src 'self'; script-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  let path;
  try {path=new URL(req.url,'http://localhost').pathname;}
  catch {return json(res,400,{error:'Invalid URL.'});}
  if (req.method==='GET' && path==='/auth/status') {
    const status={required:!access.disabled,authenticated:authorised(req)};
    if (access.code) status.setup=true;
    return json(res,200,status);
  }
  if (req.method==='POST' && (path==='/auth/login' || path==='/auth/setup')) {
    return authenticate(req,res,path==='/auth/setup');
  }
  if (req.method==='GET' && ['/', '/login', '/setup'].includes(path)) {
    if (access.code && path!=='/setup') return redirect(res,'/setup');
    if (!access.code && !authorised(req) && path!=='/login') return redirect(res,'/login');
    if (authorised(req) && !connection && path!=='/setup') return redirect(res,'/setup');
    if (authorised(req) && connection && path!=='/') return redirect(res,'/');
  }
  if(req.method==='POST' && path==='/auth/logout'){
    if(req.headers['x-receipt-upload']!=='1')return json(res,403,{error:'Invalid request.'});
    sessions.delete(sessionId(req));res.setHeader('Set-Cookie',cookie(req,'',0));return json(res,200,{authenticated:false});
  }
  if (!authorised(req) && !(req.method==='GET' && publicFiles.has(path))) {
    return json(res,401,{error:'Sign in required.'});
  }
  if (req.method==='POST' && path==='/duplicates') return duplicates(req,res);
  if (req.method === 'GET' && files[path]) {
    const [name,type] = files[path];
    try {const data = await readFile(fileURLToPath(new URL('./public/'+name, import.meta.url))); res.writeHead(200,{'Content-Type':type}); return res.end(data);} catch {res.writeHead(500); return res.end('Unable to load app');}
  }
  if (req.method === 'GET' && path === '/connection') return json(res,200,{connected:!!connection,url:connection?.url || ''});
  if (req.method === 'GET' && path === '/tags') {
    if (!connection) return json(res,400,{error:'Connect Paperless in settings first.'});
    const target=connection, tags=[];
    try {
      for (let page=1;page<=100;page++) {
        const url=new URL('api/tags/',target.url);
        url.searchParams.set('page',String(page)); url.searchParams.set('page_size','100');
        const response=await fetch(url,{headers:{Authorization:`Token ${target.token}`},redirect:'manual',signal:AbortSignal.timeout(12000)});
        if(!response.ok) throw new Error('Paperless rejected the request');
        const result=await response.json();
        if(!Array.isArray(result.results)) throw new Error('Invalid response');
        for(const tag of result.results) if(Number.isSafeInteger(tag.id) && typeof tag.name==='string') tags.push({id:tag.id,name:tag.name});
        if(!result.next) return json(res,200,{tags});
      }
      throw new Error('Too many pages');
    } catch {return json(res,502,{error:'Could not load Paperless tags. Please try again.'});}
  }
  if (req.method === 'POST' && path === '/connection') {
    if (req.headers['x-receipt-upload'] !== '1' || !req.headers['content-type']?.startsWith('application/json')) return json(res,403,{error:'Invalid request.'});
    let candidate;
    try {const input=JSON.parse((await body(req, 8192)).toString('utf8')); candidate=validateConnection(input.url,input.token);}
    catch {return json(res,400,{error:'Enter a valid Paperless URL and API token.'});}
    try {
      const check=await fetch(new URL('api/documents/?page_size=1',candidate.url),{headers:{Authorization:`Token ${candidate.token}`},redirect:'manual',signal:AbortSignal.timeout(12000)});
      if (!check.ok) {
        await check.body?.cancel();
        const message=check.status===401 || check.status===403
          ? 'Paperless denied access. Check the API token and permission to view documents.'
          : 'Paperless returned HTTP ' + check.status + '. Use the server address without /api or /dashboard.';
        return json(res,400,{error:message});
      }
      if (!Array.isArray((await check.json().catch(()=>null))?.results)) {
        return json(res,400,{error:'This address did not return Paperless documents. Check the base URL and any proxy sign-in page.'});
      }
    } catch {return json(res,400,{error:'Could not reach Paperless. Check the URL and network connection.'});}
    try {
      await savePrivate(configPath,candidate);
      connection=candidate;
      return json(res,200,{connected:true,url:candidate.url});
    } catch {return json(res,500,{error:'Could not save the connection. Check the app data directory permissions.'});}
  }
  if (req.method !== 'POST' || path !== '/upload') {res.writeHead(404); return res.end('Not found');}
  if (req.headers['x-receipt-upload'] !== '1' || !req.headers['content-type']?.startsWith('multipart/form-data;')) {res.writeHead(403); return res.end('Invalid request');}
  if (!connection) {res.writeHead(400); return res.end('Connect Paperless in settings first.');}
  let payload;
  try {payload=await body(req,maxBytes);} catch {res.writeHead(413); return res.end('Receipt is too large (20 MB maximum).');}
  const target=connection;
  try {
    const response=await fetch(new URL('api/documents/post_document/',target.url),{method:'POST',headers:{Authorization:`Token ${target.token}`,'Content-Type':req.headers['content-type']},body:payload,redirect:'manual',signal:AbortSignal.timeout(30000)});
    if (!response.ok) {res.writeHead(502); return res.end(`Paperless rejected the upload (HTTP ${response.status}). Check your token and Paperless settings.`);}
    const result=await response.text(); res.writeHead(202,{'Content-Type':'application/json'}); res.end(JSON.stringify({task:result.replace(/^"|"$/g,'')}));
  } catch {if (!res.headersSent) {res.writeHead(502); res.end('Could not reach Paperless. Check the server connection.');}}
});
server.listen(Number(process.env.PORT || 3000),process.env.HOST || '127.0.0.1',()=>console.log(`Receipt to Paperless listening on ${process.env.HOST || '127.0.0.1'}:${server.address().port}`));

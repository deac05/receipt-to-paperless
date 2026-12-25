import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp, readFile, rm, stat, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

async function scanner(t) {
  const dir=await mkdtemp(join(tmpdir(),'receipt-setup-'));
  let child, base;
  async function stop() {
    if (!child || child.exitCode!==null || child.signalCode!==null) return;
    child.kill();
    await once(child,'exit');
  }
  t.after(async()=>{await stop(); await rm(dir,{recursive:true,force:true});});
  async function start(env={}) {
    await stop();
    let output='';
    child=spawn(process.execPath,['server.js'],{env:{PATH:process.env.PATH,APP_DATA_DIR:dir,PORT:'0',...env}});
    for await (const chunk of child.stdout) {
      output+=chunk;
      if (output.includes('listening on')) {
        base='http://'+output.match(/listening on (.*)/)[1];
        return output.match(/setup code: ([A-F0-9-]+)/)?.[1];
      }
    }
    throw Error('Scanner failed to start');
  }
  const get=(path,cookie='')=>fetch(base+path,{redirect:'manual',headers:{cookie}});
  const post=(path,data,headers={})=>fetch(base+path,{method:'POST',redirect:'manual',
    headers:{'x-receipt-upload':'1','content-type':'application/json',...headers},body:JSON.stringify(data)});
  return {dir,start,get,post};
}

const login={username:'scanner owner',password:'a sample test passphrase'};
const cookie=r=>r.headers.get('set-cookie').split(';')[0];

test('setup is protected, rotates unused codes and only one claim can succeed',async t=>{
  const app=await scanner(t);
  const prior=await app.start();
  assert.match(prior,/^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/);
  const code=await app.start();
  assert.notEqual(code,prior);
  const status=await (await app.get('/auth/status')).json();
  assert.deepEqual(status,{setup:true,authenticated:false,required:true});
  for(const path of ['/','/login']) assert.equal((await app.get(path)).headers.get('location'),'/setup');
  for(const path of ['/connection','/tags','/app.js']) assert.equal((await app.get(path)).status,401);
  for(const path of ['/connection','/duplicates','/upload']) assert.equal((await app.post(path,{})).status,401);
  assert.equal((await app.post('/auth/login',login)).status,409);
  assert.equal((await app.post('/auth/setup',{code,...login},{'x-receipt-upload':''})).status,403);
  assert.equal((await app.post('/auth/setup',{code:prior,...login})).status,401);
  assert.equal((await app.post('/auth/setup',{code,...login,password:'short'})).status,400);
  assert.equal((await app.post('/auth/setup',{code,disabled:true})).status,400);
  const claim=()=>app.post('/auth/setup',{...login,code:code.toLowerCase().replaceAll('-',' ')},{'x-forwarded-proto':'https'});
  const results=await Promise.all([claim(),claim()]);
  assert.equal(results.filter(r=>r.status===200).length,1);
  assert.ok(results.some(r=>[409,429].includes(r.status)));
  const ok=results.find(r=>r.ok);
  assert.match(ok.headers.get('set-cookie'),/; Secure/);
  assert.equal((await claim()).status,409);
  assert.equal((await app.get('/',cookie(ok))).headers.get('location'),'/setup');
  const path=join(app.dir,'access.json');
  const file=await readFile(path,'utf8');
  assert.ok(!file.includes(login.password) && !file.includes(code));
  assert.match(JSON.parse(file).hash,/^[0-9a-f]{64}$/);
  assert.equal((await stat(path)).mode&0o777,0o600);
  assert.equal(await app.start(),undefined);
  assert.equal((await app.get('/connection',cookie(ok))).status,401);
  assert.equal((await app.get('/setup')).headers.get('location'),'/login');
  assert.equal((await app.post('/auth/login',{...login,password:'wrong'})).status,401);
  assert.equal((await app.post('/auth/login',login)).status,200);
});

test('explicitly opting out persists and a supplied password can restore access controls',async t=>{
  const app=await scanner(t);
  const code=await app.start();
  const setup=await app.post('/auth/setup',{code,disabled:true,confirmSharedAccess:true});
  assert.equal(setup.status,200);
  assert.equal(setup.headers.get('set-cookie'),null);
  assert.equal(await app.start(),undefined);
  assert.equal((await app.get('/connection')).status,200);
  await app.start({APP_USERNAME:login.username,APP_PASSWORD:login.password});
  assert.equal((await app.get('/connection')).status,401);
  assert.equal((await app.post('/auth/login',login)).status,200);
});

test('saved Paperless data stays private when adding a login to an existing volume',async t=>{
  const app=await scanner(t);
  const old={url:'https://archive.example.org/',token:'mock-token'};
  await writeFile(join(app.dir,'paperless.json'),JSON.stringify(old));
  const code=await app.start();
  assert.equal((await app.get('/connection')).status,401);
  const result=await app.post('/auth/setup',{...login,code});
  const auth=cookie(result);
  assert.equal((await app.get('/',auth)).status,200);
  assert.deepEqual(await (await app.get('/connection',auth)).json(),{connected:true,url:old.url});
  await app.start({APP_PASSWORD:'existing',APP_USERNAME:'owner'});
  assert.equal((await app.post('/auth/setup',{code,...login})).status,409);
  assert.equal((await app.post('/auth/login',login)).status,401);
  assert.equal((await app.post('/auth/login',{username:'owner',password:'existing'})).status,200);
});

test('a proxy sign-in page is rejected without storing the supplied API token',async t=>{
  const app=await scanner(t);
  const mock=http.createServer((req,res)=>res.end('<html>Sign in</html>'));
  mock.listen(0,'127.0.0.1'); await once(mock,'listening');
  t.after(()=>mock.close());
  await app.start({APP_AUTH_DISABLED:'true'});
  const r=await app.post('/connection',{url:'http://127.0.0.1:'+mock.address().port,token:'fake'});
  assert.equal(r.status,400);
  assert.match((await r.json()).error,/proxy/);
  assert.equal((await (await app.get('/connection')).json()).connected,false);
  await assert.rejects(stat(join(app.dir,'paperless.json')),{code:'ENOENT'});
});

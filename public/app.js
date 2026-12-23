import { adjustPhoto, editFile, openCamera } from './scanner.js';

const $=id=>document.getElementById(id);
const form=$('form'), status=$('status'), settings=$('settings');
const image=$('image'), detail=$('detail'), detailImage=$('detail-image');
const tags=$('tags'), list=$('tags-list'), search=$('tag-search');
const headers={'X-Receipt-Upload':'1'};
let receipt, url, sending=false, tagRequest=0, connected=false;

function message(text,good=false) {
  status.textContent=text;
  status.classList.toggle('good',good);
  if (text) window.scrollTo(0,0);
}

function clearPreview() {
  resetCheck();
  image.removeAttribute('src');
  if (url) URL.revokeObjectURL(url);
  receipt=url=null;
}

function review(next) {
  clearPreview();
  receipt=next;
  form.hidden=false;
  $('start').hidden=true;
  $('inspect').hidden=$('editor-open').hidden=!next.photo;
  $('document').hidden=!!next.photo;
  if (next.photo) {
    url=URL.createObjectURL(next.file);
    image.src=url;
  } else {
    $('filename').textContent=next.file.name;
  }
  message('');
  window.scrollTo(0,0);
}

function reset() {
  clearPreview();
  form.reset();
  for (const input of selected()) input.checked=false;
  updateSelected();
  form.hidden=true;
  $('start').hidden=false;
  message('');
  window.scrollTo(0,0);
}

function camera() {
  if (sending) return;
  if (checking) resetCheck();
  message('');
  openCamera(review,message);
}

$('native').addEventListener('click',()=>$('native-photo').click());
$('choose').addEventListener('click',()=>$('photo').click());
for (const input of [$('photo'),$('native-photo')]) {
  input.addEventListener('change',()=>{
    const file=input.files[0];
    input.value='';
    if (!file || sending) return;
    message('');
    if (file.type==='application/pdf' || /\.pdf$/i.test(file.name)) review({file});
    else editFile(file,review,message);
  });
}
$('camera-start').addEventListener('click',camera);
$('retake').addEventListener('click',camera);
$('editor-open').addEventListener('click',()=>{if (checking) resetCheck(); adjustPhoto(receipt,review);});
$('remove').addEventListener('click',reset);
$('inspect').addEventListener('click',()=>{
  detailImage.src=url;
  detailImage.classList.remove('actual');
  $('resolution').textContent=image.naturalWidth+' × '+image.naturalHeight+' px';
  detail.showModal();
  $('paper-view').scrollTo(0,0);
});
detailImage.addEventListener('click',event=>{
  const view=$('paper-view');
  const {x,y,width,height}=detailImage.getBoundingClientRect();
  const px=(event.clientX-x)/width,py=(event.clientY-y)/height;
  detailImage.classList.toggle('actual');
  view.scrollTo(px*detailImage.clientWidth-view.clientWidth/2,py*detailImage.clientHeight-view.clientHeight/2);
});
$('detail-close').addEventListener('click',()=>detail.close());
detail.addEventListener('close',()=>detailImage.removeAttribute('src'));

function selected() {
  return [...list.querySelectorAll('input:checked')];
}
function updateSelected() {
  const labels=selected().map(input=>input.parentElement.textContent);
  $('selected-tags').textContent=labels.join(', ') || 'Add Paperless tags';
  $('tags-done').textContent=labels.length?'Done ('+labels.length+')':'Done';
}
function filterTags() {
  const term=search.value.trim().toLowerCase();
  let matches=0;
  for (const label of list.children) {
    label.hidden=!label.textContent.toLowerCase().includes(term);
    if (!label.hidden) matches++;
  }
  if (list.childElementCount) $('tags-status').textContent=matches?'':'No matching tags.';
}

async function loadTags() {
  const request=++tagRequest;
  $('tags-status').textContent='Loading tags…';
  try {
    const response=await fetch('/tags');
    const data=await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not load tags.');
    if (request!==tagRequest) return;
    const ids=new Set(selected().map(input=>input.value));
    const fragment=document.createDocumentFragment();
    for (const tag of data.tags) {
      const label=document.createElement('label');
      label.className='tag-option';
      const input=document.createElement('input');
      input.type='checkbox';
      input.name='tags';
      input.value=String(tag.id);
      input.checked=ids.has(input.value);
      const name=document.createElement('span');
      name.textContent=tag.name;
      label.append(input,name);
      fragment.append(label);
    }
    list.replaceChildren(fragment);
    if (!data.tags.length) $('tags-status').textContent='No tags found in Paperless.';
    filterTags();
    updateSelected();
  } catch (error) {
    if (request===tagRequest) $('tags-status').textContent=error.message || 'Could not load tags.';
  }
}
$('tags-open').addEventListener('click',()=>{
  search.value='';
  filterTags();
  tags.showModal();
  list.scrollTop=0;
});
$('tags-done').addEventListener('click',()=>tags.close());
$('tags-refresh').addEventListener('click',loadTags);
list.addEventListener('change',updateSelected);
search.addEventListener('input',filterTags);

function openSettings() {
  if (!settings.open) settings.showModal();
}
$('settings-open').addEventListener('click',openSettings);
$('connection-button').addEventListener('click',openSettings);
$('settings-close').addEventListener('click',()=>settings.close());
function connection(data) {
  resetCheck();
  serverUrl=data.url;
  connected=data.connected;
  $('connection-label').textContent=connected?'Paperless connected':'Connect Paperless';
  $('dot').classList.toggle('connected',connected);
  $('paperless-url').value=data.url || '';
  if (connected) loadTags();
  else $('tags-status').textContent='Connect Paperless to load tags.';
  if (!connected && !document.querySelector('dialog[open]')) openSettings();
}
fetch('/connection').then(async response=>{
  if (!response.ok) throw new Error();
  connection(await response.json());
}).catch(()=>{$('connection-label').textContent='Check connection';});

$('connection-form').addEventListener('submit',async event=>{
  event.preventDefault();
  const feedback=$('connection-status');
  $('connect').disabled=true;
  feedback.classList.remove('good');
  feedback.textContent='Checking your connection…';
  try {
    const response=await fetch('/connection',{
      method:'POST',headers:{...headers,'Content-Type':'application/json'},
      body:JSON.stringify({url:$('paperless-url').value.trim(),token:$('paperless-token').value.trim()})
    });
    const data=await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not save the connection.');
    $('paperless-token').value='';
    list.replaceChildren();
    updateSelected();
    connection(data);
    feedback.classList.add('good');
    feedback.textContent='Connected to Paperless. You can now send receipts.';
  } catch (error) {
    feedback.textContent=error.message || 'Could not connect. Please try again.';
  } finally {
    $('connect').disabled=false;
  }
});

const checkButton=$('check'), panel=$('duplicate-check'), confirmSend=$('confirm-send');
let checked,checking,serverUrl;

function resetCheck() {
  checking?.abort();
  checking=null;
  checked=null;
  confirmSend.close();
  panel.removeAttribute('data-state');
  $('check-result').replaceChildren();
  $('matches').replaceChildren();
  checkButton.removeAttribute('aria-busy');
  checkButton.querySelector('span').textContent='Check for duplicates';
  $('send-label').textContent='Send to Paperless';
  $('submit').disabled=checkButton.disabled=false;
}

function line(parent,tag,value) {
  const el=document.createElement(tag);
  el.textContent=value;
  parent.append(el);
}

function showCheck(result) {
  const summary=$('check-result');
  summary.replaceChildren();
  $('matches').replaceChildren();
  const warnings=[];
  let heading,detail='';
  if (result.error) {
    heading='Check incomplete';
    warnings.push(result.error);
  } else {
    const {matches,checked,total,uncertain,dates,lowConfidence,count}=result;
    if (count) {
      heading=matches[0].likely && !lowConfidence?'Likely duplicate':'Possible duplicate';
      warnings.push(count===1?'A similar document is already in Paperless.':count+' similar documents in Paperless. Showing the closest '+matches.length+'.');
    } else {
      heading='No close match found';
    }
    if (lowConfidence) warnings.push('Some of your receipt was hard to read.');
    if (!dates.length) warnings.push('No printed date recognised on your receipt.');
    if (checked<total) {
      const missing=total-checked;
      warnings.push(missing+(missing===1?' document':' documents')+' could not be read.');
    }
    if (uncertain) warnings.push('Text was hard to read in '+uncertain+' archived '+(uncertain===1?'file.':'files.'));
    if (warnings.length && !count) heading=checked?'No close match · Review needed':'Check needs review';
    detail=checked+' of '+total+' documents compared.';
    if (dates.length) detail+=' Receipt '+(dates.length===1?'date ':'dates ')+dates.map(formatDate).join(', ')+'.';
    for (const match of matches) {
      const link=document.createElement('a');
      link.className='match';
      link.href=new URL('documents/'+match.id+'/details',serverUrl).href;
      link.target='_blank';
      link.rel='noopener noreferrer';
      line(link,'b',match.title+' ↗');
      line(link,'p',['#'+match.id,formatDate(match.date),...match.reasons].filter(Boolean).join(' · '));
      $('matches').append(link);
    }
  }
  panel.dataset.state=warnings.length?'warning':'clear';
  line(summary,'strong',heading);
  if (detail) line(summary,'p',detail);
  if (warnings.length) line(summary,'p',warnings.join(' '));
  checkButton.querySelector('span').textContent='Check again';
  $('send-label').textContent=warnings.length?'Review before sending':'Send to Paperless';
  checked={receipt,time:Date.now(),heading,warning:warnings.join(' ')};
}

function formatDate(date) {
  return date?date.split('-').reverse().join('/'):'';
}

async function checkReceipt() {
  if (!receipt || checking || sending) return;
  if (!connected) return openSettings();
  if (receipt.file.size>19*1024*1024) return message('Please use a file under 19 MB.');
  resetCheck();
  message('');
  const controller=new AbortController();
  checking=controller;
  const timer=setTimeout(()=>controller.abort(),85000);
  $('submit').disabled=checkButton.disabled=true;
  checkButton.setAttribute('aria-busy','true');
  checkButton.querySelector('span').textContent='Checking Paperless…';
  line($('check-result'),'p','Reading the text and dates. This can take a few seconds.');
  try {
    const response=await fetch('/duplicates',{
      method:'POST',headers:{...headers,'Content-Type':'application/octet-stream'},
      body:receipt.file,signal:controller.signal
    });
    const data=await response.json();
    if (checking!==controller) return;
    if (!response.ok) throw new Error(data.error || 'Could not complete the check.');
    showCheck(data);
  } catch (error) {
    if (checking!==controller) return;
    showCheck({error:controller.signal.aborted?'The check timed out. Try again.':
      error.name==='Error'?error.message:'Could not reach the scanner. Try again.'});
  } finally {
    clearTimeout(timer);
    if (checking===controller) {
      checking=null;
      checkButton.removeAttribute('aria-busy');
      $('submit').disabled=checkButton.disabled=false;
      if (checked) panel.scrollIntoView({block:'nearest'});
    }
  }
  return checked;
}

checkButton.addEventListener('click',checkReceipt);
$('go-back').addEventListener('click',()=>{
  confirmSend.close();
  panel.scrollIntoView({block:'start'});
});
$('send-anyway').addEventListener('click',()=>{
  confirmSend.close();
  if (checked?.receipt===receipt && checked?.warning) send();
});

form.addEventListener('submit',async event=>{
  event.preventDefault();
  if (checking || sending || !receipt) return;
  if (!connected) return openSettings();
  if (!checked || Date.now()-checked.time>60000) {
    const completed=await checkReceipt();
    if (!completed || completed!==checked || completed.receipt!==receipt) return;
    // Never obscure a newly detected match with a modal. Let the user
    // inspect the Paperless links before choosing to send again.
    if (checked.warning) {
      panel.scrollIntoView({block:'start'});
      return;
    }
  }
  if (checked.warning) {
    $('confirm-title').textContent=checked.heading;
    $('confirm-reason').textContent=checked.warning+' Send this receipt to Paperless anyway?';
    confirmSend.showModal();
    return;
  }
  send();
});

async function send() {
  if (sending || !receipt) return;
  if (!connected) return openSettings();
  if (receipt.file.size>19*1024*1024) return message('Please use a file under 19 MB.');
  const data=new FormData(form);
  data.set('document',receipt.file,receipt.file.name);
  for (const input of selected()) data.append('tags',input.value);
  sending=true;
  const controls=document.querySelectorAll('main button, #title');
  controls.forEach(el=>el.disabled=true);
  message('Sending your receipt…',true);
  try {
    const response=await fetch('/upload',{method:'POST',headers,body:data});
    if (response.status===401) throw new Error('Your session has expired. Please sign in again.');
    if (!response.ok) throw new Error(await response.text());
    reset();
    message('Sent! Paperless has queued your receipt for processing.',true);
  } catch (error) {
    message(error.message || 'Upload failed. Please try again.');
  } finally {
    sending=false;
    controls.forEach(el=>el.disabled=false);
  }
}

fetch('/auth/status').then(r=>r.json()).then(info=>{
  $('logout').hidden=!info.required;
  if (info.required && !info.authenticated) location.replace('/login');
}).catch(()=>{});
$('logout').addEventListener('click',async()=>{
  await fetch('/auth/logout',{method:'POST',headers});
  location.replace('/login');
});

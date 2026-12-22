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
$('editor-open').addEventListener('click',()=>adjustPhoto(receipt,review));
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
  connected=data.connected;
  $('connection-label').textContent=connected?'Paperless connected':'Connect Paperless';
  $('dot').classList.toggle('connected',connected);
  $('paperless-url').value=data.url || '';
  if (connected) loadTags();
  else if (!document.querySelector('dialog[open]')) openSettings();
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

form.addEventListener('submit',async event=>{
  event.preventDefault();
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
});

fetch('/auth/status').then(r=>r.json()).then(info=>{
  $('logout').hidden=!info.required;
  if (info.required && !info.authenticated) location.replace('/login');
}).catch(()=>{});
$('logout').addEventListener('click',async()=>{
  await fetch('/auth/logout',{method:'POST',headers});
  location.replace('/login');
});

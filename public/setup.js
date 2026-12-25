const $ = id => document.getElementById(id);
const feedback = $('setup-status');
const hasCamera = window.isSecureContext && navigator.mediaDevices?.getUserMedia;
$('setup-network').hidden = window.isSecureContext;
$('camera-heading').textContent = hasCamera ? 'Live scanning is available' : 'Using your phone';
$('camera-tip').textContent = hasCamera
  ? 'Allow camera access when you scan. You can also import photos or PDFs.'
  : 'Use a trusted HTTPS address for the live camera. Take photo and Choose file are available without the live view.';

function show(page) {
  for (const id of ['access','paperless','ready']) $(id).hidden = id !== page;
  $('step').textContent = {access:'1 of 2 · Scanner access', paperless:'2 of 2 · Paperless-ngx', ready:'Setup complete'}[page];
  $('progress').classList.toggle('second', page !== 'access');
  feedback.textContent = '';
  $(page).querySelector('h1').focus({preventScroll:true});
  window.scrollTo(0,0);
}

async function request(path, payload) {
  const response = await fetch(path, payload ? {
    method:'POST',
    headers:{'X-Receipt-Upload':'1','Content-Type':'application/json'},
    body:JSON.stringify(payload)
  } : {});
  if (response.status === 401 && path === '/connection') {
    location.replace('/login');
    return;
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Please try again.');
  return data;
}

function report(error) {
  feedback.textContent = error instanceof TypeError || error instanceof SyntaxError
    ? 'Could not reach the scanner. Check the address and try again.' : error.message;
  feedback.scrollIntoView({block:'nearest'});
}

async function start() {
  try {
    const info = await request('/auth/status');
    if (info.setup) return show('access');
    if (!info.authenticated) return location.replace('/login');
    $('setup-logout').hidden = !info.required;
    const connection = await request('/connection');
    if (connection) show(connection.connected ? 'ready' : 'paperless');
  } catch (error) {
    report(error);
    $('retry').hidden = false;
  }
}

$('retry').onclick = () => location.reload();
$('finish').onclick = () => location.replace('/');
$('setup-logout').onclick = async () => {
  try {
    await request('/auth/logout', {});
    location.replace('/login');
  } catch (error) { report(error); }
};
function loginChoice() {
  const enabled = $('use-login').checked;
  $('username').disabled = $('password').disabled = $('login-fields').hidden = !enabled;
  $('no-login').hidden = $('confirm-shared').disabled = enabled;
  $('confirm-shared').checked = false;
}
$('use-login').onchange = loginChoice;
loginChoice();

for (const button of document.querySelectorAll('[data-reveal]')) {
  button.onclick = () => {
    const input = $(button.dataset.reveal);
    const hidden = input.type === 'password';
    input.type = hidden ? 'text' : 'password';
    button.textContent = hidden ? 'Hide' : 'Show';
    button.setAttribute('aria-label', button.textContent + (input.id === 'token' ? ' API token' : ' password'));
  };
}
function submit(id, pending, run) {
  $(id).onsubmit = async event => {
    event.preventDefault();
    const button = $(id).querySelector('button.primary');
    if (button.disabled) return;
    const label = button.textContent;
    button.disabled = true;
    button.textContent = pending;
    feedback.textContent = '';
    try { await run(); }
    catch (error) { report(error); }
    finally { button.disabled = false; button.textContent = label; }
  };
}

submit('access-form','Saving…', async () => {
  const login = $('use-login').checked
    ? {username:$('username').value.trim(),password:$('password').value}
    : {disabled:true,confirmSharedAccess:$('confirm-shared').checked};
  await request('/auth/setup', {code:$('code').value,...login});
  $('password').value = $('code').value = '';
  await start();
});

submit('paperless-form','Checking Paperless…', async () => {
  const url = new URL($('server').value.trim());
  if (['localhost','127.0.0.1','[::1]'].includes(url.hostname) && !['localhost','127.0.0.1','[::1]'].includes(location.hostname)) {
    throw new Error('In Docker, localhost points to this scanner. Use your Paperless server’s LAN address or Docker service name.');
  }
  const saved = await request('/connection', {url:url.href, token:$('token').value.trim()});
  if (saved?.connected) {
    $('token').value = '';
    show('ready');
  }
});

start();

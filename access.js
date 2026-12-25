import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const derive = promisify(scrypt);
const options = { N: 2 ** 17, r: 8, p: 1, maxmem: 160 * 1024 * 1024 };

function equal(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

// Keep environment-managed installations authoritative, including the
// password-only login accepted by the original container.
export async function loadAccess(dataDir, env) {
  if (env.APP_AUTH_DISABLED === 'true') return { disabled: true };
  if (env.APP_PASSWORD) {
    return { username: env.APP_USERNAME, password: env.APP_PASSWORD };
  }

  let saved;
  try {
    saved = JSON.parse(await readFile(join(dataDir, 'access.json'), 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error('Unable to read saved scanner login.');
    const code = randomBytes(8).toString('hex').toUpperCase();
    console.log('One-time scanner setup code: ' + code.match(/.{4}/g).join('-'));
    console.log('Use the latest code at /setup. A restart replaces an unused code.');
    return { code };
  }
  if (saved?.disabled === true) return { disabled: true };
  if (typeof saved?.username !== 'string' || !saved.username ||
      !/^[a-f0-9]{32}$/.test(saved.salt) || !/^[a-f0-9]{64}$/.test(saved.hash)) {
    throw new Error('Invalid saved scanner login.');
  }
  return { username: saved.username, salt: saved.salt, hash: saved.hash };
}

export function validCode(access, input) {
  return Boolean(access.code && typeof input === 'string' &&
    equal(access.code, input.replace(/[\s-]/g, '').toUpperCase()));
}

export async function createLogin(input) {
  if (input.disabled === true) {
    if (input.confirmSharedAccess === true) return { disabled: true };
    throw new Error('Confirm that everyone with access to the scanner can use Paperless.');
  }
  const username = typeof input.username === 'string' ? input.username.trim() : '';
  if (!username || username.length > 64 || /[\r\n]/.test(username)) {
    throw new Error('Choose a username of up to 64 characters.');
  }
  if (typeof input.password !== 'string' || input.password.trim().length < 12 || input.password.length > 256) {
    throw new Error('Choose a password of 12 to 256 characters.');
  }
  const salt = randomBytes(16).toString('hex');
  const key = await derive(input.password, salt, 32, options);
  return { username, salt, hash: key.toString('hex') };
}

export async function matchesLogin(access, input) {
  if (typeof input?.username !== 'string' || typeof input.password !== 'string') return false;
  const matchesUser = !access.username || equal(access.username, input.username);
  if (access.password) return equal(access.password, input.password) && matchesUser;
  const key = await derive(input.password, access.salt, 32, options);
  return equal(access.hash, key.toString('hex')) && matchesUser;
}

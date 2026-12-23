/**
 * Convenience lock for the preset editor. This is NOT security: everything runs on the
 * client, and anyone with access to the browser storage can remove or brute-force it.
 */
import { isRecord } from './presets.ts';

const KEY = 'entite-timer:pin';

export const PIN_PATTERN = /^\d{4,8}$/;

/** Hashing needs a secure context (https or localhost). */
export const pinSupported = typeof crypto !== 'undefined' && crypto.subtle !== undefined;

async function hash(pin: string, salt: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${salt}:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function read(): { salt: string; hash: string } | null {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (isRecord(data) && typeof data.salt === 'string' && typeof data.hash === 'string') {
      return { salt: data.salt, hash: data.hash };
    }
  } catch {
    // Unreadable value: treated as no PIN.
  }
  return null;
}

export function hasPin(): boolean {
  return pinSupported && read() !== null;
}

export async function setPin(pin: string): Promise<void> {
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  localStorage.setItem(KEY, JSON.stringify({ salt, hash: await hash(pin, salt) }));
}

export async function checkPin(pin: string): Promise<boolean> {
  const stored = read();
  return stored === null || (await hash(pin, stored.salt)) === stored.hash;
}

export function clearPin(): void {
  localStorage.removeItem(KEY);
}

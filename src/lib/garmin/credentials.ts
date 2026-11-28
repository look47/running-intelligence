import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { db } from '@/lib/db';

function encryptionKey() {
  const value = process.env.GARMIN_CREDENTIALS_ENCRYPTION_KEY?.trim();
  if (!value) throw new Error('Configurazione mancante per proteggere la connessione Garmin.');
  const key = Buffer.from(value, 'base64');
  if (key.length !== 32) throw new Error('La chiave di cifratura Garmin deve contenere 32 byte in formato base64.');
  return key;
}

export function encryptGarminKey(plain: string) {
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return `v1:${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${encrypted.toString('base64')}`;
}

function decryptGarminKey(value: string) {
  const [version, ivText, tagText, encryptedText] = value.split(':');
  if (version !== 'v1' || !ivText || !tagText || !encryptedText) throw new Error('Credenziale Garmin non valida.');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(ivText, 'base64'));
  decipher.setAuthTag(Buffer.from(tagText, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(encryptedText, 'base64')), decipher.final()]).toString('utf8');
}

export async function garminApiKeyForUser(userId: string) {
  const { data, error } = await db().from('garmin_credentials').select('api_key_encrypted').eq('user_id', userId).maybeSingle();
  if (error) throw new Error(`Impossibile leggere la connessione Garmin: ${error.message}`);
  if (data?.api_key_encrypted) return decryptGarminKey(data.api_key_encrypted);
  // Keep the existing owner's current integration working during onboarding.
  if (userId === process.env.OWNER_USER_ID && process.env.GARMIN_PERSONAL_API_KEY?.trim()) return process.env.GARMIN_PERSONAL_API_KEY.trim();
  throw new Error('Collega prima il tuo account Garmin dalle impostazioni.');
}

export async function garminConnectionStatus(userId: string) {
  const { data, error } = await db().from('garmin_credentials').select('updated_at').eq('user_id', userId).maybeSingle();
  if (error) throw new Error(error.message);
  const legacyOwner = userId === process.env.OWNER_USER_ID && !!process.env.GARMIN_PERSONAL_API_KEY?.trim();
  return { connected: !!data || legacyOwner, updatedAt: data?.updated_at ?? null, source: data ? 'account' : legacyOwner ? 'legacy' : null };
}

export async function saveGarminApiKey(userId: string, apiKey: string) {
  const encrypted = encryptGarminKey(apiKey.trim());
  const { error } = await db().from('garmin_credentials').upsert({ user_id: userId, api_key_encrypted: encrypted, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (error) throw new Error(`Impossibile salvare la connessione Garmin: ${error.message}`);
}

export async function removeGarminApiKey(userId: string) {
  const { error } = await db().from('garmin_credentials').delete().eq('user_id', userId);
  if (error) throw new Error(`Impossibile rimuovere la connessione Garmin: ${error.message}`);
  return garminConnectionStatus(userId);
}

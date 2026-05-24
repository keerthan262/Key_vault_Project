/**
 * Supabase client for the extension popup context.
 * Uses localStorage (extension pages have isolated localStorage).
 */

import { createClient } from '@supabase/supabase-js';
import type { EncryptedCredential } from '../../src/types';

const URL = import.meta.env.VITE_SUPABASE_URL as string;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

export const supabase = createClient(URL, KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});

export async function extSignIn(email: string) {
  return supabase.auth.signInWithPassword({
    email,
    password: email + '_keyvault_auth',
  });
}

export async function extGetUserRecord(userId: string) {
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('id', userId)
    .single();
  if (error) throw new Error(error.message);
  return data as {
    encrypted_vault_key: string;
    default_profile_id: string | null;
    email: string;
  };
}

export async function extFetchCredentials(userId: string): Promise<EncryptedCredential[]> {
  const { data, error } = await supabase
    .from('credentials')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    id: r.id as string,
    userId: r.user_id as string,
    profileId: r.profile_id as string,
    encryptedData: r.encrypted_data as string,
    iv: r.iv as string,
    domainHash: r.domain_hash as string,
    updatedAt: r.updated_at as string,
  }));
}

export async function extUpsertCredential(payload: {
  id: string;
  userId: string;
  profileId: string;
  encryptedData: string;
  iv: string;
  domainHash: string;
}): Promise<void> {
  const { error } = await supabase.from('credentials').upsert({
    id: payload.id,
    user_id: payload.userId,
    profile_id: payload.profileId,
    encrypted_data: payload.encryptedData,
    iv: payload.iv,
    domain_hash: payload.domainHash,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
}

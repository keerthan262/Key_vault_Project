/**
 * Supabase client and sync operations.
 * Server only ever receives encrypted blobs — never plaintext.
 */

import { createClient } from '@supabase/supabase-js';
import type { EncryptedCredential } from '@/types';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.warn('[KeyVault] Supabase env vars not set — running in offline mode.');
}

export const supabase = createClient(SUPABASE_URL ?? 'https://placeholder.supabase.co', SUPABASE_ANON_KEY ?? 'placeholder', {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true
  }
});

// ─── Auth ─────────────────────────────────────────────────────────────────────

export async function signUpWithEmail(email: string, password: string) {
  return supabase.auth.signUp({ email, password });
}

export async function signInWithEmail(email: string, password: string) {
  return supabase.auth.signInWithPassword({ email, password });
}

export async function signOut() {
  return supabase.auth.signOut();
}

export async function getCurrentSession() {
  return supabase.auth.getSession();
}

export async function deleteAccount() {
  // Requires service role on the backend side — call an edge function
  return supabase.functions.invoke('delete-account');
}

// ─── User Vault Key ───────────────────────────────────────────────────────────

export async function upsertUserVaultKey(
  userId: string,
  email: string,
  encryptedVaultKey: string,
  publicKey: string,
  encryptedPrivateKey: string
): Promise<void> {
  const { error } = await supabase.from('users').upsert({
    id: userId,
    email,
    encrypted_vault_key: encryptedVaultKey,
    public_key: publicKey,
    encrypted_private_key: encryptedPrivateKey,
    updated_at: new Date().toISOString()
  });
  if (error) throw new Error(`Failed to save vault key: ${error.message}`);
}

export async function getUserRecord(userId: string) {
  const { data, error } = await supabase.from('users').select('*').eq('id', userId).single();
  if (error) throw new Error(`Failed to fetch user: ${error.message}`);
  return data;
}

// ─── Credentials Sync ────────────────────────────────────────────────────────

export async function syncCredentialToServer(cred: EncryptedCredential): Promise<void> {
  const { error } = await supabase.from('credentials').upsert({
    id: cred.id,
    user_id: cred.userId,
    profile_id: cred.profileId,
    encrypted_data: cred.encryptedData,
    iv: cred.iv,
    domain_hash: cred.domainHash,
    updated_at: cred.updatedAt
  });
  if (error) throw new Error(`Sync failed: ${error.message}`);
}

export async function fetchRemoteCredentials(userId: string): Promise<EncryptedCredential[]> {
  const { data, error } = await supabase
    .from('credentials')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });

  if (error) throw new Error(`Fetch failed: ${error.message}`);

  return (data ?? []).map((row) => ({
    id: row.id as string,
    userId: row.user_id as string,
    profileId: row.profile_id as string,
    encryptedData: row.encrypted_data as string,
    iv: row.iv as string,
    domainHash: row.domain_hash as string,
    updatedAt: row.updated_at as string
  }));
}

export async function deleteCredentialFromServer(credentialId: string): Promise<void> {
  const { error } = await supabase.from('credentials').delete().eq('id', credentialId);
  if (error) throw new Error(`Delete failed: ${error.message}`);
}

// ─── Profiles Sync ───────────────────────────────────────────────────────────

export async function syncProfileToServer(
  id: string,
  userId: string,
  encryptedName: string,
  color: string,
  iv: string
): Promise<void> {
  const { error } = await supabase.from('profiles').upsert({
    id,
    user_id: userId,
    encrypted_name: encryptedName,
    color,
    iv,
    updated_at: new Date().toISOString()
  });
  if (error) throw new Error(`Profile sync failed: ${error.message}`);
}

export async function fetchRemoteProfiles(userId: string) {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('user_id', userId);
  if (error) throw new Error(`Profile fetch failed: ${error.message}`);
  return data ?? [];
}

// ─── Family Sharing ───────────────────────────────────────────────────────────

export async function createFamily(name: string, ownerId: string) {
  const { data, error } = await supabase
    .from('families')
    .insert({ name, owner_id: ownerId })
    .select()
    .single();
  if (error) throw new Error(`Family creation failed: ${error.message}`);
  return data;
}

export async function inviteFamilyMember(familyId: string, email: string) {
  return supabase.functions.invoke('invite-family-member', {
    body: { familyId, email }
  });
}

export async function fetchFamilyMembers(familyId: string) {
  const { data, error } = await supabase
    .from('family_members')
    .select('*, users(email, public_key)')
    .eq('family_id', familyId);
  if (error) throw new Error(`Family members fetch failed: ${error.message}`);
  return data ?? [];
}

export async function createSharedFolder(
  familyId: string,
  ownerId: string,
  encryptedName: string,
  encryptedFolderKeys: Record<string, string>
) {
  const { data, error } = await supabase
    .from('shared_folders')
    .insert({
      family_id: familyId,
      owner_id: ownerId,
      encrypted_name: encryptedName,
      encrypted_folder_key: encryptedFolderKeys
    })
    .select()
    .single();
  if (error) throw new Error(`Shared folder creation failed: ${error.message}`);
  return data;
}

export async function logFamilyActivity(
  familyId: string,
  userId: string,
  actionType: string,
  credentialId?: string
) {
  await supabase.from('activity_log').insert({
    family_id: familyId,
    user_id: userId,
    action_type: actionType,
    credential_id: credentialId,
    timestamp: new Date().toISOString()
  });
}

// ─── Real-time subscription ───────────────────────────────────────────────────

export function subscribeToCredentialChanges(
  userId: string,
  onInsert: (cred: EncryptedCredential) => void,
  onUpdate: (cred: EncryptedCredential) => void,
  onDelete: (id: string) => void
) {
  const channel = supabase
    .channel(`credentials:${userId}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'credentials', filter: `user_id=eq.${userId}` },
      (payload) => onInsert(mapRow(payload.new as Record<string, unknown>))
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'credentials', filter: `user_id=eq.${userId}` },
      (payload) => onUpdate(mapRow(payload.new as Record<string, unknown>))
    )
    .on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'credentials', filter: `user_id=eq.${userId}` },
      (payload) => onDelete(payload.old['id'] as string)
    )
    .subscribe();

  return () => supabase.removeChannel(channel);
}

function mapRow(row: Record<string, unknown>): EncryptedCredential {
  return {
    id: row['id'] as string,
    userId: row['user_id'] as string,
    profileId: row['profile_id'] as string,
    encryptedData: row['encrypted_data'] as string,
    iv: row['iv'] as string,
    domainHash: row['domain_hash'] as string,
    updatedAt: row['updated_at'] as string
  };
}

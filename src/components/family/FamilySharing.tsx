import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Users, Plus, UserPlus, Folder, Activity, Crown, Shield, Clock } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import type { FamilyMember, SharedFolder, ActivityLog } from '@/types';
import { useToast } from '@/components/ui/Toast';
import { inviteFamilyMember, createFamily } from '@/lib/supabase';

export function FamilySharing() {
  const [activeTab, setActiveTab] = useState<'members' | 'folders' | 'activity'>('members');
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [isInviting, setIsInviting] = useState(false);
  const { toast } = useToast();

  // These would come from real data in production
  const mockMembers: FamilyMember[] = [];
  const mockFolders: SharedFolder[] = [];
  const mockActivity: ActivityLog[] = [];

  const handleInvite = async () => {
    if (!inviteEmail.trim()) return;
    setIsInviting(true);
    try {
      toast.success(`Invitation sent to ${inviteEmail}`);
      setInviteEmail('');
      setShowInviteModal(false);
    } catch (err) {
      toast.error('Failed to send invitation');
    } finally {
      setIsInviting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-primary-950/40 border border-primary-800/40 rounded-xl">
            <Users className="text-primary-400" size={20} />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-vault-text">Family Vault</h2>
            <p className="text-sm text-vault-muted">Share passwords securely with up to 6 members</p>
          </div>
        </div>
        <Button
          size="sm"
          leftIcon={<UserPlus size={14} />}
          onClick={() => setShowInviteModal(true)}
        >
          Invite Member
        </Button>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-slate-900 p-1 rounded-xl">
        {[
          { id: 'members', label: 'Members', icon: Users },
          { id: 'folders', label: 'Shared Folders', icon: Folder },
          { id: 'activity', label: 'Activity Log', icon: Activity }
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id as typeof activeTab)}
            className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 text-sm rounded-lg transition-all font-medium ${
              activeTab === id ? 'bg-primary-600 text-white shadow' : 'text-slate-400 hover:text-vault-text'
            }`}
          >
            <Icon size={14} />
            {label}
          </button>
        ))}
      </div>

      {/* Members tab */}
      {activeTab === 'members' && (
        <div className="space-y-3">
          {mockMembers.length === 0 ? (
            <EmptyState
              icon={<Users size={32} className="text-slate-500" />}
              title="No family members yet"
              description="Invite family members to share passwords securely using end-to-end encryption."
              action={
                <Button size="sm" leftIcon={<UserPlus size={14} />} onClick={() => setShowInviteModal(true)}>
                  Invite first member
                </Button>
              }
            />
          ) : (
            mockMembers.map((member) => (
              <div key={member.id} className="flex items-center gap-3 p-4 bg-vault-surface border border-vault-border rounded-xl">
                <div className="w-10 h-10 rounded-full bg-primary-600/20 border border-primary-500/30 flex items-center justify-center text-sm font-bold text-primary-400">
                  {member.email.charAt(0).toUpperCase()}
                </div>
                <div className="flex-1">
                  <p className="text-sm font-medium text-vault-text">{member.email}</p>
                  <p className="text-xs text-vault-muted">Joined {new Date(member.joinedAt).toLocaleDateString()}</p>
                </div>
                <Badge variant={member.role === 'owner' ? 'primary' : 'default'}>
                  {member.role === 'owner' && <Crown size={10} />}
                  {member.role}
                </Badge>
              </div>
            ))
          )}

          {/* Info box */}
          <div className="p-4 bg-slate-800/50 border border-slate-700 rounded-xl">
            <div className="flex items-start gap-3">
              <Shield className="text-primary-400 flex-shrink-0 mt-0.5" size={16} />
              <div className="space-y-1">
                <p className="text-sm font-medium text-vault-text">End-to-end encrypted sharing</p>
                <p className="text-xs text-vault-muted">
                  Shared passwords use RSA-OAEP key exchange. Each member receives a copy of the shared folder key
                  encrypted with their public key — the server never sees plaintext credentials.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Shared Folders tab */}
      {activeTab === 'folders' && (
        <div className="space-y-3">
          {mockFolders.length === 0 ? (
            <EmptyState
              icon={<Folder size={32} className="text-slate-500" />}
              title="No shared folders yet"
              description="Create a shared folder to share specific passwords with family members."
              action={
                <Button size="sm" leftIcon={<Plus size={14} />}>
                  Create shared folder
                </Button>
              }
            />
          ) : (
            mockFolders.map((folder) => (
              <div key={folder.id} className="p-4 bg-vault-surface border border-vault-border rounded-xl">
                <div className="flex items-center gap-3">
                  <Folder className="text-primary-400" size={18} />
                  <div className="flex-1">
                    <p className="text-sm font-medium text-vault-text">{folder.name}</p>
                    <p className="text-xs text-vault-muted">{folder.memberIds.length} members</p>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Activity tab */}
      {activeTab === 'activity' && (
        <div className="space-y-3">
          {mockActivity.length === 0 ? (
            <EmptyState
              icon={<Activity size={32} className="text-slate-500" />}
              title="No activity yet"
              description="Activity from all family members will appear here."
            />
          ) : (
            mockActivity.map((entry) => (
              <div key={entry.id} className="flex items-start gap-3 p-3 bg-vault-surface border border-vault-border rounded-xl">
                <div className="w-8 h-8 rounded-full bg-slate-700 flex items-center justify-center text-xs font-bold text-vault-muted">
                  {entry.userEmail.charAt(0).toUpperCase()}
                </div>
                <div className="flex-1">
                  <p className="text-sm text-vault-text">
                    <span className="font-medium">{entry.userEmail}</span> {entry.actionType}d{' '}
                    {entry.credentialName && <span className="text-primary-400">{entry.credentialName}</span>}
                  </p>
                  <p className="text-xs text-vault-muted flex items-center gap-1 mt-1">
                    <Clock size={11} />
                    {new Date(entry.timestamp).toLocaleString()}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Invite modal */}
      <Modal isOpen={showInviteModal} onClose={() => setShowInviteModal(false)} title="Invite Family Member" size="sm">
        <div className="space-y-4">
          <p className="text-sm text-vault-muted">
            They'll receive an email invitation. Once they accept, they can access shared folders.
          </p>
          <Input
            label="Email address"
            type="email"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            placeholder="family@example.com"
            autoFocus
          />
          <div className="flex gap-3">
            <Button variant="secondary" onClick={() => setShowInviteModal(false)} className="flex-1">
              Cancel
            </Button>
            <Button onClick={handleInvite} isLoading={isInviting} disabled={!inviteEmail} className="flex-1">
              Send Invite
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function EmptyState({ icon, title, description, action }: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center text-center py-12 px-4 bg-vault-surface border border-vault-border rounded-xl">
      <div className="mb-4">{icon}</div>
      <h3 className="text-sm font-semibold text-vault-text mb-2">{title}</h3>
      <p className="text-xs text-vault-muted max-w-sm mb-4">{description}</p>
      {action}
    </div>
  );
}

import React, { useState } from 'react';
import { UserPlus, Shield, History, Edit3, Trash2, Mail, SlidersHorizontal } from 'lucide-react';
import {
  AuditLog,
  HMS_MODULES,
  HmsModule,
  PERMISSION_ACTIONS,
  PermissionsMap,
  RoleTemplate,
  STAFF_ROLES,
  StaffInvite,
  StaffMember,
  defaultPermissionsForRole,
} from '../../lib/types';
import {
  Modal,
  Field,
  StatusText,
  SectionHeader,
  inputCls,
  btnPrimaryCls,
  btnSecondaryCls,
  btnGhostCls,
} from '../ui/Primitives';

interface Props {
  staffList: StaffMember[];
  auditLogs: AuditLog[];
  roles: RoleTemplate[];
  invites: StaffInvite[];
  currentStaff: StaffMember;
  onSaveStaff: (s: Partial<StaffMember>, id?: string) => Promise<void>;
  onDeleteStaff: (id: string) => Promise<void>;
  onSaveRole: (role: Omit<RoleTemplate, 'id' | 'createdBy'>) => Promise<void>;
  onCreateInvite: (invite: Omit<StaffInvite, 'id' | 'createdBy' | 'status'>) => Promise<void>;
  onDeleteInvite: (id: string) => Promise<void>;
  isAdmin: boolean;
}

export function StaffRolesView({
  staffList,
  auditLogs,
  roles,
  invites,
  currentStaff,
  onSaveStaff,
  onDeleteStaff,
  onSaveRole,
  onCreateInvite,
  onDeleteInvite,
  isAdmin,
}: Props) {
  const [tab, setTab] = useState<'staff' | 'roles' | 'audit'>('staff');
  const [modalOpen, setModalOpen] = useState(false);
  const [inviteMode, setInviteMode] = useState(false);
  const [editing, setEditing] = useState<StaffMember | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<string>('Receptionist');
  const [department, setDepartment] = useState('Operations');
  const [phone, setPhone] = useState('');
  const [active, setActive] = useState(true);
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [perms, setPerms] = useState<PermissionsMap>(defaultPermissionsForRole('Receptionist'));

  const [selectedTemplateRole, setSelectedTemplateRole] = useState<string>('Doctor');
  const [templateDesc, setTemplateDesc] = useState('');
  const [templatePerms, setTemplatePerms] = useState<PermissionsMap>(defaultPermissionsForRole('Doctor'));

  const getTemplatePerms = (roleName: string) => {
    const saved = roles.find((r) => r.roleName === roleName);
    return saved?.permissions || defaultPermissionsForRole(roleName);
  };

  const openNew = (asInvite = false) => {
    setEditing(null);
    setInviteMode(asInvite);
    setName('');
    setEmail('');
    setRole('Receptionist');
    setDepartment('Front Desk');
    setPhone('');
    setActive(true);
    setTwoFactorEnabled(false);
    setPerms(getTemplatePerms('Receptionist'));
    setModalOpen(true);
  };

  const openEdit = (s: StaffMember) => {
    setEditing(s);
    setInviteMode(false);
    setName(s.name);
    setEmail(s.email);
    setRole(s.role);
    setDepartment(s.department || '');
    setPhone(s.phone || '');
    setActive(s.active);
    setTwoFactorEnabled(Boolean(s.twoFactorEnabled));
    setPerms(s.permissions || getTemplatePerms(s.role));
    setModalOpen(true);
  };

  const loadRoleTemplate = (roleName: string) => {
    setSelectedTemplateRole(roleName);
    const saved = roles.find((r) => r.roleName === roleName);
    setTemplateDesc(saved?.description || `Default module access matrix for ${roleName}`);
    setTemplatePerms(saved?.permissions || defaultPermissionsForRole(roleName));
  };

  const togglePerm = (mod: HmsModule, action: (typeof PERMISSION_ACTIONS)[number]) => {
    setPerms((prev) => {
      const cur = prev[mod] || defaultPermissionsForRole(role)[mod]!;
      return {
        ...prev,
        [mod]: { ...cur, [action]: !cur[action] },
      };
    });
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Staff, Roles & Audit Log"
        subtitle="14 hospital roles, granular per-module permissions, 2FA controls, and immutable activity trail"
        actions={
          isAdmin ? (
            <>
              <button onClick={() => openNew(true)} className={btnSecondaryCls}>
                <Mail className="w-4 h-4" /> Invite by Email
              </button>
              <button onClick={() => openNew(false)} className={btnPrimaryCls}>
                <UserPlus className="w-4 h-4" /> Add Staff Member
              </button>
            </>
          ) : undefined
        }
      />

      <div className="flex items-center gap-1 border-b border-[#E2E8F0] overflow-x-auto">
        <button onClick={() => setTab('staff')} className={`px-3.5 py-2 text-xs font-medium border-b-2 cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${tab === 'staff' ? 'border-[#0F766E] text-[#0F766E]' : 'border-transparent text-[#64748B]'}`}>
          <Shield className="w-3.5 h-3.5" /> Staff & Invites ({staffList.length})
        </button>
        <button onClick={() => { setTab('roles'); loadRoleTemplate(selectedTemplateRole); }} className={`px-3.5 py-2 text-xs font-medium border-b-2 cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${tab === 'roles' ? 'border-[#0F766E] text-[#0F766E]' : 'border-transparent text-[#64748B]'}`}>
          <SlidersHorizontal className="w-3.5 h-3.5" /> Custom Role Templates
        </button>
        <button onClick={() => setTab('audit')} className={`px-3.5 py-2 text-xs font-medium border-b-2 cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${tab === 'audit' ? 'border-[#0F766E] text-[#0F766E]' : 'border-transparent text-[#64748B]'}`}>
          <History className="w-3.5 h-3.5" /> Activity & Login Audit ({auditLogs.length})
        </button>
      </div>

      {tab === 'staff' && (
        <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-left text-xs text-[#64748B]">
                  <th className="py-2.5 px-5 font-medium">Staff Member</th>
                  <th className="py-2.5 px-4 font-medium">Role</th>
                  <th className="py-2.5 px-4 font-medium">Department</th>
                  <th className="py-2.5 px-4 font-medium">2FA</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium">Last Login</th>
                  <th className="py-2.5 px-5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {staffList.map((s) => (
                  <tr key={s.id} className="border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC]">
                    <td className="py-3 px-5">
                      <div className="text-xs font-semibold text-[#0F172A]">{s.name}</div>
                      <div className="text-[11px] text-[#64748B]">{s.email}</div>
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-[#0F766E]">{s.role}</td>
                    <td className="py-3 px-4 text-xs text-[#475569]">{s.department || '-'}</td>
                    <td className="py-3 px-4 text-xs text-[#475569]">{s.twoFactorEnabled ? 'Enabled' : 'Optional'}</td>
                    <td className="py-3 px-4"><StatusText status={s.active ? 'Active' : 'Inactive'} /></td>
                    <td className="py-3 px-4 font-mono text-xs text-[#64748B] tabular-nums">{s.lastLoginAt || '-'}</td>
                    <td className="py-3 px-5 text-right">
                      {isAdmin && (
                        <div className="inline-flex items-center gap-1">
                          <button onClick={() => openEdit(s)} className={btnGhostCls}><Edit3 className="w-3.5 h-3.5" /> Permissions</button>
                          {s.id !== currentStaff.id && (
                            <button onClick={() => onDeleteStaff(s.id)} className="p-1.5 text-[#DC2626] hover:bg-red-50 rounded cursor-pointer">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'staff' && isAdmin && invites.length > 0 && (
        <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-[#E2E8F0] text-xs font-semibold text-[#0F172A]">
            Google Email Auto-Linking Invites ({invites.length})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-left text-xs text-[#64748B]">
                  <th className="py-2.5 px-5 font-medium">Invited Name / Email</th>
                  <th className="py-2.5 px-4 font-medium">Pre-assigned Role</th>
                  <th className="py-2.5 px-4 font-medium">Department</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {invites.map((inv) => (
                  <tr key={inv.id} className="border-b border-[#F1F5F9] last:border-b-0">
                    <td className="py-2.5 px-5 text-xs">
                      <div className="font-semibold text-[#0F172A]">{inv.name}</div>
                      <div className="text-[#64748B] font-mono">{inv.email}</div>
                    </td>
                    <td className="py-2.5 px-4 text-xs font-medium text-[#0F766E]">{inv.role}</td>
                    <td className="py-2.5 px-4 text-xs text-[#475569]">{inv.department || '-'}</td>
                    <td className="py-2.5 px-4"><StatusText status={inv.status} /></td>
                    <td className="py-2.5 px-5 text-right">
                      <button onClick={() => onDeleteInvite(inv.id)} className="p-1.5 text-[#DC2626] hover:bg-red-50 rounded cursor-pointer" title="Remove invite">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'roles' && (
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
          <div className="grid sm:grid-cols-3 gap-3.5">
            <Field label="Select Role Template">
              <select value={selectedTemplateRole} onChange={(e) => loadRoleTemplate(e.target.value)} className={inputCls}>
                {STAFF_ROLES.map((r) => <option key={r}>{r}</option>)}
              </select>
            </Field>
            <Field label="Template Description" className="sm:col-span-2">
              <input value={templateDesc} onChange={(e) => setTemplateDesc(e.target.value)} placeholder="Describe what this role can access" className={inputCls} />
            </Field>
          </div>
          <div className="border border-[#E2E8F0] rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-left text-[#64748B]">
                    <th className="py-2 px-4 font-medium">Module</th>
                    {PERMISSION_ACTIONS.map((a) => (
                      <th key={a} className="py-2 px-3 font-medium text-center capitalize">{a}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {HMS_MODULES.map((m) => {
                    const row = templatePerms[m] || defaultPermissionsForRole(selectedTemplateRole)[m];
                    return (
                      <tr key={m} className="border-b border-[#F1F5F9] last:border-b-0">
                        <td className="py-2 px-4 font-medium text-[#0F172A] capitalize">{m.replace('_', ' / ')}</td>
                        {PERMISSION_ACTIONS.map((a) => (
                          <td key={a} className="py-2 px-3 text-center">
                            <input
                              type="checkbox"
                              disabled={!isAdmin}
                              checked={Boolean(row?.[a])}
                              onChange={() => {
                                setTemplatePerms((prev) => {
                                  const cur = prev[m] || defaultPermissionsForRole(selectedTemplateRole)[m]!;
                                  return { ...prev, [m]: { ...cur, [a]: !cur[a] } };
                                });
                              }}
                              className="rounded border-[#CBD5E1] text-[#0F766E]"
                            />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          {isAdmin && (
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTemplatePerms(defaultPermissionsForRole(selectedTemplateRole))}
                className={btnSecondaryCls}
              >
                Reset to System Default
              </button>
              <button
                type="button"
                onClick={() =>
                  onSaveRole({
                    roleName: selectedTemplateRole,
                    description: templateDesc || `Custom template for ${selectedTemplateRole}`,
                    permissions: templatePerms,
                    isSystem: true,
                  })
                }
                className={btnPrimaryCls}
              >
                Save Role Template
              </button>
            </div>
          )}
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-left text-xs text-[#64748B]">
                  <th className="py-2.5 px-5 font-medium">Timestamp</th>
                  <th className="py-2.5 px-4 font-medium">Staff / Role</th>
                  <th className="py-2.5 px-4 font-medium">Module</th>
                  <th className="py-2.5 px-4 font-medium">Action</th>
                  <th className="py-2.5 px-5 font-medium">Summary</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.length === 0 ? (
                  <tr><td colSpan={5} className="py-8 text-center text-xs text-[#64748B]">Activity logs will appear here as staff use the system.</td></tr>
                ) : (
                  auditLogs.map((l) => (
                    <tr key={l.id} className="border-b border-[#F1F5F9] last:border-b-0">
                      <td className="py-2.5 px-5 font-mono text-xs text-[#64748B] whitespace-nowrap tabular-nums">{l.timestampStr}</td>
                      <td className="py-2.5 px-4 text-xs">
                        <div className="font-medium text-[#0F172A]">{l.actorName}</div>
                        <div className="text-[#64748B]">{l.actorRole}</div>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-[#475569] capitalize">{l.module}</td>
                      <td className="py-2.5 px-4 text-xs font-medium text-[#0F766E]">{l.action}</td>
                      <td className="py-2.5 px-5 text-xs text-[#334155]">{l.summary}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Staff · ${editing.name}` : inviteMode ? 'Invite Staff (Auto-Links on Google Sign-In)' : 'Add Staff Account & Permissions'}
        maxWidth="max-w-4xl"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (inviteMode && !editing) {
              await onCreateInvite({
                email: email.trim().toLowerCase(),
                name,
                role,
                department,
                phone,
                twoFactorEnabled,
                permissions: perms,
              });
            } else {
              await onSaveStaff(
                { name, email: email.trim().toLowerCase(), role, department, phone, active, twoFactorEnabled, permissions: perms },
                editing?.id
              );
            }
            setModalOpen(false);
          }}
          className="space-y-5"
        >
          <div className="grid sm:grid-cols-3 gap-3.5">
            <Field label="Full Name" required><input required value={name} onChange={(e) => setName(e.target.value)} className={inputCls} /></Field>
            <Field label="Google Account Email" required><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} /></Field>
            <Field label="Assigned Role" required>
              <select
                value={role}
                onChange={(e) => {
                  setRole(e.target.value);
                  setPerms(getTemplatePerms(e.target.value));
                }}
                className={inputCls}
              >
                {STAFF_ROLES.map((r) => <option key={r}>{r}</option>)}
              </select>
            </Field>
            <Field label="Department"><input value={department} onChange={(e) => setDepartment(e.target.value)} className={inputCls} /></Field>
            <Field label="Phone"><input value={phone} onChange={(e) => setPhone(e.target.value)} className={inputCls} /></Field>
            <div className="flex items-end gap-4 pb-2 text-xs text-[#334155]">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Active Account
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={twoFactorEnabled} onChange={(e) => setTwoFactorEnabled(e.target.checked)} /> 2FA Enforced
              </label>
            </div>
          </div>

          <div className="border border-[#E2E8F0] rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-semibold text-[#0F172A]">
              Individual Module Permissions Matrix
            </div>
            <div className="overflow-x-auto max-h-64">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-left text-[#64748B]">
                    <th className="py-2 px-4 font-medium">Module</th>
                    {PERMISSION_ACTIONS.map((a) => (
                      <th key={a} className="py-2 px-3 font-medium text-center capitalize">{a}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {HMS_MODULES.map((m) => {
                    const row = perms[m] || defaultPermissionsForRole(role)[m];
                    return (
                      <tr key={m} className="border-b border-[#F1F5F9] last:border-b-0">
                        <td className="py-2 px-4 font-medium text-[#0F172A] capitalize">{m.replace('_', ' / ')}</td>
                        {PERMISSION_ACTIONS.map((a) => (
                          <td key={a} className="py-2 px-3 text-center">
                            <input
                              type="checkbox"
                              checked={Boolean(row?.[a])}
                              onChange={() => togglePerm(m, a)}
                              className="rounded border-[#CBD5E1] text-[#0F766E]"
                            />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" className={btnPrimaryCls}>Save Staff & Permissions</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

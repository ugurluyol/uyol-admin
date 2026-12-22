import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Filter,
  KeyRound,
  Mail,
  Plus,
  Settings,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { extractMailError, headlessMailApi } from '../../api/headlessMail.api';
import type {
  AccessibleMailbox,
  HeadlessFolder,
  HeadlessLabel,
  MailAppPassword,
  MailClientConfig,
  MailFilterRule,
  MailboxMember,
} from '../../types/headlessMail';

interface MailSettingsModalProps {
  isOpen: boolean;
  accessibleMailbox: AccessibleMailbox | null;
  folders: HeadlessFolder[];
  labels: HeadlessLabel[];
  clientConfig?: MailClientConfig | null;
  onClose: () => void;
  onUpdated: () => void;
}

type TabKey = 'general' | 'members' | 'filters' | 'app-passwords';

export const MailSettingsModal: React.FC<MailSettingsModalProps> = ({
  isOpen,
  accessibleMailbox,
  folders,
  labels,
  clientConfig,
  onClose,
  onUpdated,
}) => {
  const { toast } = useToast();
  const [tab, setTab] = useState<TabKey>('general');

  const mailbox = accessibleMailbox?.mailbox;
  const canManage = Boolean(accessibleMailbox?.access.can_manage);

  // General settings
  const [displayName, setDisplayName] = useState('');
  const [signatureText, setSignatureText] = useState('');
  const [autoReplyEnabled, setAutoReplyEnabled] = useState(false);
  const [autoReplySubject, setAutoReplySubject] = useState('');
  const [autoReplyBody, setAutoReplyBody] = useState('');
  const [forwardTo, setForwardTo] = useState('');
  const [forwardKeepCopy, setForwardKeepCopy] = useState(true);
  const [savingGeneral, setSavingGeneral] = useState(false);

  // Members
  const [members, setMembers] = useState<MailboxMember[]>([]);
  const [memberEmail, setMemberEmail] = useState('');
  const [permRead, setPermRead] = useState(true);
  const [permSendAs, setPermSendAs] = useState(false);
  const [permSendBehalf, setPermSendBehalf] = useState(true);
  const [permManage, setPermManage] = useState(false);
  const [addingMember, setAddingMember] = useState(false);

  // Filter Rules
  const [filters, setFilters] = useState<MailFilterRule[]>([]);
  const [ruleName, setRuleName] = useState('');
  const [condField, setCondField] = useState('from');
  const [condOp, setCondOp] = useState('contains');
  const [condVal, setCondVal] = useState('');
  const [actType, setActType] = useState<'move_to_folder' | 'add_label' | 'mark_read' | 'star' | 'forward' | 'discard'>('move_to_folder');
  const [actVal, setActVal] = useState('');
  const [creatingRule, setCreatingRule] = useState(false);

  // App Passwords
  const [appPasswords, setAppPasswords] = useState<MailAppPassword[]>([]);
  const [apName, setApName] = useState('');
  const [apDays, setApDays] = useState('365');
  const [creatingAp, setCreatingAp] = useState(false);
  const [revealedAp, setRevealedAp] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !mailbox) return;
    setDisplayName(mailbox.display_name || '');
    setSignatureText(mailbox.signature_text || '');
    setAutoReplyEnabled(Boolean(mailbox.auto_reply_enabled));
    setAutoReplySubject(mailbox.auto_reply_subject || '');
    setAutoReplyBody(mailbox.auto_reply_body || '');
    setForwardTo((mailbox.forward_to || []).join(', '));
    setForwardKeepCopy(mailbox.forward_keep_copy ?? true);
  }, [isOpen, mailbox]);

  const loadSubData = useCallback(async () => {
    if (!isOpen || !mailbox) return;
    const [memRes, fltRes, apRes] = await Promise.allSettled([
      canManage ? headlessMailApi.listMailboxMembers(mailbox.id) : Promise.resolve([]),
      headlessMailApi.listFilters(mailbox.id),
      headlessMailApi.listAppPasswords(),
    ]);
    if (memRes.status === 'fulfilled') setMembers(memRes.value);
    if (fltRes.status === 'fulfilled') setFilters(fltRes.value);
    if (apRes.status === 'fulfilled') setAppPasswords(apRes.value);
  }, [isOpen, mailbox, canManage]);

  useEffect(() => {
    void loadSubData();
  }, [loadSubData]);

  if (!isOpen || !mailbox) return null;

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGeneral(true);
    try {
      const fwdList = forwardTo
        .split(/[,;]+/)
        .map((x) => x.trim())
        .filter((x) => x.includes('@'));
      await headlessMailApi.updateMailboxSettings(mailbox.id, {
        display_name: displayName.trim() || mailbox.display_name,
        signature_text: signatureText,
        signature_html: signatureText ? `<p>${signatureText.replace(/\n/g, '<br/>')}</p>` : '',
        auto_reply_enabled: autoReplyEnabled,
        auto_reply_subject: autoReplySubject.trim() || null,
        auto_reply_body: autoReplyBody.trim() || null,
        forward_to: fwdList,
        forward_keep_copy: forwardKeepCopy,
      });
      toast('success', 'Poçt qutusu tənzimləmələri yadda saxlandı');
      onUpdated();
    } catch (err) {
      toast('error', extractMailError(err));
    } finally {
      setSavingGeneral(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberEmail.trim()) return;
    setAddingMember(true);
    try {
      await headlessMailApi.grantMailboxAccess(mailbox.id, {
        account_email: memberEmail.trim().toLowerCase(),
        can_read: permRead,
        can_send_as: permSendAs,
        can_send_on_behalf: permSendBehalf,
        can_manage: permManage,
      });
      setMemberEmail('');
      toast('success', 'Paylaşılan poçt icazəsi verildi');
      await loadSubData();
    } catch (err) {
      toast('error', extractMailError(err));
    } finally {
      setAddingMember(false);
    }
  };

  const handleRemoveMember = async (accessId: string) => {
    try {
      await headlessMailApi.revokeMailboxAccess(mailbox.id, accessId);
      toast('success', 'İcazə ləğv edildi');
      await loadSubData();
    } catch (err) {
      toast('error', extractMailError(err));
    }
  };

  const handleCreateFilter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleName.trim() || !condVal.trim()) {
      toast('error', 'Qayda adı və şərt dəyəri mütləqdir');
      return;
    }
    setCreatingRule(true);
    try {
      await headlessMailApi.createFilter({
        mailbox_id: mailbox.id,
        name: ruleName.trim(),
        priority: 100,
        is_active: true,
        match_all: true,
        conditions: [{ field: condField, operator: condOp, value: condVal.trim() }],
        actions: [{ type: actType, value: actVal.trim() || null }],
        stop_processing: false,
      });
      setRuleName('');
      setCondVal('');
      setActVal('');
      toast('success', 'Filtr qaydası yaradıldı');
      await loadSubData();
    } catch (err) {
      toast('error', extractMailError(err));
    } finally {
      setCreatingRule(false);
    }
  };

  const handleToggleFilter = async (rule: MailFilterRule) => {
    try {
      await headlessMailApi.updateFilter(rule.id, { is_active: !rule.is_active }, mailbox.id);
      await loadSubData();
    } catch (err) {
      toast('error', extractMailError(err));
    }
  };

  const handleDeleteFilter = async (ruleId: string) => {
    try {
      await headlessMailApi.deleteFilter(ruleId, mailbox.id);
      toast('success', 'Filtr silindi');
      await loadSubData();
    } catch (err) {
      toast('error', extractMailError(err));
    }
  };

  const handleCreateAppPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apName.trim()) {
      toast('error', 'Cihaz adını daxil edin (məs: Apple Mail — MacBook)');
      return;
    }
    setCreatingAp(true);
    try {
      const res = await headlessMailApi.createAppPassword({
        name: apName.trim(),
        scopes: ['imap', 'smtp'],
        expires_in_days: Number(apDays) || 365,
      });
      if (res.password) setRevealedAp(res.password);
      setApName('');
      toast('success', 'Yeni cihaz şifrəsi yaradıldı! Yalnız 1 dəfə göstərilir.');
      await loadSubData();
    } catch (err) {
      toast('error', extractMailError(err));
    } finally {
      setCreatingAp(false);
    }
  };

  const handleRevokeAppPassword = async (id: string) => {
    try {
      await headlessMailApi.revokeAppPassword(id);
      toast('success', 'Cihaz şifrəsi ləğv edildi');
      await loadSubData();
    } catch (err) {
      toast('error', extractMailError(err));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1E1E]/60 backdrop-blur-xs p-3 sm:p-4">
      <div className="w-full max-w-3xl bg-[#FCFCFC] dark:bg-[#262626] rounded-2xl shadow-2xl border border-[#E6E6E6] dark:border-[#333333] overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 bg-[#1E1E1E] text-white flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold flex items-center gap-2">
              <Settings className="h-4 w-4 text-[#DDF32C]" />
              Poçt Qutusu Tənzimləmələri — {mailbox.address}
            </h3>
            <p className="text-xs text-[#CCCCCC] mt-0.5">
              İmza, avto-cavab, yönləndirmə, paylaşılan giriş, filtrlər və IMAP/SMTP cihaz şifrələri
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[8px] text-[#CCCCCC] hover:text-white hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tab Strip */}
        <div className="px-5 py-2.5 bg-[#F2F2F7] dark:bg-[#1E1E1E] border-b border-[#E6E6E6] dark:border-[#333333] flex flex-wrap gap-1.5">
          {[
            { key: 'general' as TabKey, label: 'İmza & Avto-cavab', icon: Mail },
            { key: 'members' as TabKey, label: `Paylaşılan Giriş (${members.length})`, icon: Users },
            { key: 'filters' as TabKey, label: `Filtr Qaydaları (${filters.length})`, icon: Filter },
            { key: 'app-passwords' as TabKey, label: 'Cihaz Şifrələri (IMAP/SMTP)', icon: KeyRound },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-semibold transition-colors ${
                tab === item.key
                  ? 'bg-[#DDF32C] text-[#1E1E1E]'
                  : 'text-[#3A3A3A] dark:text-[#CCCCCC] hover:bg-[#E6E6E6] dark:hover:bg-[#333333]'
              }`}
            >
              <item.icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          ))}
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-5">
          {/* TAB 1: General */}
          {tab === 'general' && (
            <form onSubmit={handleSaveGeneral} className="space-y-4">
              <Input
                label="Görünən Ad (Display Name)"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                disabled={!canManage}
              />

              <div>
                <label className="block text-xs font-medium text-[#3A3A3A] dark:text-[#CCCCCC] mb-1.5">
                  E-poçt İmzası (Signature)
                </label>
                <textarea
                  rows={3}
                  value={signatureText}
                  onChange={(e) => setSignatureText(e.target.value)}
                  disabled={!canManage}
                  placeholder="Hörmətlə,&#10;U-Yol Komandası"
                  className="w-full p-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
                />
              </div>

              <div className="p-4 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] space-y-3">
                <label className="inline-flex items-center gap-2 text-sm font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoReplyEnabled}
                    onChange={(e) => setAutoReplyEnabled(e.target.checked)}
                    disabled={!canManage}
                  />
                  Avtomatik Cavab (Out of Office / Auto-Reply)
                </label>
                {autoReplyEnabled && (
                  <div className="space-y-2.5">
                    <Input
                      label="Avto-cavab mövzusu"
                      placeholder="Hazırda ofisdə deyiləm"
                      value={autoReplySubject}
                      onChange={(e) => setAutoReplySubject(e.target.value)}
                      disabled={!canManage}
                    />
                    <textarea
                      rows={3}
                      value={autoReplyBody}
                      onChange={(e) => setAutoReplyBody(e.target.value)}
                      disabled={!canManage}
                      placeholder="Avtomatik cavab mətni..."
                      className="w-full p-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
                    />
                  </div>
                )}
              </div>

              <div className="p-4 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] space-y-2.5">
                <Input
                  label="Yönləndirmə (Forward To — vergüllə ayrılmış ünvanlar)"
                  placeholder="backup@uyol.app, manager@uyol.app"
                  value={forwardTo}
                  onChange={(e) => setForwardTo(e.target.value)}
                  disabled={!canManage}
                />
                <label className="inline-flex items-center gap-2 text-xs text-[#666666] dark:text-[#B5B5B5] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={forwardKeepCopy}
                    onChange={(e) => setForwardKeepCopy(e.target.checked)}
                    disabled={!canManage}
                  />
                  Yönləndirilmiş məktubun surətini bu qutuda saxla
                </label>
              </div>

              {canManage ? (
                <div className="flex justify-end">
                  <Button type="submit" variant="primary" size="sm" isLoading={savingGeneral}>
                    <Check className="h-4 w-4 mr-1" />
                    Yadda Saxla
                  </Button>
                </div>
              ) : (
                <p className="text-xs text-[#737373]">
                  Bu poçt qutusunun tənzimləmələrini dəyişmək üçün `can_manage` icazəsi lazımdır.
                </p>
              )}
            </form>
          )}

          {/* TAB 2: Shared Members */}
          {tab === 'members' && (
            <div className="space-y-4">
              {canManage && (
                <form
                  onSubmit={handleAddMember}
                  className="p-4 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] space-y-3"
                >
                  <p className="text-xs font-semibold">accounts.uyol.app istifadəçisinə icazə ver</p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="flex-1">
                      <Input
                        placeholder="emekdas@uyol.app"
                        type="email"
                        value={memberEmail}
                        onChange={(e) => setMemberEmail(e.target.value)}
                        required
                      />
                    </div>
                    <Button type="submit" variant="primary" size="sm" isLoading={addingMember}>
                      <Plus className="h-4 w-4 mr-1" />
                      Əlavə Et
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-3 text-xs">
                    <label className="inline-flex items-center gap-1.5">
                      <input type="checkbox" checked={permRead} onChange={(e) => setPermRead(e.target.checked)} />
                      Oxumaq (`can_read`)
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input type="checkbox" checked={permSendAs} onChange={(e) => setPermSendAs(e.target.checked)} />
                      Adından göndər (`can_send_as`)
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input type="checkbox" checked={permSendBehalf} onChange={(e) => setPermSendBehalf(e.target.checked)} />
                      On-behalf göndər
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input type="checkbox" checked={permManage} onChange={(e) => setPermManage(e.target.checked)} />
                      İdarə et (`can_manage`)
                    </label>
                  </div>
                </form>
              )}

              <div className="space-y-2">
                {members.map((m) => (
                  <div
                    key={m.id}
                    className="p-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#333333] dark:text-[#F2F2F2]">
                        {m.account_email || m.account_link_id}
                      </p>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {m.can_read && <Badge variant="slate">Oxu</Badge>}
                        {m.can_send_as && <Badge variant="brand">Send As</Badge>}
                        {m.can_send_on_behalf && <Badge variant="info">On Behalf</Badge>}
                        {m.can_manage && <Badge variant="success">Manage</Badge>}
                      </div>
                    </div>
                    {canManage && (
                      <Button size="sm" variant="danger" onClick={() => handleRemoveMember(m.id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                ))}
                {members.length === 0 && (
                  <p className="text-xs text-[#737373] text-center py-6">
                    Paylaşılan üzv yoxdur.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: Filter Rules */}
          {tab === 'filters' && (
            <div className="space-y-4">
              {canManage && (
                <form
                  onSubmit={handleCreateFilter}
                  className="p-4 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] space-y-3"
                >
                  <p className="text-xs font-semibold">Yeni Avtomatik Filtr Qaydası</p>
                  <Input
                    label="Qayda adı *"
                    placeholder="məs: Fakturaları Arxivlə"
                    value={ruleName}
                    onChange={(e) => setRuleName(e.target.value)}
                    required
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      value={condField}
                      onChange={(e) => setCondField(e.target.value)}
                      className="h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs"
                    >
                      <option value="from">Göndərən (from)</option>
                      <option value="to">Alıcı (to)</option>
                      <option value="subject">Mövzu (subject)</option>
                      <option value="body">Mətn (body)</option>
                    </select>
                    <select
                      value={condOp}
                      onChange={(e) => setCondOp(e.target.value)}
                      className="h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs"
                    >
                      <option value="contains">ehtiva edir</option>
                      <option value="equals">bərabərdir</option>
                      <option value="startswith">ilə başlayır</option>
                      <option value="endswith">ilə bitir</option>
                    </select>
                    <input
                      type="text"
                      placeholder="Dəyər (məs: invoice)"
                      value={condVal}
                      onChange={(e) => setCondVal(e.target.value)}
                      className="h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      value={actType}
                      onChange={(e) => setActType(e.target.value as typeof actType)}
                      className="h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs"
                    >
                      <option value="move_to_folder">Qovluğa köçür</option>
                      <option value="add_label">Etiket əlavə et</option>
                      <option value="mark_read">Oxunmuş işarələ</option>
                      <option value="star">Ulduzla</option>
                      <option value="forward">Yönləndir</option>
                      <option value="discard">Ləğv et (sil)</option>
                    </select>
                    {actType === 'move_to_folder' ? (
                      <select
                        value={actVal}
                        onChange={(e) => setActVal(e.target.value)}
                        className="h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs"
                      >
                        <option value="">Qovluq seç...</option>
                        {folders.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                          </option>
                        ))}
                      </select>
                    ) : actType === 'add_label' ? (
                      <select
                        value={actVal}
                        onChange={(e) => setActVal(e.target.value)}
                        className="h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs"
                      >
                        <option value="">Etiket seç...</option>
                        {labels.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.name}
                          </option>
                        ))}
                      </select>
                    ) : actType === 'forward' ? (
                      <input
                        type="email"
                        placeholder="hədəf@uyol.app"
                        value={actVal}
                        onChange={(e) => setActVal(e.target.value)}
                        className="h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs"
                      />
                    ) : (
                      <div className="h-10 px-3 flex items-center text-xs text-[#8C8C8C]">
                        Əlavə dəyər tələb olunmur
                      </div>
                    )}
                    <Button type="submit" variant="primary" size="sm" isLoading={creatingRule}>
                      <Plus className="h-4 w-4 mr-1" />
                      Qayda Yarat
                    </Button>
                  </div>
                </form>
              )}

              <div className="space-y-2">
                {filters.map((rule) => (
                  <div
                    key={rule.id}
                    className="p-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[#333333] dark:text-[#F2F2F2]">
                          {rule.name}
                        </span>
                        <Badge variant={rule.is_active ? 'success' : 'slate'}>
                          {rule.is_active ? 'Aktiv' : 'Deaktiv'}
                        </Badge>
                      </div>
                      <p className="text-[#737373] font-mono">
                        {rule.conditions.map((c) => `${c.field} ${c.operator} "${c.value}"`).join(' AND ')} →{' '}
                        {rule.actions.map((a) => a.type).join(', ')}
                      </p>
                    </div>
                    {canManage && (
                      <div className="flex items-center gap-1.5">
                        <Button size="sm" variant="secondary" onClick={() => handleToggleFilter(rule)}>
                          {rule.is_active ? 'Söndür' : 'Yandır'}
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => handleDeleteFilter(rule.id)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
                {filters.length === 0 && (
                  <p className="text-xs text-[#737373] text-center py-6">Filtr qaydası yoxdur.</p>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: App Passwords & IMAP/SMTP Client Config */}
          {tab === 'app-passwords' && (
            <div className="space-y-4">
              {/* IMAP / SMTP connection guide */}
              <div className="p-4 rounded-[10px] bg-[#1E1E1E] text-white text-xs space-y-2">
                <p className="font-semibold text-[#DDF32C]">
                  Outlook / Apple Mail / Thunderbird Qoşulma Parametrləri
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[11px]">
                  <div className="p-2.5 rounded bg-white/10">
                    <p className="text-[#DDF32C]">IMAPS / IMAP</p>
                    <p>Host: {clientConfig?.imap?.host || 'mail.uyol.app'}</p>
                    <p>TLS: {clientConfig?.imap?.tls_port || 993} · STARTTLS: {clientConfig?.imap?.starttls_port || 143}</p>
                  </div>
                  <div className="p-2.5 rounded bg-white/10">
                    <p className="text-[#DDF32C]">SMTPS / Submission</p>
                    <p>Host: {clientConfig?.smtp?.host || 'mail.uyol.app'}</p>
                    <p>STARTTLS: {clientConfig?.smtp?.submission_starttls_port || 587} · SSL: {clientConfig?.smtp?.submission_tls_port || 465}</p>
                  </div>
                </div>
              </div>

              {revealedAp && (
                <div className="p-3.5 rounded-[10px] bg-[#1E1E1E] text-white border border-[#DDF32C] space-y-2">
                  <p className="text-xs font-semibold text-[#DDF32C]">
                    Yeni Cihaz Şifrəniz (yalnız 1 dəfə göstərilir — indi kopyalayın):
                  </p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 px-3 py-1.5 rounded bg-[#2C2C2C] text-xs font-mono">
                      {revealedAp}
                    </code>
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        navigator.clipboard.writeText(revealedAp);
                        toast('success', 'Cihaz şifrəsi kopyalandı');
                      }}
                    >
                      <Copy className="h-3.5 w-3.5 mr-1" />
                      Kopyala
                    </Button>
                  </div>
                </div>
              )}

              <form onSubmit={handleCreateAppPassword} className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                <Input
                  label="Cihaz adı *"
                  placeholder="məs: Apple Mail — iPhone"
                  value={apName}
                  onChange={(e) => setApName(e.target.value)}
                  required
                />
                <Input
                  label="Müddət (gün)"
                  type="number"
                  min={1}
                  max={3650}
                  value={apDays}
                  onChange={(e) => setApDays(e.target.value)}
                />
                <Button type="submit" variant="primary" size="sm" isLoading={creatingAp}>
                  <KeyRound className="h-4 w-4 mr-1" />
                  Şifrə Yarat
                </Button>
              </form>

              <div className="space-y-2">
                {appPasswords.map((ap) => (
                  <div
                    key={ap.id}
                    className="p-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#333333] dark:text-[#F2F2F2]">
                        {ap.name}{' '}
                        <span className="font-mono text-[#737373]">({ap.key_prefix}...)</span>
                      </p>
                      <p className="text-[11px] text-[#737373]">
                        Scopes: {ap.scopes.join(', ')}
                      </p>
                    </div>
                    {!ap.is_revoked && (
                      <Button size="sm" variant="danger" onClick={() => handleRevokeAppPassword(ap.id)}>
                        <Trash2 className="h-3.5 w-3.5 mr-1" />
                        Ləğv et
                      </Button>
                    )}
                  </div>
                ))}
                {appPasswords.length === 0 && (
                  <p className="text-xs text-[#737373] text-center py-4">
                    Hələ cihaz şifrəsi yaradılmayıb (MFA aktiv hesabların Outlook/Apple Mail qoşulması üçün).
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default MailSettingsModal;

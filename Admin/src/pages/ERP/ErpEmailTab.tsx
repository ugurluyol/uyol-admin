import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mail, Plus, RefreshCw, Settings } from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { extractMailError, headlessMailApi } from '../../api/headlessMail.api';
import type { HeadlessMailbox, MailAlias } from '../../types/headlessMail';

interface ErpEmailTabProps {
  mailboxes: HeadlessMailbox[];
  aliases: MailAlias[];
  onRefresh: () => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export const ErpEmailTab: React.FC<ErpEmailTabProps> = ({
  mailboxes,
  aliases,
  onRefresh,
}) => {
  const { toast } = useToast();
  const navigate = useNavigate();

  const [address, setAddress] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [mbType, setMbType] = useState<'shared' | 'personal'>('shared');
  const [creating, setCreating] = useState(false);

  const handleCreateMailbox = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!address.trim()) return;
    setCreating(true);
    try {
      await headlessMailApi.createAdminMailbox({
        address: address.trim().toLowerCase(),
        mailbox_type: mbType,
        display_name: displayName.trim() || address.trim(),
        quota_mb: 5120,
      });
      setAddress('');
      setDisplayName('');
      toast('success', 'Poçt qutusu mail.uyol.app üzərində yaradıldı');
      await onRefresh();
    } catch (err) {
      toast('error', extractMailError(err));
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold flex items-center gap-2">
              <Mail className="h-4 w-4" />
              ERP Şirkət Poçt Qutuları (mail.uyol.app)
            </h3>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
              Vahid <code>accounts.uyol.app</code> hesabı ilə işləyən şəxsi və paylaşılan poçt qutuları
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => navigate('/mail/accounts')}>
              <Settings className="h-3.5 w-3.5 mr-1" />
              Tam Mail İdarəetməsi
            </Button>
            <Button size="sm" variant="secondary" onClick={onRefresh}>
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        <form onSubmit={handleCreateMailbox} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <Input
            label="Poçt ünvanı *"
            placeholder="info@uyol.app"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            required
          />
          <Input
            label="Görünən ad"
            placeholder="Şirkət Poçtu"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
          <div>
            <label className="block text-xs font-medium mb-1.5">Növ</label>
            <select
              value={mbType}
              onChange={(e) => setMbType(e.target.value as 'shared' | 'personal')}
              className="w-full h-10 px-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-sm"
            >
              <option value="shared">Paylaşılan (shared)</option>
              <option value="personal">Şəxsi (personal)</option>
            </select>
          </div>
          <Button type="submit" variant="primary" isLoading={creating}>
            <Plus className="h-4 w-4 mr-1" />
            Qutu Aç
          </Button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E6E6] dark:border-[#333333] text-xs uppercase text-[#737373]">
                <th className="py-2 pr-4">E-poçt</th>
                <th className="py-2 pr-4">Növ</th>
                <th className="py-2 pr-4">Yaddaş / Kvota</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
              {mailboxes.map((mb) => (
                <tr key={mb.id}>
                  <td className="py-3 pr-4">
                    <p className="font-semibold">{mb.address}</p>
                    <p className="text-xs text-[#737373]">{mb.display_name}</p>
                  </td>
                  <td className="py-3 pr-4">
                    <Badge variant={mb.mailbox_type === 'shared' ? 'brand' : 'info'}>
                      {mb.mailbox_type}
                    </Badge>
                  </td>
                  <td className="py-3 pr-4 text-xs">
                    {formatBytes(mb.used_bytes)} / {formatBytes(mb.quota_bytes)}
                  </td>
                  <td className="py-3">
                    <Badge variant={mb.is_active ? 'success' : 'danger'}>
                      {mb.is_active ? 'Aktiv' : 'Deaktiv'}
                    </Badge>
                  </td>
                </tr>
              ))}
              {mailboxes.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-sm text-[#737373]">
                    Poçt qutusu tapılmadı.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {aliases.length > 0 && (
        <Card className="p-6 space-y-3">
          <h3 className="text-base font-semibold">Alias & Paylama Qrupları ({aliases.length})</h3>
          <div className="space-y-2 text-xs">
            {aliases.map((al) => (
              <div
                key={al.id}
                className="p-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] flex items-center justify-between gap-2"
              >
                <div>
                  <span className="font-semibold text-sm">{al.source_address}</span>
                  <span className="font-mono text-[#737373] ml-2">
                    → {al.destination_addresses.join(', ')}
                  </span>
                </div>
                <Badge variant={al.is_active ? 'success' : 'danger'}>
                  {al.is_active ? 'Aktiv' : 'Deaktiv'}
                </Badge>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
};

export default ErpEmailTab;

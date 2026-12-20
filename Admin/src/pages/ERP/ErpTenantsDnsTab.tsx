import React, { useState } from 'react';
import {
  Building2,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Link2,
  Mail,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { erpApi, extractErpError } from '../../api/erp.api';
import type { ErpAccount, ErpEmailDomain } from '../../types/erp';

interface ErpTenantsDnsTabProps {
  accounts: ErpAccount[];
  domains: ErpEmailDomain[];
  onRefresh: () => Promise<void>;
}

const formatDate = (iso?: string | null) => {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('az-AZ', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Baku',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
};

export const ErpTenantsDnsTab: React.FC<ErpTenantsDnsTabProps> = ({
  accounts,
  domains,
  onRefresh,
}) => {
  const { toast } = useToast();
  const showToast = (msg: string, type: 'success' | 'error' | 'info' = 'info') => toast(type, msg);

  // Create Owner / Company form
  const [companyName, setCompanyName] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [personalEmail, setPersonalEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [position, setPosition] = useState('Təsisçi & Sahibkar');
  const [creatingOwner, setCreatingOwner] = useState(false);
  const [createdInvite, setCreatedInvite] = useState<{
    email: string;
    companyName: string;
    inviteUrl: string;
    deliveryStatus: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Add custom email domain
  const [newDomain, setNewDomain] = useState('');
  const [newDomainCompany, setNewDomainCompany] = useState('');
  const [addingDomain, setAddingDomain] = useState(false);

  const owners = accounts.filter((a) => a.role_code === 'owner' || a.role_code === 'super_admin');

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      showToast('Kopyalandı', 'success');
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      showToast('Kopyalamaq mümkün olmadı', 'error');
    }
  };

  const handleCreateOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim() || !fullName.trim() || !email.trim()) {
      showToast('Şirkət adı, Sahibkar adı və Korporativ e-poçt mütləqdir', 'error');
      return;
    }
    setCreatingOwner(true);
    try {
      const res = await erpApi.createOwner({
        company_name: companyName.trim(),
        full_name: fullName.trim(),
        email: email.trim().toLowerCase(),
        personal_email: personalEmail.trim().toLowerCase() || email.trim().toLowerCase(),
        phone: phone.trim(),
        position: position.trim() || 'Təsisçi & Sahibkar',
      });
      setCreatedInvite({
        email: res.account.email,
        companyName: res.account.company_name,
        inviteUrl: res.invite_url,
        deliveryStatus: res.email_delivery_status,
      });
      setCompanyName('');
      setFullName('');
      setEmail('');
      setPersonalEmail('');
      setPhone('');
      showToast('Şirkət Sahibkarı hesabı yaradıldı (bütün 10 ERP servisinə icazəli)', 'success');
      await onRefresh();
    } catch (err) {
      showToast(extractErpError(err), 'error');
    } finally {
      setCreatingOwner(false);
    }
  };

  const handleResendOwnerInvite = async (acc: ErpAccount) => {
    try {
      const res = await erpApi.resendInvite(acc.id, acc.status === 'pending_password' ? 'invite' : 'reset');
      setCreatedInvite({
        email: acc.email,
        companyName: acc.company_name,
        inviteUrl: res.invite_url,
        deliveryStatus: res.email_delivery_status,
      });
      showToast('Yeni şifrə təyin linki yaradıldı', 'success');
    } catch (err) {
      showToast(extractErpError(err), 'error');
    }
  };

  const handleAddDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDomain.trim()) {
      showToast('Domen adını daxil edin (məs: sirket.az)', 'error');
      return;
    }
    setAddingDomain(true);
    try {
      await erpApi.addEmailDomain({
        domain: newDomain.trim().toLowerCase(),
        company_name: newDomainCompany.trim() || undefined,
      });
      setNewDomain('');
      setNewDomainCompany('');
      showToast('Domen əlavə edildi və DNS qeydləri yaradıldı', 'success');
      await onRefresh();
    } catch (err) {
      showToast(extractErpError(err), 'error');
    } finally {
      setAddingDomain(false);
    }
  };

  const handleDeleteDomain = async (dom: ErpEmailDomain) => {
    if (!window.confirm(`"${dom.domain}" domenini silmək istədiyinizə əminsiniz?`)) return;
    try {
      await erpApi.deleteEmailDomain(dom.id);
      showToast('Domen silindi', 'success');
      await onRefresh();
    } catch (err) {
      showToast(extractErpError(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Create Company / Owner Account */}
      <Card className="p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
              <Building2 className="h-4 w-4" />
              Yeni Şirkət / Sahibkar Hesabı Aç
            </h3>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
              Sahibkar (Owner) hesabı bütün 10 ERP servisinə tam icazə ilə açılır, mail.uyol.app ilə sinxronlaşdırılır və 48 saatlıq birdəfəlik şifrə linki yaradılır.
            </p>
          </div>
          <Badge variant="brand">Bütün 10 Servis Aktiv</Badge>
        </div>

        <form onSubmit={handleCreateOwner} className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Input
            label="Şirkət adı *"
            placeholder="məs: AzLogistika MMC"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            required
          />
          <Input
            label="Sahibkarın Adı və Soyadı *"
            placeholder="məs: Elşən Məmmədov"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
          <Input
            label="Korporativ ERP E-poçtu *"
            type="email"
            placeholder="ad@uyol.app və ya info@sirket.az"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <Input
            label="Şəxsi E-poçt (şifrə linki üçün)"
            type="email"
            placeholder="Boş qalsa korporativ poçta göndərilər"
            value={personalEmail}
            onChange={(e) => setPersonalEmail(e.target.value)}
          />
          <Input
            label="Telefon nömrəsi"
            placeholder="+994 50 000 00 00"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          <Input
            label="Vəzifə"
            placeholder="Təsisçi & Sahibkar"
            value={position}
            onChange={(e) => setPosition(e.target.value)}
          />
          <div className="md:col-span-3 flex justify-end">
            <Button type="submit" variant="primary" isLoading={creatingOwner}>
              <Plus className="h-4 w-4 mr-1.5" />
              Şirkət Hesabı Yarat və Link Hazırla
            </Button>
          </div>
        </form>

        {/* Generated 48h Invite Link Banner */}
        {createdInvite && (
          <div className="p-4 rounded-[10px] bg-[#1E1E1E] text-white space-y-2.5 border border-[#DDF32C]/50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#DDF32C]">
                <Link2 className="h-4 w-4" />
                48 Saatlıq Şifrə Təyin Linki Hazırdır — {createdInvite.companyName} ({createdInvite.email})
              </div>
              <Badge variant="brand">Status: {createdInvite.deliveryStatus}</Badge>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <code className="flex-1 px-3 py-2 rounded-[8px] bg-[#2C2C2C] text-xs text-[#F2F2F2] break-all">
                {createdInvite.inviteUrl}
              </code>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => copyText(createdInvite.inviteUrl, 'invite-link')}
                >
                  {copiedKey === 'invite-link' ? (
                    <Check className="h-3.5 w-3.5 mr-1" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 mr-1" />
                  )}
                  Linki Kopyala
                </Button>
                <a
                  href={createdInvite.inviteUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[10px] bg-[#2C2C2C] hover:bg-[#3A3A3A] text-xs font-medium text-white transition-colors"
                >
                  Aç
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </div>
        )}
      </Card>

      {/* Active Companies / Owners Table */}
      <Card className="p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2]">
              Qeydiyyatlı Şirkətlər və Sahibkarlar ({owners.length})
            </h3>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
              Hər şirkətin ERP tenant identifikatoru, sahibkarı və aktivlik vəziyyəti
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={onRefresh}>
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
            Yenilə
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#E6E6E6] dark:border-[#333333] text-xs uppercase text-[#737373] dark:text-[#999999]">
                <th className="py-2.5 pr-4">Şirkət / Tenant</th>
                <th className="py-2.5 pr-4">Sahibkar & E-poçt</th>
                <th className="py-2.5 pr-4">Rol & Servislər</th>
                <th className="py-2.5 pr-4">Status</th>
                <th className="py-2.5 pr-4">Son Giriş</th>
                <th className="py-2.5 text-right">Əməliyyat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
              {owners.map((o) => (
                <tr key={o.id} className="hover:bg-[#F2F2F7]/50 dark:hover:bg-[#1E1E1E]/40">
                  <td className="py-3 pr-4">
                    <p className="font-semibold text-[#333333] dark:text-[#F2F2F2]">
                      {o.company_name || '—'}
                    </p>
                    <p className="text-xs text-[#737373] font-mono">{o.tenant_id}</p>
                  </td>
                  <td className="py-3 pr-4">
                    <p className="font-medium text-[#333333] dark:text-[#F2F2F2]">{o.full_name}</p>
                    <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">{o.email}</p>
                  </td>
                  <td className="py-3 pr-4">
                    <Badge variant={o.role_code === 'super_admin' ? 'brand' : 'info'}>
                      {o.role_name || o.role_code}
                    </Badge>
                    <p className="text-[11px] text-[#737373] mt-1">
                      {o.allowed_services.length} / 10 servis
                    </p>
                  </td>
                  <td className="py-3 pr-4">
                    <Badge
                      variant={
                        o.status === 'active'
                          ? 'success'
                          : o.status === 'pending_password'
                            ? 'warning'
                            : 'danger'
                      }
                    >
                      {o.status === 'active'
                        ? 'Aktiv'
                        : o.status === 'pending_password'
                          ? 'Şifrə gözləyir'
                          : 'Dayandırılıb'}
                    </Badge>
                  </td>
                  <td className="py-3 pr-4 text-xs text-[#666666] dark:text-[#B5B5B5]">
                    {formatDate(o.last_login_at)}
                  </td>
                  <td className="py-3 text-right">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => handleResendOwnerInvite(o)}
                    >
                      <Mail className="h-3.5 w-3.5 mr-1" />
                      Şifrə Linki
                    </Button>
                  </td>
                </tr>
              ))}
              {owners.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-sm text-[#737373]">
                    Hələ şirkət/sahibkar hesabı tapılmadı.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Custom Company Email Domains & DNS Records */}
      <Card className="p-6 space-y-5">
        <div>
          <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
            <Globe className="h-4 w-4" />
            Korporativ E-poçt Domenləri və DNS Qeydləri (mail.uyol.app)
          </h3>
          <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
            Şirkətlərin öz domenləri ilə (@sirket.az) ERP daxilində e-poçt işlətməsi üçün MX / SPF / DMARC qeydləri
          </p>
        </div>

        <form onSubmit={handleAddDomain} className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <Input
            label="Yeni domen"
            placeholder="məs: azlogistika.az"
            value={newDomain}
            onChange={(e) => setNewDomain(e.target.value)}
          />
          <Input
            label="Şirkət adı (istəyə bağlı)"
            placeholder="məs: AzLogistika MMC"
            value={newDomainCompany}
            onChange={(e) => setNewDomainCompany(e.target.value)}
          />
          <Button type="submit" variant="primary" isLoading={addingDomain}>
            <Plus className="h-4 w-4 mr-1.5" />
            Domen Əlavə Et
          </Button>
        </form>

        <div className="space-y-4">
          {domains.map((dom) => (
            <div
              key={dom.id}
              className="p-4 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#F2F2F7]/50 dark:bg-[#1E1E1E]/50 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="text-sm font-bold text-[#333333] dark:text-[#F2F2F2]">
                    {dom.domain}
                  </span>
                  {dom.is_platform_default && <Badge variant="brand">Əsas Platforma</Badge>}
                  <Badge variant={dom.status === 'active' ? 'success' : 'warning'}>
                    {dom.status === 'active' ? 'Aktiv' : 'DNS gözləyir'}
                  </Badge>
                  <span className="text-xs text-[#737373]">{dom.company_name}</span>
                </div>
                {!dom.is_platform_default && (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => handleDeleteDomain(dom)}
                  >
                    <Trash2 className="h-3.5 w-3.5 mr-1" />
                    Sil
                  </Button>
                )}
              </div>

              {dom.dns_records && dom.dns_records.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="text-[#737373] border-b border-[#E6E6E6] dark:border-[#333333]">
                        <th className="py-1.5 pr-3">Tip</th>
                        <th className="py-1.5 pr-3">Host</th>
                        <th className="py-1.5 pr-3">Dəyər</th>
                        <th className="py-1.5 text-right">Kopyala</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6E6E6]/60 dark:divide-[#333333]/60">
                      {dom.dns_records.map((rec, idx) => {
                        const k = `${dom.id}-${idx}`;
                        return (
                          <tr key={k}>
                            <td className="py-1.5 pr-3 font-semibold text-[#333333] dark:text-[#F2F2F2]">
                              {rec.type}
                              {rec.priority !== undefined ? ` (${rec.priority})` : ''}
                            </td>
                            <td className="py-1.5 pr-3 font-mono text-[#666666] dark:text-[#CCCCCC]">
                              {rec.host}
                            </td>
                            <td className="py-1.5 pr-3 font-mono text-[#333333] dark:text-[#F2F2F2] break-all">
                              {rec.value}
                            </td>
                            <td className="py-1.5 text-right">
                              <button
                                type="button"
                                onClick={() => copyText(rec.value, k)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] hover:bg-[#DDF32C] hover:text-[#1E1E1E] text-[#333333] dark:text-[#CCCCCC] transition-colors"
                              >
                                {copiedKey === k ? (
                                  <Check className="h-3 w-3" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
};

export default ErpTenantsDnsTab;

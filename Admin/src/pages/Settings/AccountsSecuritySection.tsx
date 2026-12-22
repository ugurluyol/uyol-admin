import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Copy,
  KeyRound,
  Laptop,
  LogOut,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { accountsApi, extractAccountsError, formatDeliveryFeedback } from '../../api/accounts.api';
import type { CentralMfaSetupResponse, CentralSession } from '../../types/accounts';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Badge from '../../components/ui/Badge';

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

export const AccountsSecuritySection: React.FC = () => {
  const { accountsConnected, accountsUser, refreshAccountsProfile, logout } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  // Password change
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [revokeOthers, setRevokeOthers] = useState(true);
  const [changingPw, setChangingPw] = useState(false);

  // Sessions
  const [sessions, setSessions] = useState<CentralSession[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);

  // MFA / 2FA
  const [mfaSetup, setMfaSetup] = useState<CentralMfaSetupResponse | null>(null);
  const [mfaEnableCode, setMfaEnableCode] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [mfaActionPw, setMfaActionPw] = useState('');
  const [mfaActionCode, setMfaActionCode] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);

  // Email Change & Verification (OTP)
  const [newEmailVal, setNewEmailVal] = useState('');
  const [emailChangePw, setEmailChangePw] = useState('');
  const [emailChangeOtp, setEmailChangeOtp] = useState('');
  const [emailChangeStep, setEmailChangeStep] = useState<'idle' | 'confirm'>('idle');
  const [emailOtpCode, setEmailOtpCode] = useState('');
  const [phoneOtpCode, setPhoneOtpCode] = useState('');
  const [verifyBusy, setVerifyBusy] = useState(false);

  const loadSessions = useCallback(async () => {
    if (!accountsConnected) return;
    setLoadingSessions(true);
    try {
      const res = await accountsApi.listMySessions();
      setSessions(res.items || []);
    } catch {
      // ignore if session expired
    } finally {
      setLoadingSessions(false);
    }
  }, [accountsConnected]);

  useEffect(() => {
    if (accountsConnected) {
      void loadSessions();
    }
  }, [accountsConnected, loadSessions]);

  if (!accountsConnected) {
    return (
      <Card className="p-6 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
              <ShieldCheck className="h-4 w-4" />
              Mərkəzi Hesab Təhlükəsizliyi (accounts.uyol.app)
            </h3>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
              2FA/MFA, aktiv cihaz sessiyaları və mərkəzi şifrə idarəetməsi üçün accounts.uyol.app sessiyanızı aktivləşdirin.
            </p>
          </div>
          <Button size="sm" variant="primary" onClick={() => navigate('/admin/accounts')}>
            accounts.uyol.app-a Qoşul
          </Button>
        </div>
      </Card>
    );
  }

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPw.length < 8) {
      toast('error', 'Yeni şifrə min. 8 simvol, böyük/kiçik hərf və rəqəmdən ibarət olmalıdır');
      return;
    }
    setChangingPw(true);
    try {
      const res = await accountsApi.changeMyPassword({
        currentPassword: curPw,
        newPassword: newPw,
        revokeOtherSessions: revokeOthers,
      });
      setCurPw('');
      setNewPw('');
      toast(
        'success',
        `Şifrə yeniləndi (${res.revokedOtherSessions} digər sessiya bağlandı)`,
      );
      await loadSessions();
    } catch (err) {
      toast('error', extractAccountsError(err));
    } finally {
      setChangingPw(false);
    }
  };

  const handleRevokeSession = async (sid: string) => {
    try {
      await accountsApi.revokeMySession(sid);
      toast('success', 'Sessiya ləğv edildi');
      await loadSessions();
    } catch (err) {
      toast('error', extractAccountsError(err));
    }
  };

  const handleLogoutAll = async () => {
    if (!window.confirm('Bütün cihazlardakı aktiv sessiyaları bağlayıb çıxış etmək istəyirsiniz?')) return;
    try {
      await accountsApi.logoutAll();
      await logout();
      navigate('/login');
    } catch (err) {
      toast('error', extractAccountsError(err));
    }
  };

  const handleStartMfaSetup = async () => {
    setMfaBusy(true);
    try {
      const res = await accountsApi.setupMfa();
      setMfaSetup(res);
      setBackupCodes(null);
      toast('info', 'TOTP açarı yaradıldı — Authenticator tətbiqinə əlavə edib 6 rəqəmli kodu daxil edin');
    } catch (err) {
      toast('error', extractAccountsError(err));
    } finally {
      setMfaBusy(false);
    }
  };

  const handleEnableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaEnableCode.trim()) return;
    setMfaBusy(true);
    try {
      const res = await accountsApi.enableMfa(mfaEnableCode.trim());
      setBackupCodes(res.backupCodes);
      setMfaSetup(null);
      setMfaEnableCode('');
      await refreshAccountsProfile();
      toast('success', '2FA aktivləşdirildi! Ehtiyat kodları mütləq yadda saxlayın.');
    } catch (err) {
      toast('error', extractAccountsError(err));
    } finally {
      setMfaBusy(false);
    }
  };

  const handleDisableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setMfaBusy(true);
    try {
      await accountsApi.disableMfa(mfaActionPw, mfaActionCode.trim());
      setMfaActionPw('');
      setMfaActionCode('');
      setBackupCodes(null);
      await refreshAccountsProfile();
      toast('success', '2FA deaktiv edildi');
    } catch (err) {
      toast('error', extractAccountsError(err));
    } finally {
      setMfaBusy(false);
    }
  };

  const handleRegenCodes = async () => {
    if (!mfaActionPw || !mfaActionCode.trim()) {
      toast('error', 'Ehtiyat kodları yeniləmək üçün cari şifrə və 6 rəqəmli TOTP kodunu daxil edin');
      return;
    }
    setMfaBusy(true);
    try {
      const res = await accountsApi.regenerateBackupCodes(mfaActionPw, mfaActionCode.trim());
      setBackupCodes(res.backupCodes);
      setMfaActionCode('');
      toast('success', 'Yeni ehtiyat kodları yaradıldı');
    } catch (err) {
      toast('error', extractAccountsError(err));
    } finally {
      setMfaBusy(false);
    }
  };

  const handleRequestEmailChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyBusy(true);
    try {
      const res = await accountsApi.requestEmailChange(newEmailVal.trim(), emailChangePw);
      if (res.devCode) setEmailChangeOtp(res.devCode);
      setEmailChangeStep('confirm');
      const fb = formatDeliveryFeedback(res.delivery, res.target, 'Təsdiq OTP kodu göndərildi');
      toast(fb.ok ? 'success' : 'error', fb.message);
    } catch (err) {
      toast('error', extractAccountsError(err));
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleConfirmEmailChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyBusy(true);
    try {
      await accountsApi.confirmEmailChange(emailChangeOtp.trim());
      setEmailChangeStep('idle');
      setNewEmailVal('');
      setEmailChangePw('');
      setEmailChangeOtp('');
      await refreshAccountsProfile();
      toast('success', 'E-poçt ünvanınız uğurla yeniləndi');
    } catch (err) {
      toast('error', extractAccountsError(err));
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleVerifyChannel = async (channel: 'email' | 'phone', step: 'request' | 'confirm') => {
    setVerifyBusy(true);
    try {
      if (channel === 'email') {
        if (step === 'request') {
          const r = await accountsApi.requestEmailVerify();
          if (r.devCode) setEmailOtpCode(r.devCode);
          const fb = formatDeliveryFeedback(r.delivery, r.target, 'E-poçt təsdiq kodu göndərildi');
          toast(fb.ok ? 'success' : 'error', fb.message);
        } else {
          await accountsApi.confirmEmailVerify(emailOtpCode.trim());
          setEmailOtpCode('');
          await refreshAccountsProfile();
          toast('success', 'E-poçt təsdiqləndi');
        }
      } else {
        if (step === 'request') {
          const r = await accountsApi.requestPhoneVerify();
          if (r.devCode) setPhoneOtpCode(r.devCode);
          const fb = formatDeliveryFeedback(r.delivery, r.target, 'Telefon təsdiq kodu göndərildi');
          toast(fb.ok ? 'success' : 'error', fb.message);
        } else {
          await accountsApi.confirmPhoneVerify(phoneOtpCode.trim());
          setPhoneOtpCode('');
          await refreshAccountsProfile();
          toast('success', 'Telefon nömrəsi təsdiqləndi');
        }
      }
    } catch (err) {
      toast('error', extractAccountsError(err));
    } finally {
      setVerifyBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Password Change */}
      <Card className="p-6 space-y-4">
        <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
          <KeyRound className="h-4 w-4" />
          Mərkəzi Şifrəni Dəyiş (accounts.uyol.app)
        </h3>
        <form onSubmit={handleChangePassword} className="space-y-3">
          <Input
            label="Cari şifrə"
            type="password"
            value={curPw}
            onChange={(e) => setCurPw(e.target.value)}
            required
          />
          <Input
            label="Yeni şifrə (min. 8 simvol, böyük/kiçik hərf + rəqəm)"
            type="password"
            value={newPw}
            onChange={(e) => setNewPw(e.target.value)}
            required
          />
          <label className="inline-flex items-center gap-2 text-xs text-[#666666] dark:text-[#B5B5B5] cursor-pointer">
            <input
              type="checkbox"
              checked={revokeOthers}
              onChange={(e) => setRevokeOthers(e.target.checked)}
            />
            Digər cihazlardakı bütün aktiv sessiyaları bağla
          </label>
          <div className="flex justify-end">
            <Button type="submit" size="sm" variant="primary" isLoading={changingPw}>
              Şifrəni Yenilə
            </Button>
          </div>
        </form>
      </Card>

      {/* 2FA / MFA Management */}
      <Card className="p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
            <ShieldCheck className="h-4 w-4" />
            İki Mərhələli Doğrulama (2FA / TOTP)
          </h3>
          <Badge variant={accountsUser?.mfaEnabled ? 'success' : 'slate'}>
            {accountsUser?.mfaEnabled ? 'Aktivdir' : 'Deaktivdir'}
          </Badge>
        </div>

        {backupCodes && (
          <div className="p-3.5 rounded-[10px] bg-[#1E1E1E] text-white space-y-2 border border-[#DDF32C]">
            <p className="text-xs font-semibold text-[#DDF32C]">
              Birdəfəlik Ehtiyat Kodlarınız (təhlükəsiz yerdə saxlayın):
            </p>
            <div className="grid grid-cols-2 gap-1.5 font-mono text-xs">
              {backupCodes.map((c) => (
                <div key={c} className="px-2 py-1 rounded bg-[#2C2C2C] text-center">
                  {c}
                </div>
              ))}
            </div>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                navigator.clipboard.writeText(backupCodes.join('\n'));
                toast('success', 'Bütün ehtiyat kodlar kopyalandı');
              }}
            >
              <Copy className="h-3.5 w-3.5 mr-1" />
              Kodları Kopyala
            </Button>
          </div>
        )}

        {!accountsUser?.mfaEnabled ? (
          !mfaSetup ? (
            <div className="space-y-3">
              <p className="text-xs text-[#666666] dark:text-[#B5B5B5] leading-relaxed">
                Google Authenticator və ya 1Password ilə hesabınıza əlavə qoruma əlavə edin. Aktivləşdirdikdən sonra hər girişdə 6 rəqəmli kod soruşulacaq.
              </p>
              <Button size="sm" variant="primary" isLoading={mfaBusy} onClick={handleStartMfaSetup}>
                <ShieldCheck className="h-4 w-4 mr-1.5" />
                2FA Quraşdırmasına Başla
              </Button>
            </div>
          ) : (
            <form onSubmit={handleEnableMfa} className="space-y-3">
              <div className="p-3 rounded-[10px] bg-[#F2F2F7] dark:bg-[#1E1E1E] text-xs space-y-1.5">
                <p className="font-semibold">1. Gizli açarı Authenticator tətbiqinə əlavə edin:</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 font-mono bg-white dark:bg-[#262626] px-2.5 py-1.5 rounded border border-[#E6E6E6] dark:border-[#333333] break-all">
                    {mfaSetup.secret}
                  </code>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      navigator.clipboard.writeText(mfaSetup.secret);
                      toast('success', 'Gizli açar kopyalandı');
                    }}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              <Input
                label="2. Tətbiqdəki 6 rəqəmli kodu daxil edin"
                placeholder="123456"
                value={mfaEnableCode}
                onChange={(e) => setMfaEnableCode(e.target.value)}
                required
              />
              <div className="flex justify-end gap-2">
                <Button type="button" size="sm" variant="secondary" onClick={() => setMfaSetup(null)}>
                  Ləğv et
                </Button>
                <Button type="submit" size="sm" variant="primary" isLoading={mfaBusy}>
                  <CheckCircle2 className="h-4 w-4 mr-1" />
                  2FA Aktivləşdir
                </Button>
              </div>
            </form>
          )
        ) : (
          <form onSubmit={handleDisableMfa} className="space-y-3">
            <Input
              label="Cari şifrə"
              type="password"
              value={mfaActionPw}
              onChange={(e) => setMfaActionPw(e.target.value)}
              required
            />
            <Input
              label="6 rəqəmli TOTP və ya ehtiyat kod"
              placeholder="123456"
              value={mfaActionCode}
              onChange={(e) => setMfaActionCode(e.target.value)}
              required
            />
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" size="sm" variant="secondary" isLoading={mfaBusy} onClick={handleRegenCodes}>
                <RefreshCw className="h-3.5 w-3.5 mr-1" />
                Ehtiyat Kodları Yenilə
              </Button>
              <Button type="submit" size="sm" variant="danger" isLoading={mfaBusy}>
                <ShieldOff className="h-3.5 w-3.5 mr-1" />
                2FA Deaktiv Et
              </Button>
            </div>
          </form>
        )}
      </Card>

      {/* Active Sessions */}
      <Card className="p-6 lg:col-span-2 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-2">
              <Laptop className="h-4 w-4" />
              Aktiv Cihaz Sessiyaları ({sessions.length})
            </h3>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
              Hesabınızın aktiv olduğu bütün brauzer və tətbiq sessiyaları
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" isLoading={loadingSessions} onClick={loadSessions}>
              <RefreshCw className="h-3.5 w-3.5 mr-1" />
              Yenilə
            </Button>
            <Button size="sm" variant="danger" onClick={handleLogoutAll}>
              <LogOut className="h-3.5 w-3.5 mr-1" />
              Bütün Cihazlardan Çıx
            </Button>
          </div>
        </div>

        <div className="space-y-2">
          {sessions.map((s) => (
            <div
              key={s.id}
              className="p-3.5 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
            >
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[#333333] dark:text-[#F2F2F2]">
                    {s.deviceName || s.systemCode}
                  </span>
                  <Badge variant="slate">{s.systemCode}</Badge>
                  {s.isCurrent && <Badge variant="brand">Cari Sessiya</Badge>}
                </div>
                <p className="text-[#666666] dark:text-[#B5B5B5] truncate">{s.userAgent || '—'}</p>
                <p className="text-[#8C8C8C] font-mono">
                  IP: {s.ipAddress} · Son aktivlik: {formatDate(s.lastUsedAt || s.createdAt)}
                </p>
              </div>
              {!s.isCurrent && (
                <Button size="sm" variant="secondary" onClick={() => handleRevokeSession(s.id)}>
                  <Trash2 className="h-3.5 w-3.5 mr-1" />
                  Bağla
                </Button>
              )}
            </div>
          ))}
          {sessions.length === 0 && (
            <p className="text-sm text-[#737373] text-center py-4">Aktiv sessiya tapılmadı.</p>
          )}
        </div>
      </Card>

      {/* Email Change & Contact Verification (OTP) */}
      <Card className="p-6 lg:col-span-2 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2]">
              E-poçt Dəyişmə və Əlaqə Təsdiqi (OTP)
            </h3>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
              accounts.uyol.app üzərindən e-poçt/telefon təsdiqlənməsi və e-poçt dəyişmə sorğusu
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Badge variant={accountsUser?.emailVerified ? 'success' : 'warning'}>
              E-poçt: {accountsUser?.emailVerified ? 'Təsdiqli' : 'Təsdiqsiz'}
            </Badge>
            {accountsUser?.phoneNumber && (
              <Badge variant={accountsUser?.phoneVerified ? 'success' : 'warning'}>
                Telefon: {accountsUser?.phoneVerified ? 'Təsdiqli' : 'Təsdiqsiz'}
              </Badge>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Email change flow */}
          <div className="p-4 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] space-y-3">
            <p className="text-xs font-semibold text-[#333333] dark:text-[#F2F2F2]">
              E-poçt ünvanını dəyiş
            </p>
            {emailChangeStep === 'idle' ? (
              <form onSubmit={handleRequestEmailChange} className="space-y-2.5">
                <Input
                  label="Yeni e-poçt"
                  type="email"
                  placeholder="yeni@uyol.app"
                  value={newEmailVal}
                  onChange={(e) => setNewEmailVal(e.target.value)}
                  required
                />
                <Input
                  label="Cari şifrə"
                  type="password"
                  value={emailChangePw}
                  onChange={(e) => setEmailChangePw(e.target.value)}
                  required
                />
                <Button type="submit" size="sm" variant="primary" isLoading={verifyBusy}>
                  OTP Kodu Göndər
                </Button>
              </form>
            ) : (
              <form onSubmit={handleConfirmEmailChange} className="space-y-2.5">
                <Input
                  label="6 rəqəmli təsdiq kodu"
                  placeholder="123456"
                  value={emailChangeOtp}
                  onChange={(e) => setEmailChangeOtp(e.target.value)}
                  required
                />
                <div className="flex gap-2">
                  <Button type="button" size="sm" variant="secondary" onClick={() => setEmailChangeStep('idle')}>
                    Geri
                  </Button>
                  <Button type="submit" size="sm" variant="primary" isLoading={verifyBusy}>
                    Təsdiqlə
                  </Button>
                </div>
              </form>
            )}
          </div>

          {/* Verify Email / Phone OTP */}
          <div className="p-4 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] space-y-3">
            <p className="text-xs font-semibold text-[#333333] dark:text-[#F2F2F2]">
              Mövcud e-poçt / telefon təsdiqi
            </p>
            {!accountsUser?.emailVerified && accountsUser?.email && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  isLoading={verifyBusy}
                  onClick={() => handleVerifyChannel('email', 'request')}
                >
                  E-poçt Kodu Al
                </Button>
                <input
                  type="text"
                  placeholder="OTP kod"
                  value={emailOtpCode}
                  onChange={(e) => setEmailOtpCode(e.target.value)}
                  className="h-9 px-2.5 w-28 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs"
                />
                <Button
                  size="sm"
                  variant="primary"
                  disabled={!emailOtpCode.trim() || verifyBusy}
                  onClick={() => handleVerifyChannel('email', 'confirm')}
                >
                  Təsdiqlə
                </Button>
              </div>
            )}
            {!accountsUser?.phoneVerified && accountsUser?.phoneNumber && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  isLoading={verifyBusy}
                  onClick={() => handleVerifyChannel('phone', 'request')}
                >
                  Telefon Kodu Al
                </Button>
                <input
                  type="text"
                  placeholder="OTP kod"
                  value={phoneOtpCode}
                  onChange={(e) => setPhoneOtpCode(e.target.value)}
                  className="h-9 px-2.5 w-28 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#1E1E1E] text-xs"
                />
                <Button
                  size="sm"
                  variant="primary"
                  disabled={!phoneOtpCode.trim() || verifyBusy}
                  onClick={() => handleVerifyChannel('phone', 'confirm')}
                >
                  Təsdiqlə
                </Button>
              </div>
            )}
            {accountsUser?.emailVerified && (!accountsUser?.phoneNumber || accountsUser?.phoneVerified) && (
              <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4" />
                Bütün əlaqə məlumatlarınız təsdiqlənib.
              </p>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
};

export default AccountsSecuritySection;

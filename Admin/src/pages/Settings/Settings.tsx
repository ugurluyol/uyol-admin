import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../components/ui/Toast';
import { usersApi } from '../../api/users.api';
import { mailApi } from '../../api/mail.api';
import { accountsApi } from '../../api/accounts.api';
import AccountsSecuritySection from './AccountsSecuritySection';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Input from '../../components/ui/Input';
import {
  User,
  Shield,
  Phone,
  Mail,
  Moon,
  Sun,
  Camera,
  Trash2,
  Save,
  Loader2,
} from 'lucide-react';

export const Settings: React.FC = () => {
  const { user, accountsUser, accountsConnected, refreshProfile, refreshAccountsProfile } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { toast } = useToast();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [isDeletingPhoto, setIsDeletingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState(false);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [primaryEmail, setPrimaryEmail] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  useEffect(() => {
    setFirstName(user?.firstName || '');
    setLastName(user?.lastName || '');
    setPrimaryEmail(accountsUser?.primaryEmail || accountsUser?.email || user?.email || '');
    setPhotoError(false);
  }, [
    user?.firstName,
    user?.lastName,
    user?.email,
    user?.profilePictureUrl,
    user?.profilePicture,
    accountsUser?.primaryEmail,
    accountsUser?.email,
  ]);

  const avatarSrc = !photoError
    ? user?.profilePictureUrl || user?.profilePicture || null
    : null;

  const displayName =
    [user?.firstName, user?.lastName].filter((s) => s && s.trim()).join(' ').trim() ||
    user?.email ||
    'Admin';

  const avatarInitial = displayName[0]?.toUpperCase() || 'A';

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (fileInputRef.current) fileInputRef.current.value = '';

    if (!file.type.startsWith('image/')) {
      toast('error', 'Zəhmət olmasa yalnız şəkil faylı seçin (JPG, PNG, WEBP)');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast('error', 'Şəkil ölçüsü maksimum 5 MB ola bilər');
      return;
    }

    setIsUploadingPhoto(true);
    try {
      const hasExisting = Boolean(user?.profilePictureUrl || user?.profilePicture);
      await usersApi.uploadProfilePhoto(file, hasExisting);
      await refreshProfile();
      setPhotoError(false);
      toast('success', hasExisting ? 'Profil şəkli uğurla yeniləndi' : 'Profil şəkli uğurla yükləndi');
    } catch (err: any) {
      toast(
        'error',
        err.response?.data?.message || err.response?.data?.detail || 'Profil şəkli yüklənmədi'
      );
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleDeletePhoto = async () => {
    setIsDeletingPhoto(true);
    try {
      await usersApi.deleteProfilePhoto();
      await refreshProfile();
      toast('success', 'Profil şəkli silindi');
    } catch (err: any) {
      toast(
        'error',
        err.response?.data?.message || err.response?.data?.detail || 'Profil şəkli silinmədi'
      );
    } finally {
      setIsDeletingPhoto(false);
    }
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingProfile(true);
    try {
      const tasks: Promise<unknown>[] = [
        mailApi.updateOwnProfile(firstName.trim(), lastName.trim()),
      ];
      if (accountsConnected) {
        tasks.push(
          accountsApi.updateMe({
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            primaryEmail: primaryEmail.trim().toLowerCase() || undefined,
          }),
        );
      }
      await Promise.allSettled(tasks);
      await refreshProfile();
      if (accountsConnected) {
        await refreshAccountsProfile();
      }
      toast('success', 'Profil məlumatları və əsas e-poçt yeniləndi (accounts.uyol.app sinxronlaşdırıldı)');
    } catch (err: any) {
      toast(
        'error',
        err.response?.data?.message || err.response?.data?.detail || 'Profil yenilənmədi'
      );
    } finally {
      setIsSavingProfile(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">
          Tənzimləmələr (Settings)
        </h2>
        <p className="text-sm text-slate-400 mt-1">
          Admin profil şəklinizi, hesab məlumatlarınızı və tətbiq tənzimləmələrini idarə edin.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Profile Card Inspector */}
        <div className="md:col-span-2">
          <Card className="space-y-6">
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 border-b border-slate-100 dark:border-slate-850 pb-2 flex items-center">
              <User className="h-5 w-5 mr-2 text-brand-500" />
              Administrator Profili
            </h3>

            {user ? (
              <div className="space-y-6">
                {/* Avatar + Photo Upload Controls */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                  <div className="relative group shrink-0 w-fit">
                    <div className="h-24 w-24 rounded-full overflow-hidden bg-brand-100 text-brand-600 dark:bg-brand-950 dark:text-brand-400 flex items-center justify-center font-bold text-3xl border-2 border-brand-200/70 dark:border-brand-800/60 shadow-sm">
                      {avatarSrc ? (
                        <img
                          src={avatarSrc}
                          alt={displayName}
                          onError={() => setPhotoError(true)}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        avatarInitial
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={isUploadingPhoto}
                      onClick={() => fileInputRef.current?.click()}
                      title="Profil şəklini dəyiş"
                      className="absolute inset-0 rounded-full bg-slate-950/55 text-white opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer disabled:cursor-wait"
                    >
                      {isUploadingPhoto ? (
                        <Loader2 className="h-6 w-6 animate-spin" />
                      ) : (
                        <Camera className="h-6 w-6" />
                      )}
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      onChange={handlePhotoSelect}
                      className="hidden"
                    />
                  </div>

                  <div className="flex-1 space-y-2.5">
                    <div>
                      <h4 className="text-lg font-bold text-slate-950 dark:text-slate-100">
                        {displayName}
                      </h4>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {user.roles?.map((r, i) => (
                          <Badge
                            key={i}
                            variant={r === 'SUPER_ADMIN' ? 'danger' : r === 'ADMIN' ? 'info' : 'slate'}
                          >
                            {r}
                          </Badge>
                        )) || <Badge variant="info">ADMIN</Badge>}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        isLoading={isUploadingPhoto}
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <Camera className="h-3.5 w-3.5 mr-1.5" />
                        {avatarSrc ? 'Şəkli dəyiş' : 'Profil şəkli qoy'}
                      </Button>
                      {avatarSrc && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          isLoading={isDeletingPhoto}
                          onClick={handleDeletePhoto}
                          className="text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 border-red-200 dark:border-red-900/50"
                        >
                          <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                          Şəkli sil
                        </Button>
                      )}
                      <span className="text-xs text-slate-400">JPG, PNG, WEBP • maks. 5 MB</span>
                    </div>
                  </div>
                </div>

                {/* Editable Name & Primary Email Form */}
                <form
                  onSubmit={handleSaveName}
                  className="pt-4 border-t border-slate-100 dark:border-slate-850 space-y-3"
                >
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Ad, Soyad və Əsas E-poçt (`primaryEmail`)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Input
                      label="Ad"
                      placeholder="Ad"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                    />
                    <Input
                      label="Soyad"
                      placeholder="Soyad"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                    />
                    {accountsConnected && (
                      <div className="sm:col-span-2">
                        <Input
                          label="Əsas E-poçt (primaryEmail — OTP və şifrə bərpası üçün)"
                          type="email"
                          placeholder="primary@uyol.app"
                          value={primaryEmail}
                          onChange={(e) => setPrimaryEmail(e.target.value)}
                        />
                      </div>
                    )}
                  </div>
                  <div className="flex justify-end">
                    <Button type="submit" size="sm" isLoading={isSavingProfile}>
                      <Save className="h-3.5 w-3.5 mr-1.5" />
                      Məlumatları Yadda Saxla
                    </Button>
                  </div>
                </form>

                {/* Read-only Account Identifiers */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-100 dark:border-slate-850">
                  <div className="space-y-1">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      E-poçt Ünvanı
                    </p>
                    <div className="flex items-center text-sm font-medium text-slate-700 dark:text-slate-300">
                      <Mail className="h-4.5 w-4.5 mr-2 text-slate-400" />
                      {user.email || 'Daxil edilməyib'}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Telefon Nömrəsi
                    </p>
                    <div className="flex items-center text-sm font-medium text-slate-700 dark:text-slate-300">
                      <Phone className="h-4.5 w-4.5 mr-2 text-slate-400" />
                      {user.phoneNumber || 'Daxil edilməyib'}
                    </div>
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      UID (Sistem İdentifikatoru)
                    </p>
                    <div className="flex items-center text-sm font-medium text-slate-700 dark:text-slate-350">
                      <Shield className="h-4.5 w-4.5 mr-2 text-slate-400" />
                      <span className="font-mono text-xs select-all bg-slate-100 dark:bg-slate-950 px-2.5 py-1.5 rounded-lg border border-slate-200/50 dark:border-slate-850/50 truncate max-w-full">
                        {user.uid}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-slate-400 text-center py-6">Profil məlumatları tapılmadı</p>
            )}
          </Card>
        </div>

        {/* Layout & App Configurations */}
        <div className="md:col-span-1">
          <Card className="space-y-5">
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 border-b border-slate-100 dark:border-slate-850 pb-2">
              Görünüş Tənzimləmələri
            </h3>

            <div className="space-y-3">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Tema seçimi
              </p>
              <div className="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-150/40 dark:border-slate-850/40">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  {theme === 'dark' ? 'Qaranlıq Tema' : 'Aydın Tema'}
                </span>
                <Button variant="secondary" size="sm" onClick={toggleTheme}>
                  {theme === 'dark' ? (
                    <Sun className="h-4 w-4 text-amber-500" />
                  ) : (
                    <Moon className="h-4 w-4 text-indigo-550" />
                  )}
                </Button>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Central Account Security, Password, 2FA/MFA & Sessions (accounts.uyol.app) */}
      <AccountsSecuritySection />
    </div>
  );
};
export default Settings;

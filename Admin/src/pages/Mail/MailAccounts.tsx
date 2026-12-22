import React, { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Mail,
  UserPlus,
  Shield,
  Crown,
  HardDrive,
  Search,
  KeyRound,
  Pencil,
  Trash2,
  Copy,
  RefreshCw,
  Eye,
  EyeOff,
  X,
  ArrowLeft,
  ShieldAlert,
  Sparkles,
  Camera,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { mailApi } from '../../api/mail.api';
import { MailAccountItem } from '../../types/mail';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Input from '../../components/ui/Input';
import Skeleton from '../../components/ui/Skeleton';
import { ConfirmationModal } from '../../components/modal/ConfirmationModal';

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function generateStrongPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*';
  const all = upper + lower + digits + symbols;
  let pw =
    upper[Math.floor(Math.random() * upper.length)] +
    lower[Math.floor(Math.random() * lower.length)] +
    digits[Math.floor(Math.random() * digits.length)] +
    symbols[Math.floor(Math.random() * symbols.length)];
  for (let i = 0; i < 8; i++) {
    pw += all[Math.floor(Math.random() * all.length)];
  }
  return pw
    .split('')
    .sort(() => Math.random() - 0.5)
    .join('');
}

export const MailAccounts: React.FC = () => {
  const { user, isSuperAdmin, refreshProfile } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'SUPER_ADMIN' | 'ADMIN'>('ALL');

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newFirstName, setNewFirstName] = useState('');
  const [newLastName, setNewLastName] = useState('');
  const [newRole, setNewRole] = useState<'ADMIN' | 'SUPER_ADMIN'>('ADMIN');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPw, setShowNewPw] = useState(true);
  const [isCreating, setIsCreating] = useState(false);

  // Edit modal
  const [editTarget, setEditTarget] = useState<MailAccountItem | null>(null);
  const [editFirstName, setEditFirstName] = useState('');
  const [editLastName, setEditLastName] = useState('');
  const [editRole, setEditRole] = useState<'ADMIN' | 'SUPER_ADMIN'>('ADMIN');
  const [editActive, setEditActive] = useState(true);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [isUploadingEditPhoto, setIsUploadingEditPhoto] = useState(false);
  const [isDeletingEditPhoto, setIsDeletingEditPhoto] = useState(false);
  const editPhotoInputRef = useRef<HTMLInputElement>(null);

  // Reset password modal
  const [pwTarget, setPwTarget] = useState<MailAccountItem | null>(null);
  const [resetPw, setResetPw] = useState('');
  const [showResetPw, setShowResetPw] = useState(true);
  const [isResettingPw, setIsResettingPw] = useState(false);

  // Delete modal
  const [deleteTarget, setDeleteTarget] = useState<MailAccountItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ['mail-accounts'],
    queryFn: () => mailApi.getAccounts(),
    enabled: isSuperAdmin,
  });

  const filteredAccounts = useMemo(() => {
    const list = data?.accounts || [];
    const q = search.trim().toLowerCase();
    return list.filter((acc) => {
      if (roleFilter !== 'ALL' && acc.adminRole !== roleFilter) return false;
      if (!q) return true;
      return (
        acc.email.toLowerCase().includes(q) ||
        acc.fullName.toLowerCase().includes(q) ||
        acc.username.toLowerCase().includes(q)
      );
    });
  }, [data, search, roleFilter]);

  if (!isSuperAdmin) {
    return (
      <div className="max-w-lg mx-auto py-12">
        <Card className="p-8 text-center space-y-4">
          <div className="h-14 w-14 rounded-2xl bg-red-100 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Giriş Məhdudlaşdırılıb
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Mail hesablarının yaradılması və rolların idarə olunması yalnız <strong>Super Admin</strong> hesabları üçün əlçatandır.
          </p>
          <Button variant="secondary" onClick={() => navigate('/mail')}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Poçt Qutusuna Qayıt
          </Button>
        </Card>
      </div>
    );
  }

  const currentUserEmail = (user?.email || '').toLowerCase();

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast('info', `${label} kopyalandı`);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUsername.trim() || newPassword.length < 6) {
      toast('error', 'İstifadəçi adı boş ola bilməz və şifrə ən azı 6 simvol olmalıdır');
      return;
    }
    setIsCreating(true);
    try {
      const res = await mailApi.createAccount({
        username: newUsername.trim().toLowerCase(),
        password: newPassword,
        firstName: newFirstName.trim(),
        lastName: newLastName.trim(),
        role: newRole,
      });
      toast('success', res.message || 'Mail hesabı yaradıldı');
      setCreateOpen(false);
      setNewUsername('');
      setNewFirstName('');
      setNewLastName('');
      setNewRole('ADMIN');
      setNewPassword('');
      queryClient.invalidateQueries({ queryKey: ['mail-accounts'] });
    } catch (err: any) {
      toast('error', err.response?.data?.message || err.response?.data?.detail || 'Hesab yaradılmadı');
    } finally {
      setIsCreating(false);
    }
  };

  const handleEditPhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editTarget) return;
    if (editPhotoInputRef.current) editPhotoInputRef.current.value = '';
    if (!file.type.startsWith('image/')) {
      toast('error', 'Yalnız şəkil faylları (JPG, PNG, WEBP) dəstəklənir');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast('error', 'Şəkil ölçüsü maksimum 5 MB ola bilər');
      return;
    }
    setIsUploadingEditPhoto(true);
    try {
      const res = await mailApi.uploadAccountPhoto(editTarget.email, file);
      setEditTarget(res.account);
      toast('success', res.message || 'Profil şəkli yeniləndi');
      queryClient.invalidateQueries({ queryKey: ['mail-accounts'] });
      if (editTarget.email.toLowerCase() === currentUserEmail) {
        await refreshProfile();
      }
    } catch (err: any) {
      toast('error', err.response?.data?.message || err.response?.data?.detail || 'Profil şəkli yüklənmədi');
    } finally {
      setIsUploadingEditPhoto(false);
    }
  };

  const handleDeleteEditPhoto = async () => {
    if (!editTarget) return;
    setIsDeletingEditPhoto(true);
    try {
      const res = await mailApi.deleteAccountPhoto(editTarget.email);
      setEditTarget(res.account);
      toast('success', res.message || 'Profil şəkli silindi');
      queryClient.invalidateQueries({ queryKey: ['mail-accounts'] });
      if (editTarget.email.toLowerCase() === currentUserEmail) {
        await refreshProfile();
      }
    } catch (err: any) {
      toast('error', err.response?.data?.message || err.response?.data?.detail || 'Profil şəkli silinmədi');
    } finally {
      setIsDeletingEditPhoto(false);
    }
  };

  const openEditModal = (acc: MailAccountItem) => {
    setEditTarget(acc);
    setEditFirstName(acc.firstName || '');
    setEditLastName(acc.lastName || '');
    setEditRole(acc.adminRole === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'ADMIN');
    setEditActive(acc.isActive);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setIsSavingEdit(true);
    try {
      await mailApi.updateAccount(editTarget.email, {
        firstName: editFirstName.trim(),
        lastName: editLastName.trim(),
        role: editRole,
        isActive: editActive,
      });
      toast('success', `${editTarget.email} hesabı yeniləndi`);
      setEditTarget(null);
      queryClient.invalidateQueries({ queryKey: ['mail-accounts'] });
    } catch (err: any) {
      toast('error', err.response?.data?.message || err.response?.data?.detail || 'Yeniləmə alınmadı');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwTarget || resetPw.length < 6) {
      toast('error', 'Yeni şifrə ən azı 6 simvol olmalıdır');
      return;
    }
    setIsResettingPw(true);
    try {
      const res = await mailApi.resetAccountPassword(pwTarget.email, resetPw);
      toast('success', res.message || 'Şifrə yeniləndi');
      setPwTarget(null);
      setResetPw('');
    } catch (err: any) {
      toast('error', err.response?.data?.message || err.response?.data?.detail || 'Şifrə yenilənmədi');
    } finally {
      setIsResettingPw(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const res = await mailApi.deleteAccount(deleteTarget.email);
      toast('success', res.message || 'Mail hesabı silindi');
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: ['mail-accounts'] });
    } catch (err: any) {
      toast('error', err.response?.data?.message || err.response?.data?.detail || 'Silinmə uğursuz oldu');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">
              Mail və Admin Hesabları
            </h2>
            <Badge variant="info">@{data?.domain || 'uyol.app'}</Badge>
          </div>
          <p className="text-sm text-slate-400 mt-1">
            Yaradılan hər mail hesabı həm korporativ e-poçt, həm də admin panel girişi kimi işləyir.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="secondary" size="sm" onClick={() => navigate('/admin/accounts')}>
            <Shield className="h-4 w-4 mr-1.5" />
            Mərkəzi Hesablar (accounts.uyol.app)
          </Button>
          <Button variant="secondary" size="sm" onClick={() => navigate('/mail')}>
            <Mail className="h-4 w-4 mr-1.5" />
            Poçt Qutusu
          </Button>
          <Button
            onClick={() => {
              setNewPassword(generateStrongPassword());
              setCreateOpen(true);
            }}
          >
            <UserPlus className="h-4 w-4 mr-2" />
            Yeni Mail Hesabı
          </Button>
        </div>
      </div>

      {/* KPI Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="flex items-center gap-4">
          <div className="h-12 w-12 rounded-xl bg-brand-100 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 flex items-center justify-center">
            <Mail className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Ümumi Hesablar
            </p>
            <p className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">
              {isLoading ? '—' : data?.stats.totalAccounts ?? 0}
            </p>
          </div>
        </Card>

        <Card className="flex items-center gap-4">
          <div className="h-12 w-12 rounded-xl bg-purple-100 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 flex items-center justify-center">
            <Crown className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Super Adminlər
            </p>
            <p className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">
              {isLoading ? '—' : data?.stats.superAdminCount ?? 0}
            </p>
          </div>
        </Card>

        <Card className="flex items-center gap-4">
          <div className="h-12 w-12 rounded-xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
            <Shield className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Adminlər
            </p>
            <p className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">
              {isLoading ? '—' : data?.stats.adminCount ?? 0}
            </p>
          </div>
        </Card>

        <Card className="flex items-center gap-4">
          <div className="h-12 w-12 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <HardDrive className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Yaddaş / Məktub
            </p>
            <p className="text-lg font-extrabold text-slate-900 dark:text-slate-50">
              {isLoading
                ? '—'
                : `${formatBytes(data?.stats.totalStorageBytes ?? 0)}`}
            </p>
            {!isLoading && (
              <p className="text-xs text-slate-400">
                {data?.stats.totalMessages ?? 0} məktub
              </p>
            )}
          </div>
        </Card>
      </div>

      {/* Filters & Search */}
      <Card className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="E-poçt və ya ad ilə axtar..."
            className="w-full pl-9 pr-4 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
          />
        </div>

        <div className="flex items-center gap-2">
          {(['ALL', 'SUPER_ADMIN', 'ADMIN'] as const).map((rf) => (
            <button
              key={rf}
              type="button"
              onClick={() => setRoleFilter(rf)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                roleFilter === rf
                  ? 'bg-[#DDF32C] text-[#1E1E1E] font-semibold'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {rf === 'ALL' ? 'Hamısı' : rf === 'SUPER_ADMIN' ? 'Super Admin' : 'Admin'}
            </button>
          ))}
          <button
            type="button"
            onClick={() => refetch()}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-brand-600 hover:bg-slate-50 dark:hover:bg-slate-850"
            title="Yenilə"
          >
            <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin text-brand-600' : ''}`} />
          </button>
        </div>
      </Card>

      {/* Accounts Table */}
      <div className="overflow-x-auto bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 rounded-xl shadow-sm">
        <table className="w-full border-collapse text-left text-sm text-slate-600 dark:text-slate-200">
          <thead className="bg-slate-50 dark:bg-slate-950 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="px-6 py-4">Hesab / E-poçt</th>
              <th className="px-6 py-4">Admin Rolu</th>
              <th className="px-6 py-4">Status</th>
              <th className="px-6 py-4">Poçt Statistikası</th>
              <th className="px-6 py-4 text-right">Əməliyyatlar</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-150 dark:divide-slate-800">
            {isLoading ? (
              Array.from({ length: 4 }).map((_, i) => (
                <tr key={i}>
                  <td className="px-6 py-4" colSpan={5}>
                    <Skeleton className="h-10 w-full" />
                  </td>
                </tr>
              ))
            ) : error ? (
              <tr>
                <td colSpan={5} className="px-6 py-10 text-center text-red-500 font-medium">
                  Mail hesabları yüklənərkən xəta baş verdi.
                </td>
              </tr>
            ) : filteredAccounts.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-6 py-10 text-center text-slate-400">
                  Uyğun mail hesabı tapılmadı.
                </td>
              </tr>
            ) : (
              filteredAccounts.map((acc) => {
                const isSelf = acc.email.toLowerCase() === currentUserEmail;
                return (
                  <tr
                    key={acc.email}
                    className="hover:bg-slate-50/60 dark:hover:bg-slate-850/40 transition-colors"
                  >
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div
                          className={`h-10 w-10 rounded-full overflow-hidden flex items-center justify-center font-bold text-sm shrink-0 ${
                            acc.adminRole === 'SUPER_ADMIN'
                              ? 'bg-brand-100 text-brand-700 dark:bg-brand-950 dark:text-brand-400'
                              : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-400'
                          }`}
                        >
                          {acc.profilePictureUrl ? (
                            <img
                              src={acc.profilePictureUrl}
                              alt={acc.fullName || acc.email}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            (acc.fullName || acc.email)[0].toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900 dark:text-slate-100 truncate">
                              {acc.firstName || acc.lastName ? acc.fullName : acc.username}
                            </span>
                            {isSelf && <Badge variant="slate">Siz</Badge>}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="text-xs font-mono text-brand-600 dark:text-brand-400">
                              {acc.email}
                            </span>
                            <button
                              type="button"
                              onClick={() => copyText(acc.email, 'E-poçt ünvanı')}
                              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                              title="Kopyala"
                            >
                              <Copy className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="px-6 py-4">
                      {acc.adminRole === 'SUPER_ADMIN' ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-brand-500/15 text-brand-700 dark:text-brand-300 border border-brand-500/20">
                          <Crown className="h-3.5 w-3.5" />
                          SUPER ADMIN
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
                          <Shield className="h-3.5 w-3.5" />
                          ADMIN
                        </span>
                      )}
                    </td>

                    <td className="px-6 py-4">
                      <Badge variant={acc.isActive ? 'success' : 'danger'}>
                        {acc.isActive ? 'Aktiv' : 'Deaktiv'}
                      </Badge>
                    </td>

                    <td className="px-6 py-4">
                      <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        {acc.messageCount} məktub
                      </div>
                      <div className="text-xs text-slate-400">
                        {formatBytes(acc.storageBytes)}
                      </div>
                    </td>

                    <td className="px-6 py-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => openEditModal(acc)}
                          title="Redaktə et / Rol dəyiş"
                        >
                          <Pencil className="h-3.5 w-3.5 mr-1" />
                          Redaktə
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setPwTarget(acc);
                            setResetPw(generateStrongPassword());
                          }}
                          title="Şifrəni yenilə"
                        >
                          <KeyRound className="h-3.5 w-3.5 mr-1" />
                          Şifrə
                        </Button>
                        {!isSelf && (
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => setDeleteTarget(acc)}
                            title="Hesabı sil"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Create Account Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setCreateOpen(false)}
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
          />
          <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  Yeni Mail və Admin Hesabı Yarat
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Hesab avtomatik olaraq həm mail serverdə, həm də admin paneldə yaradılacaq.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4">
              {/* Username + @uyol.app */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  E-poçt ünvanı
                </label>
                <div className="flex items-stretch rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 focus-within:ring-4 focus-within:ring-brand-500/20 focus-within:border-brand-500 overflow-hidden">
                  <input
                    type="text"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value.replace(/[^a-zA-Z0-9._-]/g, '').toLowerCase())}
                    placeholder="məs: sales, hr, info"
                    className="flex-1 px-4 py-2 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none"
                    required
                  />
                  <span className="px-3.5 py-2 bg-slate-100 dark:bg-slate-850 text-slate-600 dark:text-slate-300 text-sm font-semibold border-l border-slate-200 dark:border-slate-800 flex items-center">
                    @{data?.domain || 'uyol.app'}
                  </span>
                </div>
              </div>

              {/* First & Last Name (optional) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Ad (istəyə bağlı)"
                  placeholder="Məs: Elşən"
                  value={newFirstName}
                  onChange={(e) => setNewFirstName(e.target.value)}
                />
                <Input
                  label="Soyad (istəyə bağlı)"
                  placeholder="Məs: Əliyev"
                  value={newLastName}
                  onChange={(e) => setNewLastName(e.target.value)}
                />
              </div>

              {/* Role Selection */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Admin Panel Rolu
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setNewRole('ADMIN')}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      newRole === 'ADMIN'
                        ? 'border-brand-500 bg-brand-50/70 dark:bg-brand-950/40 ring-2 ring-brand-500/20'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-850'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold text-sm text-slate-900 dark:text-slate-100">
                      <Shield className="h-4 w-4 text-indigo-500" />
                      Admin
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      Standart admin panel icazələri və öz poçt qutusu.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setNewRole('SUPER_ADMIN')}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      newRole === 'SUPER_ADMIN'
                        ? 'border-brand-500 bg-brand-50/70 dark:bg-brand-950/40 ring-2 ring-brand-500/20'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-850'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold text-sm text-slate-900 dark:text-slate-100">
                      <Crown className="h-4 w-4 text-brand-500" />
                      Super Admin
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      Tam səlahiyyət + yeni mail hesabı yaratma və idarəetmə.
                    </p>
                  </button>
                </div>
              </div>

              {/* Password with Generator */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Şifrə (min. 6 simvol)
                  </label>
                  <button
                    type="button"
                    onClick={() => setNewPassword(generateStrongPassword())}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Güclü şifrə yarat
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showNewPw ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full px-4 py-2 pr-20 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-4 focus:ring-brand-500/20 focus:border-brand-500"
                    required
                  />
                  <div className="absolute right-2.5 top-2 flex items-center gap-1">
                    {newPassword && (
                      <button
                        type="button"
                        onClick={() => copyText(newPassword, 'Şifrə')}
                        className="p-1 text-slate-400 hover:text-brand-600"
                        title="Şifrəni kopyala"
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowNewPw(!showNewPw)}
                      className="p-1 text-slate-400 hover:text-slate-600"
                    >
                      {showNewPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-150 dark:border-slate-800">
                <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
                  Ləğv et
                </Button>
                <Button type="submit" isLoading={isCreating}>
                  <UserPlus className="h-4 w-4 mr-1.5" />
                  Hesab Yarat
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Account Modal */}
      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setEditTarget(null)}
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
          />
          <div className="relative w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  Hesabı Redaktə Et
                </h3>
                <p className="text-xs font-mono text-brand-600 dark:text-brand-400 mt-0.5">
                  {editTarget.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              {/* Profile Photo Manager for Account */}
              <div className="flex items-center gap-4 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800">
                <div className="h-14 w-14 rounded-full overflow-hidden bg-brand-100 dark:bg-brand-950 text-brand-600 dark:text-brand-400 flex items-center justify-center font-bold text-lg shrink-0">
                  {editTarget.profilePictureUrl ? (
                    <img
                      src={editTarget.profilePictureUrl}
                      alt={editTarget.email}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    (editTarget.fullName || editTarget.email)[0].toUpperCase()
                  )}
                </div>
                <div className="flex-1 min-w-0 space-y-1.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Profil Şəkli
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      isLoading={isUploadingEditPhoto}
                      onClick={() => editPhotoInputRef.current?.click()}
                    >
                      <Camera className="h-3.5 w-3.5 mr-1" />
                      {editTarget.profilePictureUrl ? 'Dəyiş' : 'Yüklə'}
                    </Button>
                    {editTarget.profilePictureUrl && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        isLoading={isDeletingEditPhoto}
                        onClick={handleDeleteEditPhoto}
                        className="text-red-600 dark:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5 mr-1" />
                        Sil
                      </Button>
                    )}
                    <input
                      ref={editPhotoInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      onChange={handleEditPhotoSelect}
                      className="hidden"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Ad (istəyə bağlı)"
                  value={editFirstName}
                  onChange={(e) => setEditFirstName(e.target.value)}
                />
                <Input
                  label="Soyad (istəyə bağlı)"
                  value={editLastName}
                  onChange={(e) => setEditLastName(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Rol
                </label>
                <select
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value as 'ADMIN' | 'SUPER_ADMIN')}
                  disabled={editTarget.email.toLowerCase() === currentUserEmail}
                  className="w-full px-3.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-4 focus:ring-brand-500/20 focus:border-brand-500 disabled:opacity-60"
                >
                  <option value="ADMIN">ADMIN</option>
                  <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                </select>
              </div>

              {editTarget.email.toLowerCase() !== currentUserEmail && (
                <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 cursor-pointer">
                  <div>
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                      Admin Panel Girişi Aktivdir
                    </p>
                    <p className="text-xs text-slate-400">
                      Deaktiv edildikdə bu hesabla admin panelə giriş bağlanır.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={editActive}
                    onChange={(e) => setEditActive(e.target.checked)}
                    className="h-4 w-4 accent-brand-600 rounded"
                  />
                </label>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => setEditTarget(null)}>
                  Ləğv et
                </Button>
                <Button type="submit" isLoading={isSavingEdit}>
                  Yadda Saxla
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {pwTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setPwTarget(null)}
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
          />
          <div className="relative w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  Şifrəni Yenilə
                </h3>
                <p className="text-xs font-mono text-brand-600 dark:text-brand-400 mt-0.5">
                  {pwTarget.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPwTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleResetPassword} className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Yeni şifrə
                  </label>
                  <button
                    type="button"
                    onClick={() => setResetPw(generateStrongPassword())}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Güclü şifrə yarat
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showResetPw ? 'text' : 'password'}
                    value={resetPw}
                    onChange={(e) => setResetPw(e.target.value)}
                    className="w-full px-4 py-2 pr-20 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-4 focus:ring-brand-500/20 focus:border-brand-500"
                    required
                  />
                  <div className="absolute right-2.5 top-2 flex items-center gap-1">
                    {resetPw && (
                      <button
                        type="button"
                        onClick={() => copyText(resetPw, 'Şifrə')}
                        className="p-1 text-slate-400 hover:text-brand-600"
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowResetPw(!showResetPw)}
                      className="p-1 text-slate-400 hover:text-slate-600"
                    >
                      {showResetPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-400">
                  Yeni şifrə həm mail.uyol.app, həm də admin.uyol.app girişi üçün dərhal yenilənəcək.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => setPwTarget(null)}>
                  Ləğv et
                </Button>
                <Button type="submit" isLoading={isResettingPw}>
                  Şifrəni Yenilə
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      <ConfirmationModal
        isOpen={Boolean(deleteTarget)}
        title="Mail hesabını sil"
        message={
          deleteTarget
            ? `${deleteTarget.email} mail hesabı və admin panel girişi silinəcək. Davam etmək istədiyinizə əminsiniz?`
            : ''
        }
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
        isConfirming={isDeleting}
      />
    </div>
  );
};

export default MailAccounts;

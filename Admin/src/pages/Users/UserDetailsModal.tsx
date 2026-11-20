import React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { usersApi } from '../../api/users.api';
import { X, User, Mail, Phone, Calendar, Shield, CreditCard, MapPin, Ban, Unlock, Trash2 } from 'lucide-react';
import Skeleton from '../../components/ui/Skeleton';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../context/AuthContext';
import { WhatsAppIcon } from '../../components/icons/WhatsAppIcon';
import { getWhatsAppUrl } from '../../utils/whatsapp';

interface UserDetailsModalProps {
  isOpen: boolean;
  userId: string;
  onClose: () => void;
}

export const UserDetailsModal: React.FC<UserDetailsModalProps> = ({
  isOpen,
  userId,
  onClose,
}) => {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { user: currentUser } = useAuth();
  const isSuperAdmin = currentUser?.roles?.includes('SUPER_ADMIN');

  const { data, isLoading, error } = useQuery({
    queryKey: ['user-details', userId],
    queryFn: () => usersApi.getUserById(userId),
    enabled: isOpen && !!userId,
    retry: 1,
  });

  const blockMutation = useMutation({
    mutationFn: () => usersApi.blockUser(userId),
    onSuccess: () => {
      toast('success', 'İstifadəçi uğurla bloklandı.');
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['user-details', userId] });
    },
    onError: (err: any) => {
      toast('error', `Bloklama xətası: ${err.message || 'Bilinməyən xəta'}`);
    }
  });

  const unblockMutation = useMutation({
    mutationFn: () => usersApi.unblockUser(userId),
    onSuccess: () => {
      toast('success', 'İstifadəçi uğurla aktivləşdirildi.');
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['user-details', userId] });
    },
    onError: (err: any) => {
      toast('error', `Aktivləşdirmə xətası: ${err.message || 'Bilinməyən xəta'}`);
    }
  });

  const deleteMutation = useMutation({
    mutationFn: (reason?: string) => usersApi.deleteUser(userId, reason),
    onSuccess: () => {
      toast('success', 'İstifadəçi hesabı və aktiv biletləri uğurla ləğv edildi.');
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['deletedAccounts'] });
      queryClient.invalidateQueries({ queryKey: ['deletedUsers'] });
      onClose();
    },
    onError: (err: any) => {
      toast('error', `Silmə xətası: ${err.message || 'Bilinməyən xəta'}`);
    }
  });

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div onClick={onClose} className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" />

      {/* Modal Dialog */}
      <div className="relative w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden animate-zoom-in flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-150 dark:border-slate-800">
          <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center">
            <User className="h-5 w-5 mr-2 text-brand-500" />
            İstifadəçi Detalları
          </h3>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-650 dark:hover:text-slate-250 focus:outline-none"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {isLoading ? (
            <div className="space-y-4">
              <div className="flex items-center space-x-4">
                <Skeleton className="h-16 w-16 rounded-full" />
                <div className="space-y-2 flex-1">
                  <Skeleton className="h-5 w-1/3" />
                  <Skeleton className="h-4 w-1/4" />
                </div>
              </div>
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-32 w-full" />
            </div>
          ) : error ? (
            <div className="text-center py-8 text-red-500 space-y-2">
              <p className="font-semibold text-base">Ətraflı məlumat yüklənə bilmədi</p>
              <p className="text-xs text-slate-400">
                {(error as any).message || 'API endpoint mövcud deyil və ya xəta baş verdi (404)'}
              </p>
            </div>
          ) : data ? (
            <div className="space-y-6">
              {/* Profile Card Summary */}
              <div className="flex flex-col sm:flex-row items-center sm:items-start space-y-4 sm:space-y-0 sm:space-x-5 p-4 bg-slate-50 dark:bg-slate-950 rounded-2xl border border-slate-100 dark:border-slate-800/40">
                <div className="h-16 w-16 rounded-full bg-brand-100 text-brand-600 dark:bg-brand-950 dark:text-brand-400 flex items-center justify-center font-bold text-2xl border border-brand-200/50">
                  {data.profilePictureUrl ? (
                    <img src={data.profilePictureUrl} alt="" className="h-full w-full rounded-full object-cover" />
                  ) : (
                    data.fullName?.[0]?.toUpperCase() || 'U'
                  )}
                </div>
                <div className="text-center sm:text-left space-y-1">
                  <h4 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    {data.fullName || `${data.firstName || ''} ${data.lastName || ''}`.trim() || 'Daxil edilməyib'}
                  </h4>
                  <div className="flex flex-wrap gap-1 justify-center sm:justify-start">
                    {data.roles?.map((r, i) => (
                      <Badge key={i} variant={r === 'ADMIN' ? 'danger' : r === 'DRIVER' ? 'success' : 'info'}>
                        {r}
                      </Badge>
                    )) || <Badge variant="slate">USER</Badge>}
                  </div>
                </div>
              </div>

              {/* Data Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Personal Information section */}
                <div className="space-y-4 p-4 border border-slate-200/50 dark:border-slate-800/60 rounded-xl">
                  <h5 className="font-bold text-sm text-slate-900 dark:text-slate-100 border-b border-slate-100 dark:border-slate-850 pb-2 uppercase tracking-wide">
                    Şəxsi Məlumatlar
                  </h5>
                  <div className="space-y-3 text-sm">
                    <div className="flex items-center text-slate-700 dark:text-slate-350">
                      <Mail className="h-4.5 w-4.5 mr-2 text-slate-400" />
                      <span className="font-semibold mr-1.5">E-poçt:</span> {data.email || 'Daxil edilməyib'}
                    </div>
                    <div className="flex items-center text-slate-700 dark:text-slate-350">
                      <Phone className="h-4.5 w-4.5 mr-2 text-slate-400" />
                      <span className="font-semibold mr-1.5">Telefon:</span>
                      {data.phoneNumber ? (
                        <div className="flex items-center space-x-1.5 font-mono">
                          <span>{data.phoneNumber}</span>
                          <a
                            href={getWhatsAppUrl(data.phoneNumber, "Salam, U-Yol platformasından yazırıq.")}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="WhatsApp ilə Əlaqə"
                            className="p-1 text-emerald-600 hover:text-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 rounded-md transition-colors"
                          >
                            <WhatsAppIcon className="h-4 w-4" />
                          </a>
                        </div>
                      ) : (
                        'Daxil edilməyib'
                      )}
                    </div>
                    <div className="flex items-center text-slate-700 dark:text-slate-350">
                      <Calendar className="h-4.5 w-4.5 mr-2 text-slate-400" />
                      <span className="font-semibold mr-1.5">Doğum tarixi:</span> {data.birthDate || 'Daxil edilməyib'}
                    </div>
                    <div className="flex items-center text-slate-700 dark:text-slate-350">
                      <span className="font-semibold mr-1.5 ml-6">Cins:</span> {data.gender === 'MALE' ? 'Kişi' : data.gender === 'FEMALE' ? 'Qadın' : 'Daxil edilməyib'}
                    </div>
                  </div>
                </div>

                {/* Account & Details section */}
                <div className="space-y-4 p-4 border border-slate-200/50 dark:border-slate-800/60 rounded-xl">
                  <h5 className="font-bold text-sm text-slate-900 dark:text-slate-100 border-b border-slate-100 dark:border-slate-850 pb-2 uppercase tracking-wide">
                    Hesab Məlumatları
                  </h5>
                  <div className="space-y-3 text-sm">
                    <div className="flex items-start sm:items-center text-slate-700 dark:text-slate-350">
                      <Shield className="h-4.5 w-4.5 mr-2 mt-0.5 sm:mt-0 text-slate-400 flex-shrink-0" />
                      <span className="font-semibold mr-1.5 flex-shrink-0">Hesab UID:</span>
                      <span className="font-mono text-xs select-all break-all">{data.uid}</span>
                    </div>
                    <div className="flex items-center text-slate-700 dark:text-slate-350">
                      <CreditCard className="h-4.5 w-4.5 mr-2 text-slate-400" />
                      <span className="font-semibold mr-1.5">FIN Kod:</span> {data.finCode || 'Daxil edilməyib'}
                    </div>
                    <div className="flex items-center text-slate-700 dark:text-slate-350">
                      <MapPin className="h-4.5 w-4.5 mr-2 text-slate-400" />
                      <span className="font-semibold mr-1.5">Ünvan:</span> {data.address || 'Daxil edilməyib'}
                    </div>
                    <div className="flex items-center text-slate-700 dark:text-slate-350">
                      <span className="font-semibold mr-1.5 ml-6">Sürücüdür?</span> {data.isDriver ? 'Bəli' : 'Xeyr'}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-center text-slate-400 py-8">Məlumat mövcud deyil</p>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-150 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-950">
          <div className="flex items-center gap-2">
            {data && !isLoading && !error && (
              <>
                {!(data.accountLocked === true || data.isAccountNonLocked === false) ? (
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      if (window.confirm('Bu istifadəçini bloklamaq istədiyinizdən əminsiniz? Bütün aktiv seansları sonlandırılacaq.')) {
                        blockMutation.mutate();
                      }
                    }}
                    isLoading={blockMutation.isPending}
                    className="flex items-center"
                  >
                    <Ban className="h-4 w-4 mr-1.5" />
                    Blokla
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      if (window.confirm('Bu istifadəçinin blokunu açmaq istədiyinizdən əminsiniz?')) {
                        unblockMutation.mutate();
                      }
                    }}
                    isLoading={unblockMutation.isPending}
                    className="flex items-center bg-emerald-600 hover:bg-emerald-700 border-emerald-600 hover:border-emerald-700 text-white"
                  >
                    <Unlock className="h-4 w-4 mr-1.5" />
                    Blokdan çıxart
                  </Button>
                )}
                {isSuperAdmin && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="border-red-300 text-red-650 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/20 flex items-center"
                    onClick={() => {
                      const reason = window.prompt(
                        'Bu istifadəçini tamamilə silmək istədiyinizdən əminsiniz? Bütün aktiv bilet və bağlamaları ləğv ediləcək.\n\nSilinmə səbəbini daxil edin:',
                        'Qaydaların kobud pozulması'
                      );
                      if (reason !== null) {
                        deleteMutation.mutate(reason.trim() || undefined);
                      }
                    }}
                    isLoading={deleteMutation.isPending}
                  >
                    <Trash2 className="h-4 w-4 mr-1.5" />
                    Sil
                  </Button>
                )}
              </>
            )}
          </div>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Bağla
          </Button>
        </div>
      </div>
    </div>
  );
};
export default UserDetailsModal;

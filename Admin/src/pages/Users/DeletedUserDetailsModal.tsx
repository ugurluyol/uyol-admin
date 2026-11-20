import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ocmApi } from '../../api/ocm.api';
import { AdminDeletedUserItemDto } from '../../types/user';
import { X, User, AlertTriangle, Calendar, Phone, Mail, Clock, Ticket, Package, Route, CheckCircle, Ban, AlertCircle } from 'lucide-react';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Skeleton from '../../components/ui/Skeleton';
import { WhatsAppIcon } from '../../components/icons/WhatsAppIcon';
import { getWhatsAppUrl } from '../../utils/whatsapp';

interface DeletedUserDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: AdminDeletedUserItemDto | null;
  targetType: 'USERS' | 'DRIVERS';
}

export const DeletedUserDetailsModal: React.FC<DeletedUserDetailsModalProps> = ({
  isOpen,
  onClose,
  user,
  targetType,
}) => {
  const [activeTab, setActiveTab] = useState<'orders' | 'info'>('orders');

  const { data: ordersData, isLoading: isLoadingOrders } = useQuery({
    queryKey: ['deletedUserOrders', user?.uid],
    queryFn: () => {
      if (!user?.uid) return null;
      return ocmApi.getCustomerOrders(user.uid, { page: 0, size: 50 });
    },
    enabled: isOpen && !!user?.uid,
    retry: 1,
  });

  if (!isOpen || !user) return null;

  const formatDate = (isoString?: string) => {
    if (!isoString) return '-';
    try {
      const d = new Date(isoString);
      if (isNaN(d.getTime())) return isoString;
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      const hours = String(d.getHours()).padStart(2, '0');
      const minutes = String(d.getMinutes()).padStart(2, '0');
      return `${day}.${month}.${year}, ${hours}:${minutes}`;
    } catch {
      return isoString;
    }
  };

  const orders = ordersData?.content || [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div onClick={onClose} className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" />

      {/* Modal Card */}
      <div className="relative w-full max-w-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden animate-zoom-in flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-150 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="flex items-center space-x-3">
            <div className="h-10 w-10 rounded-full bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400 flex items-center justify-center font-bold text-lg">
              {user.fullName?.[0]?.toUpperCase() || user.firstName?.[0]?.toUpperCase() || 'U'}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {user.fullName || `${user.firstName || ''} ${user.lastName || ''}`.trim() || 'İstifadəçi'}
                </h3>
                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                  Hesab Silinib
                </span>
              </div>
              <p className="text-xs text-slate-400 font-mono">UID: {user.uid}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-650 dark:hover:text-slate-250 p-1.5 rounded-lg hover:bg-slate-200/50 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Deletion Reason & Audit Banner */}
        <div className="px-6 py-3.5 bg-rose-50/70 dark:bg-rose-950/20 border-b border-rose-100 dark:border-rose-900/30">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div className="flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-rose-900 dark:text-rose-300 uppercase tracking-wide">
                  Silinmə Səbəbi:
                </span>
                <span className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {user.deletedReason || 'Səbəb qeyd edilməyib'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
                <span>
                  <strong>Silinmə Tarixi:</strong> {formatDate(user.deletedAt)}
                </span>
                <span>
                  <strong>Silən Tərəf:</strong>{' '}
                  <Badge variant={user.deletedBy === 'ADMIN' ? 'warning' : 'slate'}>
                    {user.deletedBy || 'USER'}
                  </Badge>
                </span>
                {user.registeredAt && (
                  <span>
                    <strong>Qeydiyyat:</strong> {formatDate(user.registeredAt)}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-4 px-6 pt-3 border-b border-slate-150 dark:border-slate-800 bg-white dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`pb-3 text-sm font-semibold border-b-2 transition-all flex items-center gap-2 ${
              activeTab === 'orders'
                ? 'border-rose-500 text-rose-600 dark:text-rose-400'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Route className="h-4 w-4" />
            <span>Gedişlər və Biletlər ({orders.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('info')}
            className={`pb-3 text-sm font-semibold border-b-2 transition-all flex items-center gap-2 ${
              activeTab === 'info'
                ? 'border-rose-500 text-rose-600 dark:text-rose-400'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <User className="h-4 w-4" />
            <span>Şəxsi Məlumatlar</span>
          </button>
        </div>

        {/* Modal Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {activeTab === 'orders' ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <p>İstifadəçinin keçmiş tamamlanmış gedişləri və hesab silinərkən ləğv edilən aktiv biletləri:</p>
                <span className="font-semibold">{orders.length} qeyd tapıldı</span>
              </div>

              {isLoadingOrders ? (
                <div className="space-y-3">
                  <Skeleton className="h-16 w-full rounded-xl" />
                  <Skeleton className="h-16 w-full rounded-xl" />
                  <Skeleton className="h-16 w-full rounded-xl" />
                </div>
              ) : orders.length === 0 ? (
                <div className="text-center py-12 px-4 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl bg-slate-50/50 dark:bg-slate-950/50">
                  <Ticket className="h-10 w-10 mx-auto text-slate-300 dark:text-slate-600 mb-2" />
                  <h4 className="text-sm font-bold text-slate-700 dark:text-slate-300">
                    Sifariş və ya gediş tapılmadı
                  </h4>
                  <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                    Bu profil üzrə bazada qeydə alınmış gediş yoxdur və ya backend-də silinmiş istifadəçi biletlərinin OCM sifarişlər endpointinə tam inteqrasiyası tamamlanmalıdır.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {orders.map((order) => {
                    const isCancelled = order.status === 'CANCELLED';
                    const isCompleted = order.status === 'COMPLETED';

                    return (
                      <div
                        key={order.uid}
                        className={`p-4 rounded-xl border transition-all ${
                          isCancelled
                            ? 'bg-rose-50/40 dark:bg-rose-950/10 border-rose-200/60 dark:border-rose-900/40'
                            : isCompleted
                            ? 'bg-emerald-50/30 dark:bg-emerald-950/10 border-emerald-200/50 dark:border-emerald-900/30'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                          <div className="flex items-center gap-2">
                            {order.orderType === 'PACKAGE' ? (
                              <Package className="h-4.5 w-4.5 text-amber-500" />
                            ) : (
                              <Ticket className="h-4.5 w-4.5 text-brand-500" />
                            )}
                            <span className="font-bold text-sm text-slate-900 dark:text-slate-100">
                              {order.route || 'Marşrut göstərilməyib'}
                            </span>
                            <span className="text-xs font-mono text-slate-400">
                              {order.referenceNumber ? `№ ${order.referenceNumber}` : ''}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            {isCancelled ? (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                                <Ban className="h-3 w-3 mr-1" />
                                Ləğv edildi (Hesab Silinib)
                              </span>
                            ) : isCompleted ? (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                                <CheckCircle className="h-3 w-3 mr-1" />
                                Tamamlandı
                              </span>
                            ) : (
                              <Badge variant="info">{order.status}</Badge>
                            )}
                          </div>
                        </div>

                        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between text-xs text-slate-500 dark:text-slate-400 gap-2">
                          <div className="flex items-center gap-4">
                            {order.driverName && (
                              <span>
                                <strong>Sürücü:</strong> {order.driverName}
                              </span>
                            )}
                            <span>
                              <strong>Tarix:</strong> {formatDate(order.createdAt)}
                            </span>
                          </div>

                          {typeof order.totalAmount === 'number' && (
                            <span className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                              {order.totalAmount.toFixed(2)} AZN
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200/60 dark:border-slate-800/60 space-y-3">
                  <h5 className="font-bold text-xs uppercase tracking-wider text-slate-400">Əlaqə Məlumatları</h5>
                  
                  <div className="space-y-2 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Telefon:</span>
                      {user.phoneNumber ? (
                        <div className="flex items-center gap-1.5 font-mono font-medium">
                          <span>{user.phoneNumber}</span>
                          <a
                            href={getWhatsAppUrl(user.phoneNumber, 'Salam, U-Yol platformasından yazırıq.')}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1 text-emerald-600 hover:bg-emerald-50 rounded"
                          >
                            <WhatsAppIcon className="h-4 w-4" />
                          </a>
                        </div>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Email:</span>
                      <span className="font-medium text-slate-800 dark:text-slate-200">{user.email || '-'}</span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Rol:</span>
                      <Badge variant={user.role === 'DRIVER' ? 'success' : 'slate'}>{user.role || 'USER'}</Badge>
                    </div>
                  </div>
                </div>

                <div className="p-4 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200/60 dark:border-slate-800/60 space-y-3">
                  <h5 className="font-bold text-xs uppercase tracking-wider text-slate-400">Hesab Vəziyyəti</h5>
                  
                  <div className="space-y-2 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Hesab Statusu:</span>
                      <span className="text-rose-600 font-bold">Silinmiş (Deaktiv)</span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Silinmə Tarixi:</span>
                      <span className="font-medium text-slate-800 dark:text-slate-200">{formatDate(user.deletedAt)}</span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Silən Tərəf:</span>
                      <span className="font-medium text-slate-800 dark:text-slate-200">{user.deletedBy || 'USER'}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-4 bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-900/30 rounded-xl flex items-start gap-3">
                <AlertCircle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <p className="text-xs text-amber-800 dark:text-amber-300">
                  <strong>Qeyd:</strong> Bu profil silindiyi üçün istifadəçi artıq tətbiqə daxil ola bilməz. Lakin istifadəçinin keçmişdə tamamlanmış bütün gedişləri və maliyyə hesabatları hüquqi və analitik audit üçün bazada qorunub saxlanılır.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-150 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between">
          <span className="text-xs text-slate-400 font-mono">
            {targetType === 'DRIVERS' ? 'Sürücü Arxivi' : 'Sərnişin Arxivi'}
          </span>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Bağla
          </Button>
        </div>
      </div>
    </div>
  );
};


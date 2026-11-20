import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { notificationsApi, SendNotificationRequest } from '../../api/notifications.api';
import { useToast } from '../../components/ui/Toast';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { 
  Bell, 
  Send, 
  User, 
  Users, 
  AlertTriangle,
  Info
} from 'lucide-react';

export const Notifications: React.FC = () => {
  const { toast } = useToast();
  
  const [targetType, setTargetType] = useState<'individual' | 'bulk'>('bulk');
  const [targetUserUid, setTargetUserUid] = useState('');
  const [targetRole, setTargetRole] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [formError, setFormError] = useState('');

  const sendMutation = useMutation({
    mutationFn: notificationsApi.sendNotification,
    onSuccess: () => {
      toast('success', 'Bildiriş uğurla göndərildi.');
      // Reset form fields
      setTitle('');
      setBody('');
      setTargetUserUid('');
      setFormError('');
    },
    onError: (err: any) => {
      toast('error', `Bildiriş göndərilərkən xəta: ${err.response?.data?.message || err.message || 'Bilinməyən xəta'}`);
    }
  });

  const handleSendNotification = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!title.trim() || !body.trim()) {
      setFormError('Zəhmət olmasa başlıq və məzmun sahələrini doldurun.');
      return;
    }

    if (targetType === 'individual' && !targetUserUid.trim()) {
      setFormError('Zəhmət olmasa hədəf istifadəçinin UID-sini daxil edin.');
      return;
    }

    const confirmMsg = targetType === 'bulk'
      ? `Diqqət! Bu bildiriş ${
          targetRole === 'DRIVER' 
            ? 'bütün sürücülərə' 
            : targetRole === 'USER' 
            ? 'bütün sərnişinlərə' 
            : targetRole === 'ADMIN'
            ? 'bütün adminlərə'
            : 'SİSTEMDƏKİ BÜTÜN İSTİFADƏÇİLƏRƏ'
        } push və in-app bildiriş olaraq göndəriləcək. Davam etmək istədiyinizdən əminsiniz?`
      : 'Bu bildiriş fərdi istifadəçiyə göndəriləcək. Davam edilsin?';

    if (!window.confirm(confirmMsg)) {
      return;
    }

    const payload: SendNotificationRequest = {
      title: title.trim(),
      content: body.trim()
    };

    if (targetType === 'individual') {
      payload.targetUserUid = targetUserUid.trim();
    } else {
      // If targetRole is empty, send to everyone
      payload.targetRole = targetRole || undefined;
    }

    sendMutation.mutate(payload);
  };

  return (
    <div className="space-y-6 max-w-3xl mx-auto animate-fade-in">
      {/* Header Section */}
      <div>
        <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 flex items-center">
          <Bell className="h-6 w-6 mr-2.5 text-brand-600 dark:text-brand-400" />
          Bildiriş Göndərmə Paneli
        </h2>
        <p className="text-sm text-slate-400 mt-1">
          Fərdi istifadəçilərə və ya müəyyən rollara malik qruplara kütləvi push və in-app bildirişlər göndərilməsi.
        </p>
      </div>

      <Card className="p-6 space-y-6">
        {/* Toggle Target Type */}
        <div className="grid grid-cols-2 p-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200/50 dark:border-slate-850 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setTargetType('bulk');
              setFormError('');
            }}
            className={`flex items-center justify-center py-2.5 rounded-lg text-sm font-semibold transition-all focus:outline-none ${
              targetType === 'bulk'
                ? 'bg-white dark:bg-slate-900 text-brand-700 dark:text-brand-400 shadow-sm border border-slate-100 dark:border-slate-800'
                : 'text-slate-500 hover:text-slate-750 dark:hover:text-slate-300'
            }`}
          >
            <Users className="h-4.5 w-4.5 mr-2" />
            Kütləvi Bildiriş (Group)
          </button>
          <button
            type="button"
            onClick={() => {
              setTargetType('individual');
              setFormError('');
            }}
            className={`flex items-center justify-center py-2.5 rounded-lg text-sm font-semibold transition-all focus:outline-none ${
              targetType === 'individual'
                ? 'bg-white dark:bg-slate-900 text-brand-700 dark:text-brand-400 shadow-sm border border-slate-100 dark:border-slate-800'
                : 'text-slate-500 hover:text-slate-750 dark:hover:text-slate-300'
            }`}
          >
            <User className="h-4.5 w-4.5 mr-2" />
            Fərdi Bildiriş (User)
          </button>
        </div>

        {/* Warning Banner for Bulk Notifications */}
        {targetType === 'bulk' && (
          <div className="p-4 bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/40 dark:border-amber-900/30 rounded-xl flex items-start space-x-3">
            <AlertTriangle className="h-5 w-5 text-amber-550 flex-shrink-0 mt-0.5" />
            <div className="text-xs text-amber-800 dark:text-amber-400 space-y-1">
              <p className="font-bold uppercase tracking-wider">Kütləvi Bildiriş Xəbərdarlığı</p>
              <p>Bu seçim sistemdəki müvafiq rola malik olan bütün istifadəçilərin mobil cihazlarına birbaşa push bildiriş göndərəcəkdir. Zəhmət olmasa başlığı və məzmunu diqqətlə yoxlayın.</p>
            </div>
          </div>
        )}

        <form onSubmit={handleSendNotification} className="space-y-4">
          {formError && (
            <div className="p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-lg text-sm text-red-650 dark:text-red-400 flex items-start">
              <AlertTriangle className="h-5 w-5 mr-2 flex-shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Conditional Target Input */}
          {targetType === 'individual' ? (
            <Input
              label="Hədəf İstifadəçi UID (targetUserUid)"
              placeholder="İstifadəçinin UID kodunu daxil edin (məs: 01a019f3-...)"
              value={targetUserUid}
              onChange={(e) => setTargetUserUid(e.target.value)}
              required
            />
          ) : (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Hədəf Rollar (Target Role)
              </label>
              <select
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                className="w-full px-4 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:ring-brand-500/20 focus:border-brand-500 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-4 transition-all duration-200"
              >
                <option value="">Bütün istifadəçilər (Push to All)</option>
                <option value="USER">Yalnız Sərnişinlər (USER)</option>
                <option value="DRIVER">Yalnız Sürücülər (DRIVER)</option>
                <option value="ADMIN">Yalnız Adminlər (ADMIN)</option>
                <option value="SUPER_ADMIN">Yalnız Super Adminlər (SUPER_ADMIN)</option>
              </select>
            </div>
          )}

          {/* Title Input */}
          <Input
            label="Bildiriş Başlığı (Title)"
            placeholder="Bildirişin qısa başlığı..."
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            maxLength={60}
          />

          {/* Body Textarea */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Bildiriş Məzmunu (Body)
            </label>
            <textarea
              placeholder="İstifadəçinin ekranında göstəriləcək tam məzmun..."
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={4}
              maxLength={250}
              className="w-full px-4 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-4 focus:ring-brand-500/20 focus:border-brand-500 transition-all duration-200 resize-none"
              required
            />
            <div className="flex items-center justify-between text-xxs text-slate-400 px-1">
              <span className="flex items-center"><Info className="h-3 w-3 mr-1" /> Maksimal 250 simvol tövsiyə olunur.</span>
              <span>{body.length}/250</span>
            </div>
          </div>

          {/* Action Submission */}
          <div className="pt-4 border-t border-slate-150 dark:border-slate-800 flex items-center justify-end">
            <Button
              type="submit"
              isLoading={sendMutation.isPending}
              className="flex items-center px-5 py-2.5"
            >
              <Send className="h-4 w-4 mr-2" />
              Bildirişi Göndər
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
};

export default Notifications;

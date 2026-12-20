import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  MessageCircle,
  Bell,
  Sliders,
  CheckCircle2,
  AlertCircle,
  Send,
  Unlink,
  RefreshCw,
  Copy,
  Save,
  Shield,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  EmployeeNotificationSettings,
  tasksApi,
  TaskMeResponse,
  TeamMember,
  WorkspaceSettings,
} from '../../api/tasks.api';
import Button from '../../components/ui/Button';
import { useToast } from '../../components/ui/Toast';
import { formatBakuDateTime, NOTIFICATION_EVENT_LABELS_AZ } from './tasksConfig';

interface TaskSettingsViewProps {
  me?: TaskMeResponse;
  team: TeamMember[];
  workspaceSettings?: WorkspaceSettings;
}

export const TaskSettingsView: React.FC<TaskSettingsViewProps> = ({ me, team, workspaceSettings }) => {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const canConfigureBot = Boolean(me?.canConfigureBot);

  const [tab, setTab] = useState<'whatsapp' | 'my_notifications' | 'general'>(
    canConfigureBot ? 'whatsapp' : 'my_notifications'
  );

  // Employee self WhatsApp link state
  const [myPhone, setMyPhone] = useState('');
  const [otpResult, setOtpResult] = useState<{ code: string; phone: string; instruction: string } | null>(null);

  // Personal notification settings
  const { data: myNotif } = useQuery({
    queryKey: ['my-task-notif-settings'],
    queryFn: tasksApi.getNotificationSettings,
  });
  const [notifForm, setNotifForm] = useState<EmployeeNotificationSettings | null>(null);
  useEffect(() => {
    if (myNotif) setNotifForm(myNotif);
  }, [myNotif]);

  // Workspace settings local copy
  const [wsForm, setWsForm] = useState<WorkspaceSettings | null>(null);
  const [newCategory, setNewCategory] = useState('');
  useEffect(() => {
    if (workspaceSettings) setWsForm(workspaceSettings);
  }, [workspaceSettings]);

  // WhatsApp Bot Admin queries
  const { data: waStatus, refetch: refetchWaStatus } = useQuery({
    queryKey: ['wa-bot-status'],
    queryFn: tasksApi.getWhatsAppStatus,
    enabled: canConfigureBot,
  });

  const { data: waTemplates = [] } = useQuery({
    queryKey: ['wa-bot-templates'],
    queryFn: tasksApi.getWhatsAppTemplates,
    enabled: canConfigureBot,
  });

  const [logFilter, setLogFilter] = useState<'all' | 'failed' | 'unrecognized' | 'inbound' | 'outbound'>('all');
  const { data: waLogs = [], refetch: refetchLogs } = useQuery({
    queryKey: ['wa-bot-logs', logFilter],
    queryFn: () => tasksApi.getWhatsAppLogs(logFilter),
    enabled: canConfigureBot,
  });

  const [testPhone, setTestPhone] = useState('+994');
  const [testMsg, setTestMsg] = useState('UYOL Tapşırıq Botu test mesajı ✅');

  // Mutations
  const saveWsMut = useMutation({
    mutationFn: (payload: Partial<WorkspaceSettings>) => tasksApi.updateSettings(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks-settings'] });
      queryClient.invalidateQueries({ queryKey: ['wa-bot-status'] });
      toast('success', 'Ayarlar yadda saxlanıldı');
    },
    onError: (e: any) => toast('error', e?.response?.data?.detail || 'Ayarlar saxlanmadı'),
  });

  const saveMyNotifMut = useMutation({
    mutationFn: (payload: EmployeeNotificationSettings) => tasksApi.updateNotificationSettings(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my-task-notif-settings'] });
      toast('success', 'Bildiriş ayarlarınız yeniləndi');
    },
    onError: () => toast('error', 'Bildiriş ayarları saxlanmadı'),
  });

  const linkMut = useMutation({
    mutationFn: ({ phone, employeeId }: { phone: string; employeeId?: number }) =>
      tasksApi.initiateWhatsAppLink(phone, employeeId),
    onSuccess: (res) => {
      setOtpResult({ code: res.verificationCode, phone: res.phoneE164, instruction: res.instruction });
      queryClient.invalidateQueries({ queryKey: ['tasks-team'] });
      queryClient.invalidateQueries({ queryKey: ['tasks-me'] });
      toast('success', '6 rəqəmli təsdiq kodu yaradıldı (10 dəq etibarlıdır)');
    },
    onError: (e: any) => toast('error', e?.response?.data?.detail || 'Kod yaradılmadı'),
  });

  const unlinkMut = useMutation({
    mutationFn: (employeeId: number) => tasksApi.disconnectWhatsAppLink(employeeId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks-team'] });
      queryClient.invalidateQueries({ queryKey: ['tasks-me'] });
      queryClient.invalidateQueries({ queryKey: ['wa-bot-status'] });
      toast('success', 'WhatsApp əlaqəsi kəsildi');
    },
    onError: (e: any) => toast('error', e?.response?.data?.detail || 'Əlaqə kəsilmədi'),
  });

  const testMsgMut = useMutation({
    mutationFn: () => tasksApi.sendWhatsAppTest(testPhone, testMsg),
    onSuccess: (res) => {
      refetchLogs();
      if (res.ok) toast('success', 'Test mesajı göndərildi');
      else toast('error', res.error || 'Mesaj göndərilmədi');
    },
    onError: (e: any) => toast('error', e?.response?.data?.detail || 'Xəta baş verdi'),
  });

  const tplMut = useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) => tasksApi.updateWhatsAppTemplate(id, { status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['wa-bot-templates'] });
      toast('success', 'Template statusu yeniləndi');
    },
  });

  return (
    <div className="space-y-5">
      {/* Settings sub-tabs */}
      <div className="flex flex-wrap gap-2">
        {canConfigureBot && (
          <button
            type="button"
            onClick={() => setTab('whatsapp')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
              tab === 'whatsapp'
                ? 'bg-emerald-600 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <MessageCircle className="h-4 w-4" /> WhatsApp Bot İdarəsi
          </button>
        )}
        <button
          type="button"
          onClick={() => setTab('my_notifications')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
            tab === 'my_notifications'
              ? 'bg-[#DDF32C] text-[#1E1E1E]'
              : 'bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] text-[#3A3A3A] dark:text-[#CCCCCC]'
          }`}
        >
          <Bell className="h-4 w-4" /> Bildirişlərim & WhatsApp Qoşulmam
        </button>
        {canConfigureBot && (
          <button
            type="button"
            onClick={() => setTab('general')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
              tab === 'general'
                ? 'bg-[#DDF32C] text-[#1E1E1E]'
                : 'bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] text-[#3A3A3A] dark:text-[#CCCCCC]'
            }`}
          >
            <Sliders className="h-4 w-4" /> Ümumi, Statuslar & İcazələr
          </button>
        )}
      </div>

      {/* TAB 1: WHATSAPP BOT MANAGEMENT */}
      {tab === 'whatsapp' && canConfigureBot && (
        <div className="space-y-5">
          {/* Status Banner + Global Switch */}
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div
                  className={`p-3 rounded-2xl ${
                    waStatus?.connectionStatus === 'active'
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                  }`}
                >
                  {waStatus?.connectionStatus === 'active' ? (
                    <CheckCircle2 className="h-6 w-6" />
                  ) : (
                    <AlertCircle className="h-6 w-6" />
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Meta WhatsApp Business Cloud API ({waStatus?.apiVersion || 'v21.0'})
                    </h3>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        waStatus?.connectionStatus === 'active'
                          ? 'bg-emerald-100 text-emerald-700'
                          : waStatus?.connectionStatus === 'disabled'
                          ? 'bg-slate-200 text-slate-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {waStatus?.connectionStatus === 'active'
                        ? 'Aktiv'
                        : waStatus?.connectionStatus === 'disabled'
                        ? 'Söndürülüb'
                        : 'Açarlar gözlənilir'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Webhook URL:{' '}
                    <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px]">
                      {waStatus?.webhookUrl || 'https://admin.uyol.app/webhooks/whatsapp'}
                    </code>{' '}
                    · Son webhook: <strong>{formatBakuDateTime(waStatus?.lastWebhookAt)}</strong>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <Button size="sm" variant="secondary" onClick={() => refetchWaStatus()}>
                  <RefreshCw className="h-3.5 w-3.5 mr-1" /> Yenilə
                </Button>
                {wsForm && (
                  <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={wsForm.botEnabled}
                      onChange={(e) => {
                        const next = { ...wsForm, botEnabled: e.target.checked };
                        setWsForm(next);
                        saveWsMut.mutate({ botEnabled: e.target.checked });
                      }}
                      className="rounded text-emerald-600"
                    />
                    Bot qlobal aktivdir
                  </label>
                )}
              </div>
            </div>

            {/* Mini metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950">
                <span className="text-slate-400">Təsdiqlənmiş nömrə</span>
                <p className="text-lg font-extrabold text-slate-900 dark:text-white">{waStatus?.verifiedLinks ?? 0}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950">
                <span className="text-slate-400">Gözləyən kod</span>
                <p className="text-lg font-extrabold text-amber-600">{waStatus?.pendingLinks ?? 0}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950">
                <span className="text-slate-400">Son 24s mesaj</span>
                <p className="text-lg font-extrabold text-slate-900 dark:text-white">{waStatus?.messagesLast24h ?? 0}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950">
                <span className="text-slate-400">Uğursuz (24s)</span>
                <p className="text-lg font-extrabold text-red-600">{waStatus?.failedLast24h ?? 0}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950">
                <span className="text-slate-400">Anlaşılmayan (24s)</span>
                <p className="text-lg font-extrabold text-purple-600">{waStatus?.unrecognizedLast24h ?? 0}</p>
              </div>
            </div>

            {/* Test Message Box */}
            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <input
                type="text"
                value={testPhone}
                onChange={(e) => setTestPhone(e.target.value)}
                placeholder="+994501234567"
                className="w-44 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
              <input
                type="text"
                value={testMsg}
                onChange={(e) => setTestMsg(e.target.value)}
                placeholder="Test mesajı..."
                className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
              <Button size="sm" onClick={() => testMsgMut.mutate()} disabled={testMsgMut.isPending}>
                <Send className="h-3.5 w-3.5 mr-1.5" /> Test mesajı göndər
              </Button>
            </div>
          </div>

          {/* Notification Rules & AI Modules */}
          {wsForm && (
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Bildiriş Qaydaları, Xülasə və AI Modulları</h3>
                <Button size="sm" onClick={() => saveWsMut.mutate(wsForm)} disabled={saveWsMut.isPending}>
                  <Save className="h-3.5 w-3.5 mr-1.5" /> Yadda saxla
                </Button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="block text-slate-500 mb-1">Səhər xülasəsi saatı (Bakı)</label>
                  <input
                    type="time"
                    value={wsForm.morningDigestTime}
                    onChange={(e) => setWsForm({ ...wsForm, morningDigestTime: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Default sakit saat (başlanğıc)</label>
                  <input
                    type="time"
                    value={wsForm.defaultQuietStart}
                    onChange={(e) => setWsForm({ ...wsForm, defaultQuietStart: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Default sakit saat (son)</label>
                  <input
                    type="time"
                    value={wsForm.defaultQuietEnd}
                    onChange={(e) => setWsForm({ ...wsForm, defaultQuietEnd: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div className="space-y-1.5 pt-1">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={wsForm.skipWeekendsDigest}
                      onChange={(e) => setWsForm({ ...wsForm, skipWeekendsDigest: e.target.checked })}
                    />
                    Şənbə/Bazar xülasə göndərmə
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={wsForm.reminder24hEnabled}
                      onChange={(e) => setWsForm({ ...wsForm, reminder24hEnabled: e.target.checked })}
                    />
                    24 saat xatırlatması
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={wsForm.reminder1hEnabled}
                      onChange={(e) => setWsForm({ ...wsForm, reminder1hEnabled: e.target.checked })}
                    />
                    1 saat xatırlatması
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wsForm.nluEnabled}
                    onChange={(e) => setWsForm({ ...wsForm, nluEnabled: e.target.checked })}
                    className="mt-0.5"
                  />
                  <span>
                    <strong className="block text-slate-800 dark:text-slate-100">Təbii Dil Anlayışı (LLM NLU — opsional)</strong>
                    <span className="text-slate-500">Sərbəst mətni tapşırıq qaralamasına çevirir. Həmişə istifadəçi təsdiqi tələb edir.</span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wsForm.sttEnabled}
                    onChange={(e) => setWsForm({ ...wsForm, sttEnabled: e.target.checked })}
                    className="mt-0.5"
                  />
                  <span>
                    <strong className="block text-slate-800 dark:text-slate-100">Səs Mesajı Transkripsiyası (STT — opsional)</strong>
                    <span className="text-slate-500">WhatsApp səs qeydlərini mətnə çevirib təsdiqlə tapşırıq və ya şərh kimi təklif edir.</span>
                  </span>
                </label>
              </div>

              <div>
                <p className="text-xs font-semibold text-slate-500 mb-2">WhatsApp-a göndəriləcək hadisələr:</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  {Object.entries(NOTIFICATION_EVENT_LABELS_AZ).map(([key, label]) => (
                    <label key={key} className="flex items-center gap-2 p-2 rounded-lg bg-slate-50 dark:bg-slate-950 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={wsForm.whatsappEvents[key] !== false}
                        onChange={(e) =>
                          setWsForm({
                            ...wsForm,
                            whatsappEvents: { ...wsForm.whatsappEvents, [key]: e.target.checked },
                          })
                        }
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Employee WhatsApp Links Table */}
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Əməkdaş WhatsApp Nömrələri</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400">
                    <th className="py-2 px-2">Əməkdaş</th>
                    <th className="py-2 px-2">Rol</th>
                    <th className="py-2 px-2">Nömrə (E.164)</th>
                    <th className="py-2 px-2">Status</th>
                    <th className="py-2 px-2">Son aktivlik</th>
                    <th className="py-2 px-2 text-right">Əməliyyat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {team.map((m) => (
                    <tr key={m.id}>
                      <td className="py-2.5 px-2 font-semibold text-slate-800 dark:text-slate-100">
                        {m.fullName}
                        <span className="block text-[11px] font-normal text-slate-400">{m.email}</span>
                      </td>
                      <td className="py-2.5 px-2 uppercase text-[11px] font-semibold text-slate-500">{m.taskRole}</td>
                      <td className="py-2.5 px-2 font-mono">{m.whatsapp.phoneE164 || '—'}</td>
                      <td className="py-2.5 px-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            m.whatsapp.status === 'verified'
                              ? 'bg-emerald-100 text-emerald-700'
                              : m.whatsapp.status === 'pending'
                              ? 'bg-amber-100 text-amber-700'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                          }`}
                        >
                          {m.whatsapp.status === 'verified'
                            ? 'Təsdiqlənib'
                            : m.whatsapp.status === 'pending'
                            ? 'Kod gözləyir'
                            : 'Bağlı deyil'}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-slate-500">{formatBakuDateTime(m.whatsapp.lastActivityAt)}</td>
                      <td className="py-2.5 px-2 text-right">
                        {m.whatsapp.status !== 'not_linked' && m.whatsapp.status !== 'disconnected' && (
                          <button
                            type="button"
                            onClick={() => unlinkMut.mutate(m.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 font-semibold"
                          >
                            <Unlink className="h-3.5 w-3.5" /> Əlaqəni kəs
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Meta Templates Table */}
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Meta WhatsApp Template Mesajları</h3>
              <p className="text-xs text-slate-500">
                24 saatlıq söhbət pəncərəsi bağlı olduqda bot yalnız <strong>APPROVED</strong> (Meta tərəfindən təsdiqlənmiş) şablonlardan istifadə edir.
              </p>
            </div>
            <div className="space-y-2.5">
              {waTemplates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 flex flex-wrap items-start justify-between gap-3"
                >
                  <div className="space-y-1 flex-1 min-w-[260px]">
                    <div className="flex items-center gap-2">
                      <code className="text-xs font-bold text-brand-700 dark:text-brand-300">{tpl.name}</code>
                      <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-[10px] font-semibold">
                        {tpl.category} · {tpl.language}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-300">{tpl.bodyText}</p>
                    <p className="text-[11px] text-slate-400">Dəyişənlər: {tpl.variables.join(', ')}</p>
                  </div>
                  <select
                    value={tpl.status}
                    onChange={(e) => tplMut.mutate({ id: tpl.id, status: e.target.value })}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                  >
                    <option value="PENDING_META">Meta təsdiqi gözləyir</option>
                    <option value="APPROVED">Təsdiqlənib (APPROVED)</option>
                    <option value="REJECTED">Rədd edilib</option>
                  </select>
                </div>
              ))}
            </div>
          </div>

          {/* Bot Audit Log */}
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Bot Söhbət Jurnalı (Audit)</h3>
              <div className="flex flex-wrap gap-1.5 text-xs">
                {(
                  [
                    ['all', 'Hamısı'],
                    ['failed', 'Uğursuz'],
                    ['unrecognized', 'Anlaşılmayan'],
                    ['inbound', 'Gələn'],
                    ['outbound', 'Gedən'],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setLogFilter(k)}
                    className={`px-2.5 py-1 rounded-lg font-semibold ${
                      logFilter === k
                        ? 'bg-[#DDF32C] text-[#1E1E1E]'
                        : 'bg-[#F2F2F2] dark:bg-[#333333] text-[#3A3A3A] dark:text-[#CCCCCC]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {waLogs.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">Seçilmiş filtr üzrə mesaj qeydi yoxdur.</p>
            ) : (
              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400">
                      <th className="py-2 px-2">Vaxt</th>
                      <th className="py-2 px-2">İstiqamət</th>
                      <th className="py-2 px-2">Əməkdaş / Nömrə</th>
                      <th className="py-2 px-2">Status</th>
                      <th className="py-2 px-2">Məzmun / Xəta</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {waLogs.map((l) => (
                      <tr key={l.id}>
                        <td className="py-2 px-2 whitespace-nowrap text-slate-400">{formatBakuDateTime(l.createdAt)}</td>
                        <td className="py-2 px-2 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${l.direction === 'inbound' ? 'bg-blue-100 text-blue-700' : 'bg-emerald-100 text-emerald-700'}`}>
                            {l.direction === 'inbound' ? 'Gələn' : 'Gedən'}
                          </span>
                        </td>
                        <td className="py-2 px-2 whitespace-nowrap">
                          {l.employeeName || 'Naməlum'}{' '}
                          <span className="text-slate-400 font-mono text-[11px]">({l.phoneMasked})</span>
                        </td>
                        <td className="py-2 px-2 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              l.status === 'failed'
                                ? 'bg-red-100 text-red-700'
                                : l.isUnrecognized
                                ? 'bg-purple-100 text-purple-700'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {l.isUnrecognized ? 'Anlaşılmadı' : l.status}
                          </span>
                        </td>
                        <td className="py-2 px-2 max-w-md truncate">
                          {l.preview || '—'}
                          {l.errorMessage && <span className="block text-[11px] text-red-600">{l.errorMessage}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: PERSONAL WHATSAPP LINK + NOTIFICATION CHANNELS */}
      {tab === 'my_notifications' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* WhatsApp Linking Card */}
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <MessageCircle className="h-4 w-4 text-emerald-600" /> WhatsApp Hesabımı Qoş
                </h3>
                <p className="text-xs text-slate-500">Nömrənizi E.164 formatında (+994...) daxil edib 6 rəqəmli kodla təsdiqləyin.</p>
              </div>
              {me?.whatsapp.status === 'verified' && (
                <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold">
                  Qoşuludur
                </span>
              )}
            </div>

            {me?.whatsapp.status === 'verified' ? (
              <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 space-y-2 text-xs">
                <p>
                  Təsdiqlənmiş nömrə: <strong className="font-mono">{me.whatsapp.phoneE164}</strong>
                </p>
                <p className="text-slate-500">Son aktivlik: {formatBakuDateTime(me.whatsapp.lastActivityAt)}</p>
                <Button size="sm" variant="danger" onClick={() => unlinkMut.mutate(me.actor.id)}>
                  <Unlink className="h-3.5 w-3.5 mr-1.5" /> Əlaqəni kəs
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={myPhone}
                    onChange={(e) => setMyPhone(e.target.value)}
                    placeholder="+994501234567"
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                  />
                  <Button
                    onClick={() => linkMut.mutate({ phone: myPhone })}
                    disabled={linkMut.isPending || !myPhone.trim()}
                  >
                    Kod yarat
                  </Button>
                </div>

                {otpResult && (
                  <div className="p-4 rounded-xl bg-brand-50 dark:bg-brand-950/40 border border-brand-200 dark:border-brand-800 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-brand-700 dark:text-brand-300">
                        Birdəfəlik təsdiq kodu (10 dəq etibarlıdır):
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(otpResult.code);
                          toast('success', 'Kod kopyalandı');
                        }}
                        className="inline-flex items-center gap-1 text-xs font-bold text-brand-600"
                      >
                        <Copy className="h-3.5 w-3.5" /> Kopyala
                      </button>
                    </div>
                    <p className="text-3xl font-mono font-extrabold tracking-widest text-brand-700 dark:text-brand-200">
                      {otpResult.code}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300">{otpResult.instruction}</p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Personal Notification Channels & Quiet Hours */}
          {notifForm && (
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Bildiriş Kanallarım və Sakit Saatlar</h3>
                <Button size="sm" onClick={() => saveMyNotifMut.mutate(notifForm)} disabled={saveMyNotifMut.isPending}>
                  <Save className="h-3.5 w-3.5 mr-1.5" /> Yadda saxla
                </Button>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs">
                <label className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifForm.inAppEnabled}
                    onChange={(e) => setNotifForm({ ...notifForm, inAppEnabled: e.target.checked })}
                  />
                  Panel daxilində
                </label>
                <label className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifForm.whatsappEnabled}
                    onChange={(e) => setNotifForm({ ...notifForm, whatsappEnabled: e.target.checked })}
                  />
                  WhatsApp
                </label>
                <label className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifForm.emailEnabled}
                    onChange={(e) => setNotifForm({ ...notifForm, emailEnabled: e.target.checked })}
                  />
                  Email
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs items-end">
                <label className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifForm.quietHoursEnabled}
                    onChange={(e) => setNotifForm({ ...notifForm, quietHoursEnabled: e.target.checked })}
                  />
                  Sakit saatlar aktiv
                </label>
                <div>
                  <label className="block text-slate-500 mb-1">Başlanğıc</label>
                  <input
                    type="time"
                    value={notifForm.quietStart}
                    onChange={(e) => setNotifForm({ ...notifForm, quietStart: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Bitmə</label>
                  <input
                    type="time"
                    value={notifForm.quietEnd}
                    onChange={(e) => setNotifForm({ ...notifForm, quietEnd: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifForm.morningDigestEnabled}
                  onChange={(e) => setNotifForm({ ...notifForm, morningDigestEnabled: e.target.checked })}
                />
                Səhər tapşırıq xülasəsini al
              </label>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                {Object.entries(NOTIFICATION_EVENT_LABELS_AZ).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={notifForm.events[key] !== false}
                      onChange={(e) =>
                        setNotifForm({
                          ...notifForm,
                          events: { ...notifForm.events, [key]: e.target.checked },
                        })
                      }
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: GENERAL, STATUSES, CATEGORIES & PERMISSIONS */}
      {tab === 'general' && canConfigureBot && wsForm && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Shield className="h-4 w-4 text-brand-600" /> İcazələr və Layihə Kateqoriyaları
              </h3>
              <Button size="sm" onClick={() => saveWsMut.mutate(wsForm)} disabled={saveWsMut.isPending}>
                <Save className="h-3.5 w-3.5 mr-1.5" /> Yadda saxla
              </Button>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={wsForm.employeeCanAssign}
                onChange={(e) => setWsForm({ ...wsForm, employeeCanAssign: e.target.checked })}
                className="mt-0.5"
              />
              <span>
                <strong className="block text-slate-800 dark:text-slate-100">Əməkdaş başqa əməkdaşa tapşırıq təyin edə bilsin</strong>
                <span className="text-slate-500">Bağlı olduqda əməkdaşlar yalnız özlərinə tapşırıq yarada bilər; Menecer/Admin həmişə hər kəsə təyin edə bilir.</span>
              </span>
            </label>

            <div>
              <p className="text-xs font-semibold text-slate-500 mb-2">Layihə / Kateqoriyalar:</p>
              <div className="flex flex-wrap gap-1.5 mb-3">
                {wsForm.categories.map((cat) => (
                  <span
                    key={cat}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-medium"
                  >
                    {cat}
                    <button
                      type="button"
                      onClick={() => setWsForm({ ...wsForm, categories: wsForm.categories.filter((c) => c !== cat) })}
                      className="text-slate-400 hover:text-red-500"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  placeholder="Yeni kateqoriya..."
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const clean = newCategory.trim();
                    if (clean && !wsForm.categories.includes(clean)) {
                      setWsForm({ ...wsForm, categories: [...wsForm.categories, clean] });
                      setNewCategory('');
                    }
                  }}
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Tapşırıq Statusları</h3>
            <p className="text-xs text-slate-500">Status adlarını və rənglərini istədiyiniz kimi tənzimləyə bilərsiniz:</p>
            <div className="space-y-2">
              {wsForm.statuses.map((st, idx) => (
                <div key={st.key} className="flex items-center gap-2 text-xs">
                  <input
                    type="color"
                    value={st.color}
                    onChange={(e) => {
                      const next = wsForm.statuses.slice();
                      next[idx] = { ...st, color: e.target.value };
                      setWsForm({ ...wsForm, statuses: next });
                    }}
                    className="h-8 w-8 rounded border-0 bg-transparent cursor-pointer"
                  />
                  <input
                    type="text"
                    value={st.label}
                    onChange={(e) => {
                      const next = wsForm.statuses.slice();
                      next[idx] = { ...st, label: e.target.value };
                      setWsForm({ ...wsForm, statuses: next });
                    }}
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <code className="text-[11px] text-slate-400 w-24">{st.key}</code>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

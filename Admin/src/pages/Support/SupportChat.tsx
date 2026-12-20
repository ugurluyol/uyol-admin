import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Headset,
  Search,
  Send,
  CheckCircle2,
  ArrowRightLeft,
  UserCheck,
  Clock,
  RefreshCw,
  Wifi,
  WifiOff,
  Phone,
  Car,
  User as UserIcon,
  MessageSquare,
  Info,
  X,
  Users as UsersIcon,
  ShieldAlert,
  Eye,
  UserCog,
  BarChart3,
} from 'lucide-react';
import { supportApi } from '../../api/support.api';
import { tasksApi } from '../../api/tasks.api';
import { supportSocket } from '../../services/supportSocket';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../context/AuthContext';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Skeleton from '../../components/ui/Skeleton';
import {
  SupportChatFilter,
  SupportChatSummary,
  SupportMessage,
  SupportStatus,
} from '../../types/support';

const AGENT_FILTER_TABS: { key: SupportChatFilter; label: string }[] = [
  { key: 'MINE', label: 'Mənim' },
  { key: 'WAITING', label: 'Növbədə' },
  { key: 'RESOLVED', label: 'Bağlı' },
  { key: 'ALL', label: 'Hamısı' },
];

const MONITOR_FILTER_TABS: { key: SupportChatFilter; label: string }[] = [
  { key: 'ALL', label: 'Hamısı' },
  { key: 'WAITING', label: 'Növbədə' },
  { key: 'RESOLVED', label: 'Bağlı' },
];

const QUICK_REPLIES = [
  'Salam! Sizə necə kömək edə bilərəm?',
  'Sorğunuzu yoxlayırıq, zəhmət olmasa bir neçə dəqiqə gözləyin.',
  'Gediş və ya telefon nömrənizi qeyd edə bilərsiniz?',
  'Məsələ həll olundu. Başqa sualınız varmı?',
];

const formatTime = (iso?: string | null): string => {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  if (isToday) {
    return date.toLocaleTimeString('az-AZ', { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString('az-AZ', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const getChatName = (chat: SupportChatSummary): string =>
  chat.participantName || chat.userFullName || 'İstifadəçi';

const getChatPhone = (chat: SupportChatSummary): string | undefined =>
  chat.userPhoneNumber || chat.participantPhone;

const getChatStatus = (chat: SupportChatSummary): SupportStatus =>
  (chat.supportStatus || chat.status || 'OPEN') as SupportStatus;

const getStatusBadge = (status?: SupportStatus) => {
  switch (status) {
    case 'WAITING_ADMIN':
      return {
        label: 'Gözləyir',
        classes:
          'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800/60',
      };
    case 'IN_PROGRESS':
      return {
        label: 'Aktiv',
        classes:
          'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60',
      };
    case 'RESOLVED':
      return {
        label: 'Həll edilib',
        classes:
          'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700',
      };
    default:
      return {
        label: 'Açıq',
        classes:
          'bg-[#F5FBC8] text-[#1E1E1E] dark:bg-[#2A2E14] dark:text-[#DDF32C] border-[#E4F661] dark:border-[#4A5214]',
      };
  }
};

export const SupportChat: React.FC = () => {
  const { toast } = useToast();
  const { user, isSuperAdmin } = useAuth();
  const queryClient = useQueryClient();

  // Verify Live Support access via SuperAdmin assignment table
  const { data: supportAccess, isLoading: isLoadingAccess } = useQuery({
    queryKey: ['support-access-me', user?.email],
    queryFn: () => tasksApi.getSupportAccessMe(),
    enabled: Boolean(user),
    retry: false,
  });

  const isMonitorMode = isSuperAdmin;
  const canServeSupport = !isSuperAdmin && Boolean(supportAccess?.canServeSupport);
  const canViewSupport = isMonitorMode || canServeSupport;

  const [filter, setFilter] = useState<SupportChatFilter>(isMonitorMode ? 'ALL' : 'MINE');
  const [search, setSearch] = useState('');
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [messageText, setMessageText] = useState('');
  const [showAgentManager, setShowAgentManager] = useState(false);

  // Operator availability & queue stats
  const [isAvailable, setIsAvailable] = useState(true);
  const [activeChatCount, setActiveChatCount] = useState<number>(0);
  const [maxConcurrentChats, setMaxConcurrentChats] = useState<number>(5);
  const [waitingCount, setWaitingCount] = useState<number>(0);
  const [onlineAdminCount, setOnlineAdminCount] = useState<number>(0);
  const [wsConnected, setWsConnected] = useState(false);

  const resolveDialogRef = useRef<HTMLDialogElement>(null);
  const transferDialogRef = useRef<HTMLDialogElement>(null);
  const [transferTargetUid, setTransferTargetUid] = useState('');

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (isMonitorMode && filter === 'MINE') {
      setFilter('ALL');
    }
  }, [isMonitorMode, filter]);

  useEffect(() => {
    const prev = document.title;
    document.title = 'Canlı Dəstək | U YOL Admin';
    return () => {
      document.title = prev;
    };
  }, []);

  // SuperAdmin: list team accounts to assign/unassign as live support operators
  const { data: agentCandidates = [], isLoading: isLoadingCandidates } = useQuery({
    queryKey: ['support-agent-candidates'],
    queryFn: () => tasksApi.listSupportAgents(),
    enabled: isMonitorMode,
    retry: false,
  });

  const toggleAgentMutation = useMutation({
    mutationFn: async ({ id, assign }: { id: number; assign: boolean }) => {
      if (assign) await tasksApi.assignSupportAgent(id);
      else await tasksApi.removeSupportAgent(id);
    },
    onSuccess: (_res, vars) => {
      queryClient.invalidateQueries({ queryKey: ['support-agent-candidates'] });
      toast(
        'success',
        vars.assign
          ? 'Əməkdaş Canlı Dəstək operatoru kimi təyin edildi'
          : 'Əməkdaşın Canlı Dəstək icazəsi ləğv edildi'
      );
    },
    onError: (err: any) => {
      toast('error', err?.response?.data?.detail || 'Əməliyyat zamanı xəta baş verdi');
    },
  });

  // Fetch support chats for active filter
  const {
    data: rawChats = [],
    isLoading: isLoadingChats,
    error: chatsError,
    refetch: refetchChats,
    isFetching: isFetchingChats,
  } = useQuery({
    queryKey: ['admin-support-chats', filter],
    queryFn: () => supportApi.getChats({ filter }),
    enabled: canViewSupport,
    refetchInterval: wsConnected ? 30000 : 12000,
    retry: false,
  });

  // For SuperAdmin report summary, also fetch ALL chats if current filter isn't ALL
  const { data: allChatsForReport = [] } = useQuery({
    queryKey: ['admin-support-chats', 'ALL'],
    queryFn: () => supportApi.getChats({ filter: 'ALL', size: 200 }),
    enabled: isMonitorMode,
    refetchInterval: 30000,
    retry: false,
  });

  const reportStats = useMemo(() => {
    const source = filter === 'ALL' ? rawChats : allChatsForReport;
    let active = 0;
    let waiting = 0;
    let resolved = 0;
    const byOperator: Record<string, { active: number; resolved: number }> = {};

    source.forEach((c) => {
      const st = getChatStatus(c);
      if (st === 'WAITING_ADMIN') waiting += 1;
      else if (st === 'RESOLVED') resolved += 1;
      else active += 1;

      const opName = c.assignedAdminName || c.assignedAdminFirstName;
      if (opName) {
        if (!byOperator[opName]) byOperator[opName] = { active: 0, resolved: 0 };
        if (st === 'RESOLVED') byOperator[opName].resolved += 1;
        else byOperator[opName].active += 1;
      }
    });

    return {
      total: source.length,
      active,
      waiting: Math.max(waiting, waitingCount),
      resolved,
      byOperator: Object.entries(byOperator).sort((a, b) => b[1].active - a[1].active),
    };
  }, [rawChats, allChatsForReport, filter, waitingCount]);

  // Client-side search
  const chats = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rawChats;
    return rawChats.filter((c) => {
      const hay = [
        c.participantName,
        c.userFullName,
        c.userPhoneNumber,
        c.participantPhone,
        c.userEmail,
        c.lastMessage,
        c.assignedAdminName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [rawChats, search]);

  // Queue stats
  const { data: queueStats } = useQuery({
    queryKey: ['admin-support-queue-stats'],
    queryFn: () => supportApi.getQueueStats(),
    enabled: canViewSupport,
    refetchInterval: wsConnected ? 30000 : 12000,
    retry: false,
  });

  useEffect(() => {
    if (queueStats) {
      if (typeof queueStats.waitingCount === 'number') setWaitingCount(queueStats.waitingCount);
      if (typeof queueStats.onlineAdminCount === 'number')
        setOnlineAdminCount(queueStats.onlineAdminCount);
    }
  }, [queueStats]);

  // Online agents list
  const { data: onlineAgents = [], refetch: refetchAgents } = useQuery({
    queryKey: ['admin-support-online-agents'],
    queryFn: () => supportApi.getOnlineAgents(),
    enabled: canViewSupport,
    refetchInterval: 30000,
    retry: false,
  });

  const isEndpointNotReady = useMemo(() => {
    const status = (chatsError as any)?.response?.status;
    return status === 404 || status === 501;
  }, [chatsError]);

  const selectedChat: SupportChatSummary | undefined = useMemo(
    () => rawChats.find((c) => c.conversationUid === selectedUid),
    [rawChats, selectedUid]
  );

  // Fetch messages for selected conversation
  const {
    data: rawMessages = [],
    isLoading: isLoadingMessages,
    refetch: refetchMessages,
  } = useQuery({
    queryKey: ['admin-support-messages', selectedUid],
    queryFn: () => supportApi.getMessages(selectedUid!),
    enabled: canViewSupport && Boolean(selectedUid),
    refetchInterval: wsConnected ? 25000 : 8000,
    retry: false,
  });

  const messages: SupportMessage[] = useMemo(() => {
    if (!rawMessages.length) return [];
    return [...rawMessages].sort((a, b) => {
      const tA = new Date(a.time || a.createdAt || 0).getTime();
      const tB = new Date(b.time || b.createdAt || 0).getTime();
      return tA - tB;
    });
  }, [rawMessages]);

  // Mark as read ONLY for assigned support operators (NOT SuperAdmin monitor!)
  useEffect(() => {
    if (!canServeSupport || !selectedUid) return;
    const chat = rawChats.find((c) => c.conversationUid === selectedUid);
    if (chat && chat.unreadCount > 0) {
      supportApi.markAsRead(selectedUid).catch(() => {});
      queryClient.setQueryData<SupportChatSummary[]>(
        ['admin-support-chats', filter],
        (prev) =>
          prev?.map((c) =>
            c.conversationUid === selectedUid ? { ...c, unreadCount: 0 } : c
          ) ?? []
      );
    }
  }, [canServeSupport, selectedUid, rawChats, filter, queryClient]);

  useEffect(() => {
    if (messages.length > 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, selectedUid]);

  // WebSocket STOMP real-time subscriptions (only when authorized)
  useEffect(() => {
    if (!canViewSupport) return;
    supportSocket.connect();
    const offStatus = supportSocket.onStatusChange(setWsConnected);

    const msgSub = supportSocket.subscribe('/user/queue/messages', (payload: any) => {
      if (!payload) return;
      queryClient.invalidateQueries({ queryKey: ['admin-support-chats'] });
      if (payload.conversationUid && payload.conversationUid === selectedUid) {
        queryClient.setQueryData<SupportMessage[]>(
          ['admin-support-messages', selectedUid],
          (prev = []) => {
            const id = String(
              payload.id ?? payload.messageId ?? `${payload.time || Date.now()}_${Date.now()}`
            );
            if (prev.some((m) => m.id === id)) return prev;
            return [
              ...prev,
              {
                id,
                conversationUid: payload.conversationUid,
                content: payload.content || payload.message || '',
                contentType: payload.contentType || 'TEXT',
                senderRole: payload.senderRole || 'USER',
                senderDisplayName: payload.senderDisplayName,
                isSentByCurrentUser: Boolean(payload.isSentByCurrentUser),
                time: payload.time || new Date().toISOString(),
              },
            ];
          }
        );
      }
    });

    const assignSub = canServeSupport
      ? supportSocket.subscribe('/user/queue/support/assigned', (payload: any) => {
          const name = payload?.participantName || payload?.userFullName || 'Müştəri';
          toast('info', `Yeni dəstək müraciəti sizə yönləndirildi: ${name}`);
          queryClient.invalidateQueries({ queryKey: ['admin-support-chats'] });
          queryClient.invalidateQueries({ queryKey: ['admin-support-queue-stats'] });
        })
      : null;

    const queueSub = supportSocket.subscribe('/topic/admin/support/queue', (payload: any) => {
      if (typeof payload?.waitingCount === 'number') setWaitingCount(payload.waitingCount);
      if (typeof payload?.onlineAdminCount === 'number')
        setOnlineAdminCount(payload.onlineAdminCount);
      queryClient.invalidateQueries({ queryKey: ['admin-support-queue-stats'] });
    });

    return () => {
      offStatus();
      supportSocket.unsubscribe(msgSub);
      if (assignSub) supportSocket.unsubscribe(assignSub);
      supportSocket.unsubscribe(queueSub);
    };
  }, [canViewSupport, canServeSupport, selectedUid, queryClient, toast]);

  // Availability & Heartbeat ONLY for assigned operators (NEVER for SuperAdmin!)
  useEffect(() => {
    if (!canServeSupport) return;
    let active = true;

    const applyAvailability = (res?: any) => {
      if (!active || !res) return;
      if (typeof res.activeChatCount === 'number') setActiveChatCount(res.activeChatCount);
      if (typeof res.maxConcurrentChats === 'number')
        setMaxConcurrentChats(res.maxConcurrentChats);
      if (typeof res.isAvailable === 'boolean') setIsAvailable(res.isAvailable);
      if (typeof res.waitingQueueCount === 'number') setWaitingCount(res.waitingQueueCount);
      if (typeof res.onlineAdminCount === 'number') setOnlineAdminCount(res.onlineAdminCount);
    };

    supportApi.getAvailability().then(applyAvailability).catch(() => {});

    const ping = async () => {
      try {
        const res = await supportApi.sendHeartbeat();
        applyAvailability(res);
      } catch {
        // Silent fail
      }
    };
    ping();
    const timer = setInterval(ping, 25000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [canServeSupport]);

  // Operator mutations
  const availabilityMutation = useMutation({
    mutationFn: (nextAvailable: boolean) =>
      supportApi.updateAvailability({ isAvailable: nextAvailable, maxConcurrentChats }),
    onSuccess: (res, nextAvailable) => {
      setIsAvailable(res?.isAvailable ?? nextAvailable);
      if (typeof res?.activeChatCount === 'number') setActiveChatCount(res.activeChatCount);
      if (typeof res?.waitingQueueCount === 'number') setWaitingCount(res.waitingQueueCount);
      if (typeof res?.onlineAdminCount === 'number') setOnlineAdminCount(res.onlineAdminCount);
      toast(
        'success',
        nextAvailable
          ? 'Statusunuz Aktiv edildi — yeni müraciətlər sizə yönləndiriləcək'
          : 'Statusunuz Fasilə rejiminə keçirildi'
      );
      queryClient.invalidateQueries({ queryKey: ['admin-support-chats'] });
      queryClient.invalidateQueries({ queryKey: ['admin-support-queue-stats'] });
    },
    onError: () => {
      toast('error', 'Status yenilənə bilmədi. Zəhmət olmasa yenidən cəhd edin.');
    },
  });

  const sendMessageMutation = useMutation({
    mutationFn: (content: string) => supportApi.sendMessage(selectedUid!, { content }),
    onSuccess: (sent, content) => {
      setMessageText('');
      const newMessage: SupportMessage = {
        id: sent?.id || `local_${Date.now()}`,
        conversationUid: selectedUid!,
        content: sent?.content || content,
        contentType: sent?.contentType || 'TEXT',
        senderRole: 'ADMIN',
        senderDisplayName:
          sent?.senderDisplayName ||
          [user?.firstName, user?.lastName].filter(Boolean).join(' ') ||
          'Operator',
        isSentByCurrentUser: true,
        time: sent?.time || new Date().toISOString(),
      };
      queryClient.setQueryData<SupportMessage[]>(
        ['admin-support-messages', selectedUid],
        (prev = []) => {
          if (prev.some((m) => m.id === newMessage.id)) return prev;
          return [...prev, newMessage];
        }
      );
      queryClient.invalidateQueries({ queryKey: ['admin-support-chats'] });
      textareaRef.current?.focus();
    },
    onError: () => {
      toast('error', 'Mesaj göndərilə bilmədi. Zəhmət olmasa yenidən cəhd edin.');
    },
  });

  const claimMutation = useMutation({
    mutationFn: (convUid: string) => supportApi.claimChat(convUid),
    onSuccess: () => {
      toast('success', 'Söhbət üzərinizə götürüldü');
      setFilter('MINE');
      queryClient.invalidateQueries({ queryKey: ['admin-support-chats'] });
      queryClient.invalidateQueries({ queryKey: ['admin-support-queue-stats'] });
    },
    onError: () => {
      toast('error', 'Söhbəti götürmək mümkün olmadı');
    },
  });

  const resolveMutation = useMutation({
    mutationFn: (convUid: string) => supportApi.resolveChat(convUid),
    onSuccess: () => {
      resolveDialogRef.current?.close();
      toast('success', 'Müraciət həll edildi və bağlandı');
      queryClient.invalidateQueries({ queryKey: ['admin-support-chats'] });
      queryClient.invalidateQueries({ queryKey: ['admin-support-messages', selectedUid] });
      queryClient.invalidateQueries({ queryKey: ['admin-support-queue-stats'] });
    },
    onError: () => {
      resolveDialogRef.current?.close();
      toast('error', 'Söhbəti bağlamaq mümkün olmadı');
    },
  });

  const transferMutation = useMutation({
    mutationFn: ({ convUid, targetUid }: { convUid: string; targetUid: string | null }) =>
      supportApi.transferChat(convUid, targetUid),
    onSuccess: () => {
      transferDialogRef.current?.close();
      setTransferTargetUid('');
      setSelectedUid(null);
      toast('success', 'Söhbət başqa operatora uğurla ötürüldü');
      queryClient.invalidateQueries({ queryKey: ['admin-support-chats'] });
      queryClient.invalidateQueries({ queryKey: ['admin-support-queue-stats'] });
    },
    onError: () => {
      toast('error', 'Söhbəti ötürmək mümkün olmadı (başqa boş operator olmaya bilər)');
    },
  });

  const handleSend = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!canServeSupport) return;
    const trimmed = messageText.trim();
    if (!trimmed || !selectedUid || sendMessageMutation.isPending) return;
    sendMessageMutation.mutate(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const openTransferDialog = () => {
    refetchAgents();
    transferDialogRef.current?.showModal();
  };

  const transferableAgents = useMemo(
    () => onlineAgents.filter((a) => a.adminUid !== user?.uid),
    [onlineAgents, user?.uid]
  );

  // Loading access check
  if (isLoadingAccess && !isSuperAdmin) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-20 w-full rounded-2xl" />
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    );
  }

  // Strictly block unassigned accounts
  if (!canViewSupport) {
    return (
      <Card className="max-w-lg mx-auto my-12 p-8 text-center space-y-4">
        <div className="h-14 w-14 mx-auto rounded-2xl bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <h2 className="text-lg font-semibold text-[#333333] dark:text-[#F2F2F2]">
          Canlı Dəstək girişi məhduddur
        </h2>
        <p className="text-sm text-[#666666] dark:text-[#B5B5B5] leading-relaxed">
          Canlı Dəstək operatoru kimi xidmət göstərmək üçün hesabınız Super Admin tərəfindən təyin edilməlidir.
        </p>
      </Card>
    );
  }

  const assignedAgentCount = agentCandidates.filter((a) => a.isAssigned).length;
  const filterTabs = isMonitorMode ? MONITOR_FILTER_TABS : AGENT_FILTER_TABS;

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333]">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-[10px] bg-[#1E1E1E] dark:bg-[#DDF32C] text-[#DDF32C] dark:text-[#1E1E1E] flex items-center justify-center shrink-0">
            {isMonitorMode ? (
              <BarChart3 className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Headset className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2] leading-tight">
                {isMonitorMode ? 'Canlı Dəstək — Hesabat və İzləmə' : 'Canlı Dəstək Mərkəzi'}
              </h2>
              {isMonitorMode && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#DDF32C] text-[#1E1E1E]">
                  <Eye className="h-3 w-3" /> Super Admin
                </span>
              )}
            </div>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
              {isMonitorMode
                ? 'Canlı dəstək hesabatlarını, operatorları və bütün çatları izləyin'
                : 'İstifadəçilər yazdığında sistem avtomatik boş olan operatora yönləndirir'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-medium border ${
              wsConnected
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/50'
                : 'bg-[#F2F2F2] text-[#666666] border-[#E6E6E6] dark:bg-[#1E1E1E] dark:text-[#B5B5B5] dark:border-[#333333]'
            }`}
          >
            {wsConnected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            <span>{wsConnected ? 'Canlı Bağlantı' : 'Avto-yeniləmə'}</span>
          </div>

          {isMonitorMode ? (
            <Button
              size="sm"
              variant={showAgentManager ? 'dark' : 'primary'}
              onClick={() => setShowAgentManager((v) => !v)}
            >
              <UserCog className="h-4 w-4 mr-1.5" />
              Operator Təyinatı ({assignedAgentCount})
            </Button>
          ) : (
            <>
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-semibold bg-[#F2F2F2] dark:bg-[#1E1E1E] text-[#333333] dark:text-[#F2F2F2]">
                <UsersIcon className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Onlayn operator: {onlineAdminCount}</span>
              </div>

              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-semibold bg-[#F2F2F2] dark:bg-[#1E1E1E] text-[#333333] dark:text-[#F2F2F2]">
                <MessageSquare className="h-3.5 w-3.5" />
                <span>
                  Aktiv yük: {activeChatCount} / {maxConcurrentChats}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setFilter('WAITING')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-semibold border transition-colors ${
                  waitingCount > 0
                    ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                    : 'bg-[#F2F2F2] text-[#666666] border-[#E6E6E6] dark:bg-[#1E1E1E] dark:text-[#B5B5B5] dark:border-[#333333]'
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                <span>Növbədə: {waitingCount}</span>
              </button>

              <button
                type="button"
                aria-pressed={isAvailable}
                disabled={availabilityMutation.isPending}
                onClick={() => availabilityMutation.mutate(!isAvailable)}
                className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-[10px] text-xs font-semibold transition-all border ${
                  isAvailable
                    ? 'bg-[#DDF32C] hover:bg-[#CEE420] text-[#1E1E1E] border-[#DDF32C]'
                    : 'bg-amber-500 hover:bg-amber-600 text-white border-amber-600'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    isAvailable ? 'bg-[#1E1E1E] animate-pulse' : 'bg-white/80'
                  }`}
                />
                <span>{isAvailable ? 'Onlayn (Qəbul edir)' : 'Fasilə (Məşğul)'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* SuperAdmin Report Cards + Operator Assignment Drawer */}
      {isMonitorMode && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Card className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">Növbədə gözləyən</p>
                <p className="text-2xl font-semibold text-[#333333] dark:text-[#F2F2F2] mt-1">
                  {reportStats.waiting}
                </p>
              </div>
              <div className="p-2.5 rounded-[10px] bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300">
                <Clock className="h-5 w-5" />
              </div>
            </Card>

            <Card className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">Aktiv çatlar</p>
                <p className="text-2xl font-semibold text-[#333333] dark:text-[#F2F2F2] mt-1">
                  {reportStats.active}
                </p>
              </div>
              <div className="p-2.5 rounded-[10px] bg-[#DDF32C] text-[#1E1E1E]">
                <MessageSquare className="h-5 w-5" />
              </div>
            </Card>

            <Card className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">Həll edilən çatlar</p>
                <p className="text-2xl font-semibold text-[#333333] dark:text-[#F2F2F2] mt-1">
                  {reportStats.resolved}
                </p>
              </div>
              <div className="p-2.5 rounded-[10px] bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-5 w-5" />
              </div>
            </Card>

            <Card className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">Onlayn / Təyin edilən</p>
                <p className="text-2xl font-semibold text-[#333333] dark:text-[#F2F2F2] mt-1">
                  {onlineAdminCount}{' '}
                  <span className="text-sm font-normal text-[#8C8C8C]">/ {assignedAgentCount}</span>
                </p>
              </div>
              <div className="p-2.5 rounded-[10px] bg-[#1E1E1E] text-[#DDF32C]">
                <UsersIcon className="h-5 w-5" />
              </div>
            </Card>
          </div>

          {reportStats.byOperator.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] text-xs">
              <span className="font-semibold text-[#333333] dark:text-[#F2F2F2] mr-1">
                Operator yükü:
              </span>
              {reportStats.byOperator.map(([opName, st]) => (
                <span
                  key={opName}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F2F2F2] dark:bg-[#1E1E1E] text-[#333333] dark:text-[#E6E6E6]"
                >
                  <span className="font-semibold">{opName}</span>
                  <span className="text-emerald-600 dark:text-emerald-400">{st.active} aktiv</span>
                  <span className="text-[#8C8C8C]">· {st.resolved} bağlı</span>
                </span>
              ))}
            </div>
          )}

          {showAgentManager && (
            <Card className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-[#333333] dark:text-[#F2F2F2]">
                    Canlı Dəstək Operatorlarının Təyinatı
                  </h3>
                  <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
                    Yalnız burada seçilmiş hesablar Canlı Dəstək bölməsini görəcək və müştəri çatlarına cavab verə biləcək.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAgentManager(false)}
                  className="p-1.5 rounded-lg text-[#8C8C8C] hover:bg-[#F2F2F2] dark:hover:bg-[#333333]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {isLoadingCandidates ? (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                </div>
              ) : agentCandidates.length === 0 ? (
                <p className="text-xs text-[#8C8C8C]">Təyin edilə bilən əməkdaş hesabı tapılmadı.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {agentCandidates.map((cand) => (
                    <div
                      key={cand.id}
                      className={`flex items-center justify-between gap-3 p-3 rounded-[10px] border transition-colors ${
                        cand.isAssigned
                          ? 'bg-[#F5FBC8]/60 dark:bg-[#2A2E14] border-[#DDF32C]'
                          : 'bg-[#F2F2F2]/60 dark:bg-[#1E1E1E] border-[#E6E6E6] dark:border-[#333333]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#333333] dark:text-[#F2F2F2] truncate">
                          {cand.fullName}
                        </p>
                        <p className="text-[11px] text-[#666666] dark:text-[#B5B5B5] truncate">
                          {cand.email}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={toggleAgentMutation.isPending}
                        onClick={() =>
                          toggleAgentMutation.mutate({ id: cand.id, assign: !cand.isAssigned })
                        }
                        className={`px-3 py-1.5 rounded-[8px] text-xs font-semibold shrink-0 transition-colors ${
                          cand.isAssigned
                            ? 'bg-[#1E1E1E] text-[#DDF32C] hover:bg-red-600 hover:text-white'
                            : 'bg-[#DDF32C] text-[#1E1E1E] hover:bg-[#CEE420]'
                        }`}
                      >
                        {cand.isAssigned ? 'Aktiv (Ləğv et)' : 'Təyin et'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}
        </div>
      )}

      {/* Main Split-Pane Support Desk */}
      <div className="grid grid-cols-1 lg:grid-cols-12 rounded-2xl overflow-hidden bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] h-[calc(100vh-260px)] min-h-[500px]">
        {/* Left Column: Conversations List */}
        <section
          aria-label="Dəstək müraciətləri siyahısı"
          className={`lg:col-span-4 xl:col-span-3 flex flex-col border-r border-[#E6E6E6] dark:border-[#333333] min-h-0 ${
            selectedUid ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="p-3 border-b border-[#E6E6E6] dark:border-[#333333] space-y-2.5">
            <div
              role="tablist"
              aria-label="Müraciət filtrləri"
              className={`grid ${isMonitorMode ? 'grid-cols-3' : 'grid-cols-4'} gap-1 p-1 rounded-[10px] bg-[#F2F2F2] dark:bg-[#1E1E1E]`}
            >
              {filterTabs.map((tab) => {
                const active = filter === tab.key;
                const badge = tab.key === 'WAITING' && waitingCount > 0 ? waitingCount : null;
                return (
                  <button
                    key={tab.key}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    onClick={() => setFilter(tab.key)}
                    className={`relative px-2 py-1.5 rounded-[8px] text-xs font-semibold transition-all ${
                      active
                        ? 'bg-[#DDF32C] text-[#1E1E1E]'
                        : 'text-[#3A3A3A] dark:text-[#B5B5B5] hover:text-[#1E1E1E] dark:hover:text-white'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {badge !== null && (
                      <span
                        className={`ml-1 inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full text-[10px] font-bold ${
                          active ? 'bg-[#1E1E1E] text-[#DDF32C]' : 'bg-amber-500 text-white'
                        }`}
                      >
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-[#8C8C8C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="support-chat-search"
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Ad, telefon, operator axtar..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-[10px] bg-[#F2F2F2] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#333333] text-[#333333] dark:text-[#F2F2F2] placeholder:text-[#8C8C8C] focus:outline-none focus:border-[#333333] dark:focus:border-[#DDF32C]"
                />
              </div>
              <button
                type="button"
                onClick={() => refetchChats()}
                aria-label="Siyahını yenilə"
                className="p-2 rounded-[10px] bg-[#F2F2F2] hover:bg-[#E6E6E6] dark:bg-[#1E1E1E] dark:hover:bg-[#333333] border border-[#E6E6E6] dark:border-[#333333] text-[#3A3A3A] dark:text-[#CCCCCC]"
              >
                <RefreshCw className={`h-4 w-4 ${isFetchingChats ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto support-scroller divide-y divide-[#E6E6E6] dark:divide-[#333333]">
            {isLoadingChats ? (
              <div className="p-6 text-center text-xs text-[#8C8C8C]">Yüklənir...</div>
            ) : isEndpointNotReady ? (
              <div className="p-5 m-3 rounded-xl bg-[#F2F2F2] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#333333] space-y-2">
                <div className="flex items-center gap-2 text-[#333333] dark:text-[#DDF32C] font-semibold text-xs">
                  <Info className="h-4 w-4 shrink-0" />
                  <span>Backend Support API gözlənilir</span>
                </div>
                <p className="text-xs text-[#666666] dark:text-[#B5B5B5] leading-relaxed">
                  Backend <code>/api/v1/admin/support/*</code> endpoint-ləri aktiv olduqda müraciətlər burada görünəcək.
                </p>
              </div>
            ) : chats.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Headset className="h-9 w-9 text-[#CCCCCC] dark:text-[#4A4A4A] mx-auto" />
                <p className="text-sm font-medium text-[#666666] dark:text-[#B5B5B5]">
                  {filter === 'WAITING'
                    ? 'Növbədə gözləyən müraciət yoxdur'
                    : filter === 'MINE'
                    ? 'Hazırda aktiv müraciətiniz yoxdur'
                    : 'Söhbət tapılmadı'}
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-[#E6E6E6] dark:divide-[#333333]">
                {chats.map((chat) => {
                  const isSelected = chat.conversationUid === selectedUid;
                  const statusMeta = getStatusBadge(getChatStatus(chat));
                  const isDriver = chat.userRole?.toUpperCase() === 'DRIVER';
                  const name = getChatName(chat);
                  const initials = name
                    .split(' ')
                    .map((w) => w[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase();

                  return (
                    <li key={chat.conversationUid}>
                      <button
                        type="button"
                        onClick={() => setSelectedUid(chat.conversationUid)}
                        className={`w-full text-left p-3.5 transition-colors flex items-start gap-3 ${
                          isSelected
                            ? 'bg-[#F5FBC8]/70 dark:bg-[#2A2E14] border-l-3 border-l-[#1E1E1E] dark:border-l-[#DDF32C]'
                            : 'hover:bg-[#F2F2F7] dark:hover:bg-[#2E2E2E]'
                        }`}
                      >
                        <div className="relative shrink-0">
                          {chat.participantImage ? (
                            <img
                              src={chat.participantImage}
                              alt=""
                              className="h-10 w-10 rounded-[8px] object-cover border border-[#E6E6E6] dark:border-[#333333]"
                            />
                          ) : (
                            <div className="h-10 w-10 rounded-[8px] bg-[#F2F2F2] dark:bg-[#1E1E1E] text-[#333333] dark:text-[#F2F2F2] font-semibold text-xs flex items-center justify-center border border-[#E6E6E6] dark:border-[#333333]">
                              {initials}
                            </div>
                          )}
                          <span
                            title={isDriver ? 'Sürücü' : 'Sərnişin'}
                            className={`absolute -bottom-1 -right-1 h-4 w-4 rounded-full flex items-center justify-center border-2 border-[#FCFCFC] dark:border-[#262626] ${
                              isDriver
                                ? 'bg-[#1E1E1E] text-[#DDF32C]'
                                : 'bg-[#DDF32C] text-[#1E1E1E]'
                            }`}
                          >
                            {isDriver ? <Car className="h-2.5 w-2.5" /> : <UserIcon className="h-2.5 w-2.5" />}
                          </span>
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-[#333333] dark:text-[#F2F2F2] truncate">
                              {name}
                            </p>
                            <span className="text-[11px] text-[#8C8C8C] shrink-0">
                              {formatTime(chat.lastMessageTime)}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border ${statusMeta.classes}`}
                            >
                              {statusMeta.label}
                            </span>
                            <span className="text-[10px] font-medium text-[#8C8C8C]">
                              {isDriver ? 'Sürücü' : 'Sərnişin'}
                            </span>
                            {(chat.assignedAdminName || chat.assignedAdminFirstName) && (
                              <span className="text-[10px] text-[#666666] dark:text-[#B5B5B5] truncate">
                                · {chat.assignedAdminName || chat.assignedAdminFirstName}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2 mt-1.5">
                            <p className="text-xs text-[#666666] dark:text-[#B5B5B5] truncate">
                              {chat.lastMessage || 'Yeni müraciət'}
                            </p>
                            {chat.unreadCount > 0 && (
                              <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1.5 rounded-full text-[10px] font-bold bg-[#DDF32C] text-[#1E1E1E] shrink-0">
                                {chat.unreadCount}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        {/* Right Column: Active Chat Thread */}
        <section
          aria-label="Aktiv dəstək söhbəti"
          className={`lg:col-span-8 xl:col-span-9 flex flex-col min-h-0 bg-[#F2F2F7]/60 dark:bg-[#1E1E1E]/60 ${
            selectedUid ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {!selectedChat ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <div className="h-16 w-16 rounded-2xl bg-[#E6E6E6]/70 dark:bg-[#2E2E2E] text-[#666666] dark:text-[#B5B5B5] flex items-center justify-center mb-4">
                <Headset className="h-8 w-8" />
              </div>
              <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2]">
                Söhbət seçin
              </h3>
              <p className="text-xs text-[#666666] dark:text-[#B5B5B5] max-w-sm mt-1.5 leading-relaxed">
                {isMonitorMode
                  ? 'Sol siyahıdan istənilən müraciəti seçərək yazışmanı canlı izləyə bilərsiniz.'
                  : 'Sol siyahıdan aktiv və ya növbədə gözləyən istifadəçi müraciətini seçərək cavab verə bilərsiniz.'}
              </p>
            </div>
          ) : (
            <>
              {/* Thread Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#FCFCFC] dark:bg-[#262626] border-b border-[#E6E6E6] dark:border-[#333333]">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedUid(null)}
                    className="lg:hidden p-1.5 rounded-lg text-[#666666] hover:bg-[#F2F2F2] dark:hover:bg-[#333333]"
                    aria-label="Siyahıya qayıt"
                  >
                    <X className="h-4 w-4" />
                  </button>

                  <div className="h-10 w-10 rounded-[8px] bg-[#1E1E1E] text-[#DDF32C] font-semibold text-sm flex items-center justify-center shrink-0 overflow-hidden">
                    {selectedChat.participantImage ? (
                      <img src={selectedChat.participantImage} alt="" className="h-full w-full object-cover" />
                    ) : (
                      getChatName(selectedChat)[0].toUpperCase()
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-[#333333] dark:text-[#F2F2F2] truncate">
                        {getChatName(selectedChat)}
                      </h3>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          getStatusBadge(getChatStatus(selectedChat)).classes
                        }`}
                      >
                        {getStatusBadge(getChatStatus(selectedChat)).label}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
                      <span>
                        {selectedChat.userRole?.toUpperCase() === 'DRIVER' ? 'Sürücü' : 'Sərnişin'}
                      </span>
                      {getChatPhone(selectedChat) && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3 w-3" />
                          {getChatPhone(selectedChat)}
                        </span>
                      )}
                      {(selectedChat.assignedAdminName || selectedChat.assignedAdminFirstName) && (
                        <span>
                          Operator:{' '}
                          {selectedChat.assignedAdminName || selectedChat.assignedAdminFirstName}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Conversation Actions (Operator ONLY; SuperAdmin only refreshes) */}
                <div className="flex items-center gap-2">
                  {canServeSupport && getChatStatus(selectedChat) === 'WAITING_ADMIN' && (
                    <button
                      type="button"
                      disabled={claimMutation.isPending}
                      onClick={() => claimMutation.mutate(selectedChat.conversationUid)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-semibold bg-[#DDF32C] hover:bg-[#CEE420] text-[#1E1E1E] transition-colors"
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                      <span>Üzərimə götür</span>
                    </button>
                  )}

                  {canServeSupport && getChatStatus(selectedChat) !== 'RESOLVED' && (
                    <>
                      <button
                        type="button"
                        onClick={openTransferDialog}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-semibold bg-[#E6E6E6] hover:bg-[#DADADA] dark:bg-[#333333] dark:hover:bg-[#3F3F3F] text-[#333333] dark:text-[#F2F2F2]"
                      >
                        <ArrowRightLeft className="h-3.5 w-3.5" />
                        <span>Ötür</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => resolveDialogRef.current?.showModal()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Həll edildi</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => refetchMessages()}
                    aria-label="Mesajları yenilə"
                    className="p-1.5 rounded-[10px] text-[#666666] hover:bg-[#F2F2F2] dark:hover:bg-[#333333]"
                  >
                    <RefreshCw className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Messages Viewport */}
              <div
                role="log"
                aria-live="polite"
                aria-relevant="additions"
                className="flex-1 overflow-y-auto support-scroller p-4 space-y-3"
              >
                {isLoadingMessages ? (
                  <div className="py-12 text-center text-xs text-[#8C8C8C]">Mesajlar yüklənir...</div>
                ) : messages.length === 0 ? (
                  <div className="py-12 text-center text-xs text-[#8C8C8C]">Hələlik mesaj yoxdur</div>
                ) : (
                  messages.map((msg) => {
                    const isSystem = msg.senderRole === 'SYSTEM' || msg.contentType === 'SYSTEM';
                    const isAdmin =
                      !isSystem && (msg.senderRole === 'ADMIN' || msg.isSentByCurrentUser === true);

                    if (isSystem) {
                      return (
                        <div key={msg.id} className="flex justify-center my-2">
                          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium bg-[#E6E6E6] dark:bg-[#333333] text-[#3A3A3A] dark:text-[#CCCCCC]">
                            <Info className="h-3 w-3 shrink-0" />
                            <span>{msg.content}</span>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div key={msg.id} className={`flex ${isAdmin ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[75%] rounded-2xl px-3.5 py-2.5 ${
                            isAdmin
                              ? 'bg-[#333333] text-[#F2F2F2] dark:bg-[#DDF32C] dark:text-[#1E1E1E] rounded-br-sm'
                              : 'bg-[#FCFCFC] dark:bg-[#262626] text-[#333333] dark:text-[#F2F2F2] border border-[#E6E6E6] dark:border-[#333333] rounded-bl-sm'
                          }`}
                        >
                          {isAdmin && msg.senderDisplayName && (
                            <p className="text-[10px] font-semibold text-[#DDF32C] dark:text-[#333333] mb-0.5">
                              {msg.senderDisplayName}
                            </p>
                          )}
                          <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">
                            {msg.content}
                          </p>
                          <p
                            className={`text-[10px] mt-1 text-right ${
                              isAdmin ? 'text-[#CCCCCC] dark:text-[#3A3A3A]' : 'text-[#8C8C8C]'
                            }`}
                          >
                            {formatTime(msg.time || msg.createdAt)}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Footer: SuperAdmin Read-Only Notice OR Assigned Operator Composer */}
              {isMonitorMode ? (
                <div className="px-4 py-3 bg-[#FCFCFC] dark:bg-[#262626] border-t border-[#E6E6E6] dark:border-[#333333] flex items-center justify-between gap-2 text-xs text-[#666666] dark:text-[#B5B5B5]">
                  <span className="inline-flex items-center gap-2">
                    <Eye className="h-4 w-4 text-[#333333] dark:text-[#DDF32C] shrink-0" />
                    Super Admin izləmə rejimi — bu səhifədə yalnız hesabatlar və çat tarixçəsi görünür.
                  </span>
                </div>
              ) : (
                <div className="p-3 bg-[#FCFCFC] dark:bg-[#262626] border-t border-[#E6E6E6] dark:border-[#333333] space-y-2">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 support-scroller">
                    {QUICK_REPLIES.map((qr) => (
                      <button
                        key={qr}
                        type="button"
                        onClick={() => {
                          setMessageText(qr);
                          textareaRef.current?.focus();
                        }}
                        className="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-medium bg-[#F2F2F2] hover:bg-[#DDF32C] hover:text-[#1E1E1E] dark:bg-[#1E1E1E] dark:hover:bg-[#DDF32C] dark:hover:text-[#1E1E1E] text-[#3A3A3A] dark:text-[#CCCCCC] border border-[#E6E6E6] dark:border-[#333333] transition-colors"
                      >
                        {qr}
                      </button>
                    ))}
                  </div>

                  <form onSubmit={handleSend} className="flex items-end gap-2">
                    <textarea
                      id="support-reply-input"
                      ref={textareaRef}
                      rows={1}
                      value={messageText}
                      onChange={(e) => setMessageText(e.target.value)}
                      onKeyDown={handleKeyDown}
                      placeholder="Cavabınızı yazın... (Göndərmək üçün Enter)"
                      disabled={sendMessageMutation.isPending}
                      className="flex-1 resize-none max-h-32 px-3.5 py-2.5 text-sm rounded-[10px] bg-[#F2F2F2] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#333333] text-[#333333] dark:text-[#F2F2F2] placeholder:text-[#8C8C8C] focus:outline-none focus:border-[#333333] dark:focus:border-[#DDF32C]"
                    />
                    <button
                      type="submit"
                      disabled={!messageText.trim() || sendMessageMutation.isPending}
                      aria-label="Mesajı göndərin"
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-[10px] text-sm font-semibold bg-[#DDF32C] hover:bg-[#CEE420] disabled:opacity-50 disabled:cursor-not-allowed text-[#1E1E1E] transition-colors"
                    >
                      <Send className="h-4 w-4" />
                      <span className="hidden sm:inline">Göndər</span>
                    </button>
                  </form>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {/* Resolve Dialog (Operator only) */}
      <dialog
        ref={resolveDialogRef}
        className="m-auto p-0 rounded-2xl bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] shadow-2xl max-w-sm w-[92vw] backdrop:bg-[#1E1E1E]/60"
      >
        <div className="p-5 space-y-4">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-[10px] bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#333333] dark:text-[#F2F2F2]">
                Müraciəti bağlayırsınız?
              </h3>
              <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-1 leading-relaxed">
                Söhbət «Həll edilib» statusuna keçəcək və aktiv yükünüzdən çıxarılacaq.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button variant="secondary" size="sm" onClick={() => resolveDialogRef.current?.close()}>
              Ləğv edin
            </Button>
            <Button
              size="sm"
              disabled={resolveMutation.isPending || !selectedChat}
              onClick={() => selectedChat && resolveMutation.mutate(selectedChat.conversationUid)}
            >
              {resolveMutation.isPending ? 'Bağlanır...' : 'Təsdiqləyin'}
            </Button>
          </div>
        </div>
      </dialog>

      {/* Transfer Dialog (Operator only) */}
      <dialog
        ref={transferDialogRef}
        className="m-auto p-0 rounded-2xl bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] shadow-2xl max-w-md w-[92vw] backdrop:bg-[#1E1E1E]/60"
      >
        <div className="p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#333333] dark:text-[#F2F2F2]">
                Söhbəti başqa operatora ötürün
              </h3>
              <p className="text-xs text-[#666666] dark:text-[#B5B5B5] mt-0.5">
                Boş buraxsanız sistem avtomatik ən az yüklü onlayn operatoru seçəcək.
              </p>
            </div>
            <button
              type="button"
              onClick={() => transferDialogRef.current?.close()}
              className="p-1 rounded-lg text-[#8C8C8C] hover:bg-[#F2F2F2] dark:hover:bg-[#333333]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="transfer-agent-select"
              className="block text-xs font-semibold text-[#3A3A3A] dark:text-[#CCCCCC]"
            >
              Hədəf operator
            </label>
            <select
              id="transfer-agent-select"
              value={transferTargetUid}
              onChange={(e) => setTransferTargetUid(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-[10px] bg-[#F2F2F2] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#333333] text-[#333333] dark:text-[#F2F2F2]"
            >
              <option value="">Avtomatik seç (ən az yüklü onlayn operator)</option>
              {transferableAgents.map((agent) => (
                <option key={agent.adminUid} value={agent.adminUid}>
                  {agent.fullName || agent.adminUid} ({agent.activeChatCount}/
                  {agent.maxConcurrentChats})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button variant="secondary" size="sm" onClick={() => transferDialogRef.current?.close()}>
              Ləğv edin
            </Button>
            <button
              type="button"
              disabled={transferMutation.isPending || !selectedChat}
              onClick={() =>
                selectedChat &&
                transferMutation.mutate({
                  convUid: selectedChat.conversationUid,
                  targetUid: transferTargetUid.trim() || null,
                })
              }
              className="px-4 py-2 rounded-[10px] text-xs font-semibold bg-[#DDF32C] hover:bg-[#CEE420] text-[#1E1E1E] disabled:opacity-50"
            >
              {transferMutation.isPending ? 'Ötürülür...' : 'Ötürün'}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
};

export default SupportChat;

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
} from 'lucide-react';
import { supportApi } from '../../api/support.api';
import { supportSocket } from '../../services/supportSocket';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../context/AuthContext';
import {
  SupportChatFilter,
  SupportChatSummary,
  SupportMessage,
  SupportStatus,
} from '../../types/support';

const FILTER_TABS: { key: SupportChatFilter; label: string }[] = [
  { key: 'MINE', label: 'Mənim' },
  { key: 'WAITING', label: 'Növbədə' },
  { key: 'RESOLVED', label: 'Bağlı' },
  { key: 'ALL', label: 'Hamısı' },
];

const QUICK_REPLIES = [
  'Salam! Sizə necə kömək edə bilərəm?',
  'Sorğunuzu yoxlayırıq, zəhmət olmasa bir neçə dəqiqə gözləyin.',
  'Sifariş və ya telefon nömrənizi qeyd edə bilərsiniz?',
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
          'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/60',
      };
  }
};

export const SupportChat: React.FC = () => {
  const { toast } = useToast();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [filter, setFilter] = useState<SupportChatFilter>('MINE');
  const [search, setSearch] = useState('');
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [messageText, setMessageText] = useState('');

  // Admin availability & queue stats
  const [isAvailable, setIsAvailable] = useState(true);
  const [activeChatCount, setActiveChatCount] = useState<number>(0);
  const [maxConcurrentChats, setMaxConcurrentChats] = useState<number>(5);
  const [waitingCount, setWaitingCount] = useState<number>(0);
  const [onlineAdminCount, setOnlineAdminCount] = useState<number>(0);
  const [wsConnected, setWsConnected] = useState(false);

  // Native <dialog> refs for accessible Resolve & Transfer modals
  const resolveDialogRef = useRef<HTMLDialogElement>(null);
  const transferDialogRef = useRef<HTMLDialogElement>(null);
  const [transferTargetUid, setTransferTargetUid] = useState('');

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const prev = document.title;
    document.title = 'Canlı Dəstək | UYOL Admin';
    return () => {
      document.title = prev;
    };
  }, []);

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
    refetchInterval: wsConnected ? 30000 : 12000,
    retry: false,
  });

  // Client-side search across name, phone, email, last message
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
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [rawChats, search]);

  // Queue stats (waiting count & online admins)
  const { data: queueStats } = useQuery({
    queryKey: ['admin-support-queue-stats'],
    queryFn: () => supportApi.getQueueStats(),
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

  // Online agents list (for Transfer dialog dropdown)
  const { data: onlineAgents = [], refetch: refetchAgents } = useQuery({
    queryKey: ['admin-support-online-agents'],
    queryFn: () => supportApi.getOnlineAgents(),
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

  // Fetch messages for selected conversation via Admin endpoint
  const {
    data: rawMessages = [],
    isLoading: isLoadingMessages,
    refetch: refetchMessages,
  } = useQuery({
    queryKey: ['admin-support-messages', selectedUid],
    queryFn: () => supportApi.getMessages(selectedUid!),
    enabled: Boolean(selectedUid),
    refetchInterval: wsConnected ? 25000 : 8000,
    retry: false,
  });

  // Ensure chronological order (oldest -> newest)
  const messages: SupportMessage[] = useMemo(() => {
    if (!rawMessages.length) return [];
    return [...rawMessages].sort((a, b) => {
      const tA = new Date(a.time || a.createdAt || 0).getTime();
      const tB = new Date(b.time || b.createdAt || 0).getTime();
      return tA - tB;
    });
  }, [rawMessages]);

  // Mark as read when opening a chat with unread messages
  useEffect(() => {
    if (!selectedUid) return;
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
  }, [selectedUid, rawChats, filter, queryClient]);

  // Auto-scroll to bottom when messages change
  useEffect(() => {
    if (messages.length > 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, selectedUid]);

  // WebSocket STOMP real-time subscriptions
  useEffect(() => {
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

    const assignSub = supportSocket.subscribe('/user/queue/support/assigned', (payload: any) => {
      const name = payload?.participantName || payload?.userFullName || 'Müştəri';
      toast('info', `Yeni dəstək müraciəti sizə yönləndirildi: ${name}`);
      queryClient.invalidateQueries({ queryKey: ['admin-support-chats'] });
      queryClient.invalidateQueries({ queryKey: ['admin-support-queue-stats'] });
    });

    const queueSub = supportSocket.subscribe('/topic/admin/support/queue', (payload: any) => {
      if (typeof payload?.waitingCount === 'number') setWaitingCount(payload.waitingCount);
      if (typeof payload?.onlineAdminCount === 'number')
        setOnlineAdminCount(payload.onlineAdminCount);
      queryClient.invalidateQueries({ queryKey: ['admin-support-queue-stats'] });
    });

    return () => {
      offStatus();
      supportSocket.unsubscribe(msgSub);
      supportSocket.unsubscribe(assignSub);
      supportSocket.unsubscribe(queueSub);
    };
  }, [selectedUid, queryClient, toast]);

  // Initial availability fetch + Heartbeat every 25 seconds while on Support Desk
  useEffect(() => {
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
        // Silent fail if heartbeat temporarily unreachable
      }
    };
    ping();
    const timer = setInterval(ping, 25000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  // Mutations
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
          'Admin',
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
      toast('success', 'Söhbət başqa adminə uğurla ötürüldü');
      queryClient.invalidateQueries({ queryKey: ['admin-support-chats'] });
      queryClient.invalidateQueries({ queryKey: ['admin-support-queue-stats'] });
    },
    onError: () => {
      toast('error', 'Söhbəti ötürmək mümkün olmadı (başqa boş admin olmaya bilər)');
    },
  });

  const handleSend = (e?: React.FormEvent) => {
    e?.preventDefault();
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

  return (
    <div className="space-y-4">
      {/* Top Operator Availability & Queue Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-[10px] bg-[#1E1E1E] dark:bg-[#DDF32C] text-[#DDF32C] dark:text-[#1E1E1E] flex items-center justify-center shrink-0">
            <Headset className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 leading-tight">
              Canlı Dəstək Mərkəzi
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              İstifadəçilər yazdığında sistem avtomatik boş olan operatora yönləndirir
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Live WebSocket indicator */}
          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border ${
              wsConnected
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/50'
                : 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800/60 dark:text-slate-400 dark:border-slate-700'
            }`}
          >
            {wsConnected ? (
              <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{wsConnected ? 'Canlı Bağlantı' : 'Avto-yeniləmə'}</span>
          </div>

          {/* Online admins count */}
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
            <UsersIcon className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>Onlayn admin: {onlineAdminCount}</span>
          </div>

          {/* Load indicator */}
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
            <MessageSquare className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400" aria-hidden="true" />
            <span>
              Aktiv yük: {activeChatCount} / {maxConcurrentChats}
            </span>
          </div>

          {/* Waiting queue indicator */}
          <button
            type="button"
            onClick={() => setFilter('WAITING')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
              waitingCount > 0
                ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 dark:bg-slate-800/60 dark:text-slate-300 dark:border-slate-700'
            }`}
          >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Növbədə: {waitingCount}</span>
          </button>

          {/* Availability Toggle */}
          <button
            type="button"
            aria-pressed={isAvailable}
            disabled={availabilityMutation.isPending}
            onClick={() => availabilityMutation.mutate(!isAvailable)}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
              isAvailable
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700 shadow-sm'
                : 'bg-amber-500 hover:bg-amber-600 text-white border-amber-600 shadow-sm'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                isAvailable ? 'bg-lime-300 animate-pulse' : 'bg-white/80'
              }`}
              aria-hidden="true"
            />
            <span>{isAvailable ? 'Onlayn (Qəbul edir)' : 'Fasilə (Məşğul)'}</span>
          </button>
        </div>
      </div>

      {/* Main Split-Pane Support Desk */}
      <div className="grid grid-cols-1 lg:grid-cols-12 rounded-2xl overflow-hidden bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-sm h-[calc(100vh-210px)] min-h-[540px]">
        {/* Left Column: Conversations List */}
        <section
          aria-label="Dəstək müraciətləri siyahısı"
          className={`lg:col-span-4 xl:col-span-3 flex flex-col border-r border-slate-200/70 dark:border-slate-800 min-h-0 ${
            selectedUid ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* Filter Tabs + Search */}
          <div className="p-3 border-b border-slate-200/70 dark:border-slate-800 space-y-2.5">
            <div
              role="tablist"
              aria-label="Müraciət filtrləri"
              className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80"
            >
              {FILTER_TABS.map((tab) => {
                const active = filter === tab.key;
                const badge = tab.key === 'WAITING' && waitingCount > 0 ? waitingCount : null;
                return (
                  <button
                    key={tab.key}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    onClick={() => setFilter(tab.key)}
                    className={`relative px-2 py-1.5 rounded-lg text-xs font-semibold transition-all focus-visible:outline-2 focus-visible:outline-brand-600 ${
                      active
                        ? 'bg-white dark:bg-slate-900 text-brand-700 dark:text-brand-400 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {badge !== null && (
                      <span className="ml-1 inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full text-[10px] font-bold bg-amber-500 text-white">
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <label htmlFor="support-chat-search" className="sr-only">
                  Müştəri və ya mesaj axtar
                </label>
                <Search
                  className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="support-chat-search"
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Ad, telefon və ya mesaj axtar..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500/40 focus:border-brand-500"
                />
              </div>
              <button
                type="button"
                onClick={() => refetchChats()}
                aria-label="Siyahını yenilə"
                className="p-2 rounded-xl bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 transition-colors focus-visible:outline-2 focus-visible:outline-brand-600"
              >
                <RefreshCw
                  className={`h-4 w-4 ${isFetchingChats ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>

          {/* Conversations List */}
          <div className="flex-1 overflow-y-auto support-scroller divide-y divide-slate-100 dark:divide-slate-800/80">
            {isLoadingChats ? (
              <div className="p-6 text-center text-xs text-slate-400">Yüklənir...</div>
            ) : isEndpointNotReady ? (
              <div className="p-5 m-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-800/50 space-y-2">
                <div className="flex items-center gap-2 text-indigo-700 dark:text-indigo-300 font-semibold text-xs">
                  <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Backend Support API gözlənilir</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Admin paneldə Canlı Dəstək interfeysi tam hazırdır. Backend komandası{' '}
                  <code className="px-1 py-0.5 rounded bg-white/80 dark:bg-slate-900 text-[11px]">
                    /api/v1/admin/support/*
                  </code>{' '}
                  endpoint-lərini aktiv etdikdə istifadəçi müraciətləri avtomatik burada görünəcək.
                </p>
              </div>
            ) : chats.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Headset
                  className="h-9 w-9 text-slate-300 dark:text-slate-700 mx-auto"
                  aria-hidden="true"
                />
                <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
                  {filter === 'WAITING'
                    ? 'Növbədə gözləyən müraciət yoxdur'
                    : filter === 'MINE'
                    ? 'Hazırda aktiv müraciətiniz yoxdur'
                    : 'Söhbət tapılmadı'}
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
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
                        className={`w-full text-left p-3.5 transition-colors flex items-start gap-3 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-brand-600 ${
                          isSelected
                            ? 'bg-brand-50/70 dark:bg-brand-950/30 border-l-3 border-l-brand-600'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="relative shrink-0">
                          {chat.participantImage ? (
                            <img
                              src={chat.participantImage}
                              alt=""
                              className="h-10 w-10 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                            />
                          ) : (
                            <div className="h-10 w-10 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center justify-center border border-slate-200 dark:border-slate-700">
                              {initials}
                            </div>
                          )}
                          <span
                            title={isDriver ? 'Sürücü' : 'Sərnişin'}
                            className={`absolute -bottom-0.5 -right-0.5 h-4 w-4 rounded-full flex items-center justify-center border-2 border-white dark:border-slate-900 ${
                              isDriver
                                ? 'bg-[#1E1E1E] text-[#DDF32C]'
                                : 'bg-[#DDF32C] text-[#1E1E1E]'
                            }`}
                          >
                            {isDriver ? (
                              <Car className="h-2.5 w-2.5" aria-hidden="true" />
                            ) : (
                              <UserIcon className="h-2.5 w-2.5" aria-hidden="true" />
                            )}
                          </span>
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {name}
                            </p>
                            <span className="text-[11px] text-slate-400 shrink-0">
                              {formatTime(chat.lastMessageTime)}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border ${statusMeta.classes}`}
                            >
                              {statusMeta.label}
                            </span>
                            <span className="text-[10px] font-medium text-slate-400">
                              {isDriver ? 'Sürücü' : 'Sərnişin'}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2 mt-1.5">
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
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
          className={`lg:col-span-8 xl:col-span-9 flex flex-col min-h-0 bg-slate-50/50 dark:bg-slate-950/40 ${
            selectedUid ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {!selectedChat ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <div className="h-16 w-16 rounded-2xl bg-slate-100 dark:bg-slate-800/80 text-slate-400 flex items-center justify-center mb-4">
                <Headset className="h-8 w-8" aria-hidden="true" />
              </div>
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">
                Söhbət seçin
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mt-1.5 leading-relaxed">
                Sol siyahıdan aktiv və ya növbədə gözləyən istifadəçi müraciətini seçərək canlı cavab
                verə, başqa adminə ötürə və ya söhbəti bağlaya bilərsiniz.
              </p>
            </div>
          ) : (
            <>
              {/* Thread Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-white dark:bg-slate-900 border-b border-slate-200/70 dark:border-slate-800">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedUid(null)}
                    className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                    aria-label="Siyahıya qayıt"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <div className="h-10 w-10 rounded-full bg-brand-100 dark:bg-brand-950 text-brand-700 dark:text-brand-300 font-bold text-sm flex items-center justify-center shrink-0 overflow-hidden">
                    {selectedChat.participantImage ? (
                      <img
                        src={selectedChat.participantImage}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      getChatName(selectedChat)[0].toUpperCase()
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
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
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      <span>
                        {selectedChat.userRole?.toUpperCase() === 'DRIVER' ? 'Sürücü' : 'Sərnişin'}
                      </span>
                      {getChatPhone(selectedChat) && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3 w-3" aria-hidden="true" />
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

                {/* Conversation Actions */}
                <div className="flex items-center gap-2">
                  {getChatStatus(selectedChat) === 'WAITING_ADMIN' && (
                    <button
                      type="button"
                      disabled={claimMutation.isPending}
                      onClick={() => claimMutation.mutate(selectedChat.conversationUid)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-semibold bg-[#DDF32C] hover:bg-[#CEE420] text-[#1E1E1E] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DDF32C]"
                    >
                      <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Üzərimə götür</span>
                    </button>
                  )}

                  {getChatStatus(selectedChat) !== 'RESOLVED' && (
                    <>
                      <button
                        type="button"
                        onClick={openTransferDialog}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                      >
                        <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Ötür</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => resolveDialogRef.current?.showModal()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Həll edildi</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => refetchMessages()}
                    aria-label="Mesajları yenilə"
                    className="p-1.5 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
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
                  <div className="py-12 text-center text-xs text-slate-400">
                    Mesajlar yüklənir...
                  </div>
                ) : messages.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-400">
                    Hələlik mesaj yoxdur
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isSystem =
                      msg.senderRole === 'SYSTEM' || msg.contentType === 'SYSTEM';
                    const isAdmin =
                      !isSystem &&
                      (msg.senderRole === 'ADMIN' || msg.isSentByCurrentUser === true);

                    if (isSystem) {
                      return (
                        <div key={msg.id} className="flex justify-center my-2">
                          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            <Info className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>{msg.content}</span>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={msg.id}
                        className={`flex ${isAdmin ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[75%] rounded-2xl px-3.5 py-2.5 shadow-sm ${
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

              {/* Quick Replies + Composer */}
              <div className="p-3 bg-white dark:bg-slate-900 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 support-scroller">
                  {QUICK_REPLIES.map((qr) => (
                    <button
                      key={qr}
                      type="button"
                      onClick={() => {
                        setMessageText(qr);
                        textareaRef.current?.focus();
                      }}
                      className="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-100 hover:bg-brand-50 hover:text-brand-700 dark:bg-slate-800 dark:hover:bg-brand-950/50 text-slate-600 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700 transition-colors"
                    >
                      {qr}
                    </button>
                  ))}
                </div>

                <form onSubmit={handleSend} className="flex items-end gap-2">
                  <label htmlFor="support-reply-input" className="sr-only">
                    Müştəriyə cavab yazın
                  </label>
                  <textarea
                    id="support-reply-input"
                    ref={textareaRef}
                    rows={1}
                    value={messageText}
                    onChange={(e) => setMessageText(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Cavabınızı yazın... (Göndərmək üçün Enter)"
                    disabled={sendMessageMutation.isPending}
                    className="flex-1 resize-none max-h-32 px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500/40 focus:border-brand-500"
                  />
                  <button
                    type="submit"
                    disabled={!messageText.trim() || sendMessageMutation.isPending}
                    aria-label="Mesajı göndər"
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-[10px] text-sm font-semibold bg-[#DDF32C] hover:bg-[#CEE420] disabled:opacity-50 disabled:cursor-not-allowed text-[#1E1E1E] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DDF32C]"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span className="hidden sm:inline">Göndər</span>
                  </button>
                </form>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Native <dialog>: Resolve Confirmation */}
      <dialog
        ref={resolveDialogRef}
        aria-labelledby="resolve-dialog-title"
        className="m-auto p-0 rounded-2xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 shadow-2xl max-w-md w-[92vw] backdrop:bg-slate-900/50 backdrop:backdrop-blur-xs"
      >
        <div className="p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="resolve-dialog-title" className="text-base font-bold">
                Müraciəti bağlamaq istəyirsiniz?
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Söhbət <strong>Həll edilib</strong> statusuna keçəcək, sizin aktiv yükünüz azalacaq
                və növbədə gözləyən müştəri varsa avtomatik sizə yönləndiriləcək. Müştəri gələcəkdə
                yenidən yazsa yeni sessiya açılacaq.
              </p>
            </div>
            <button
              type="button"
              onClick={() => resolveDialogRef.current?.close()}
              aria-label="Bağla"
              className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => resolveDialogRef.current?.close()}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
            >
              Ləğv et
            </button>
            <button
              type="button"
              disabled={resolveMutation.isPending || !selectedChat}
              onClick={() => selectedChat && resolveMutation.mutate(selectedChat.conversationUid)}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
            >
              {resolveMutation.isPending ? 'Bağlanır...' : 'Bəli, həll edildi'}
            </button>
          </div>
        </div>
      </dialog>

      {/* Native <dialog>: Transfer to Another Admin */}
      <dialog
        ref={transferDialogRef}
        aria-labelledby="transfer-dialog-title"
        className="m-auto p-0 rounded-2xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 shadow-2xl max-w-md w-[92vw] backdrop:bg-slate-900/50 backdrop:backdrop-blur-xs"
      >
        <div className="p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="transfer-dialog-title" className="text-base font-bold">
                Söhbəti başqa adminə ötür
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Avtomatik seçimdə sistem ən boş onlayn adminə ötürür. İstəsəniz aşağıdan konkret
                onlayn operatoru seçə bilərsiniz.
              </p>
            </div>
            <button
              type="button"
              onClick={() => transferDialogRef.current?.close()}
              aria-label="Bağla"
              className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="transfer-admin-select"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Hədəf Operator
            </label>
            <select
              id="transfer-admin-select"
              value={transferTargetUid}
              onChange={(e) => setTransferTargetUid(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500/40"
            >
              <option value="">Avtomatik — ən boş onlayn adminə ötür</option>
              {transferableAgents.map((agent) => (
                <option key={agent.adminUid} value={agent.adminUid}>
                  {agent.fullName || agent.firstName || agent.adminUid} ({agent.activeChatCount}/
                  {agent.maxConcurrentChats} aktiv
                  {agent.isAvailable ? ' • Onlayn' : ' • Fasilədə'})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => transferDialogRef.current?.close()}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
            >
              Ləğv et
            </button>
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
              {transferMutation.isPending ? 'Ötürülür...' : 'Ötür'}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
};

export default SupportChat;

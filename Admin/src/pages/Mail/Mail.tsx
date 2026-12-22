import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertOctagon,
  Archive,
  ArrowLeft,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileCode2,
  FileText,
  Folder,
  FolderInput,
  FolderPlus,
  Forward,
  Inbox,
  Mail as MailIcon,
  MailOpen,
  Paperclip,
  PenSquare,
  Plus,
  RefreshCw,
  Reply,
  ReplyAll,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Square,
  Star,
  Tag,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { useDebounce } from '../../hooks/useDebounce';
import {
  createMailWebSocket,
  extractMailError,
  headlessMailApi,
} from '../../api/headlessMail.api';
import type {
  HeadlessFolder,
  HeadlessMessageDetail,
  HeadlessMessageSummary,
} from '../../types/headlessMail';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Badge from '../../components/ui/Badge';
import Skeleton from '../../components/ui/Skeleton';
import { ComposeInitialData, ComposeModal } from './ComposeModal';
import MailSettingsModal from './MailSettingsModal';

function formatMailDate(iso?: string | null): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    const now = new Date();
    const sameDay =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    if (sameDay) return d.toLocaleTimeString('az-AZ', { hour: '2-digit', minute: '2-digit' });
    if (d.getFullYear() === now.getFullYear()) {
      return d.toLocaleDateString('az-AZ', { day: '2-digit', month: 'short' });
    }
    return d.toLocaleDateString('az-AZ', { day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch {
    return '';
  }
}

function formatFullDate(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('az-AZ', {
      year: 'numeric',
      month: 'long',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function folderIcon(role?: HeadlessFolder['system_role']) {
  switch (role) {
    case 'inbox':
      return Inbox;
    case 'sent':
      return Send;
    case 'drafts':
      return FileText;
    case 'archive':
      return Archive;
    case 'spam':
      return AlertOctagon;
    case 'trash':
      return Trash2;
    default:
      return Folder;
  }
}

function folderDisplayName(f: HeadlessFolder): string {
  switch (f.system_role) {
    case 'inbox':
      return 'Gələnlər';
    case 'sent':
      return 'Göndərilənlər';
    case 'drafts':
      return 'Qaralamalar';
    case 'archive':
      return 'Arxiv';
    case 'spam':
      return 'Spam';
    case 'trash':
      return 'Zibil qutusu';
    default:
      return f.name;
  }
}

function buildSafeEmailSrcDoc(bodyHtml: string): string {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  body { margin: 0; padding: 16px; font-family: 'Poppins', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 14px; line-height: 1.6; color: #333333; background: #ffffff; word-break: break-word; }
  img { max-width: 100%; height: auto; }
  a { color: #1E1E1E; text-decoration: underline; }
  blockquote { margin: 12px 0; padding-left: 12px; border-left: 3px solid #DDF32C; color: #555555; }
  pre { background: #F2F2F7; padding: 12px; border-radius: 8px; overflow-x: auto; }
</style>
</head>
<body>${bodyHtml}</body>
</html>`;
}

export const Mail: React.FC = () => {
  const { accountsConnected, isSuperAdmin, user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const isMailAdmin =
    isSuperAdmin || Boolean(user?.roles?.some((r) => ['UYOL_ADMIN', 'ERP_ADMIN', 'ADMIN'].includes(r)));

  const [selectedMailboxId, setSelectedMailboxId] = useState<string | undefined>(undefined);
  const [selectedFolderId, setSelectedFolderId] = useState<string | undefined>(undefined);
  const [selectedLabelId, setSelectedLabelId] = useState<string | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 350);
  const [filterMode, setFilterMode] = useState<'all' | 'unread' | 'starred' | 'attachments'>('all');
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [moveDropdownOpen, setMoveDropdownOpen] = useState(false);

  // Folder / Label creation popovers
  const [addingFolder, setAddingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [addingLabel, setAddingLabel] = useState(false);
  const [newLabelName, setNewLabelName] = useState('');
  const [newLabelColor, setNewLabelColor] = useState('#DDF32C');

  // Modals
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeInitial, setComposeInitial] = useState<ComposeInitialData | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Real-time WebSocket indicator
  const [wsLive, setWsLive] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);

  // 1. Accessible Mailboxes (Personal + Shared)
  const { data: healthData } = useQuery({
    queryKey: ['headless-mail-health'],
    queryFn: () => headlessMailApi.getHealth(),
    staleTime: 60000,
    retry: false,
  });

  const {
    data: mailboxes = [],
    isLoading: mailboxesLoading,
    refetch: refetchMailboxes,
  } = useQuery({
    queryKey: ['headless-mailboxes'],
    queryFn: () => headlessMailApi.listMailboxes(),
    enabled: accountsConnected,
    retry: false,
  });

  const activeAccessible = useMemo(() => {
    if (!mailboxes.length) return null;
    if (selectedMailboxId) {
      return mailboxes.find((m) => m.mailbox.id === selectedMailboxId) || mailboxes[0];
    }
    return mailboxes[0];
  }, [mailboxes, selectedMailboxId]);

  const activeMailboxId = activeAccessible?.mailbox.id;

  // 2. Folders & Labels for active mailbox
  const {
    data: folders = [],
    isLoading: foldersLoading,
    refetch: refetchFolders,
  } = useQuery({
    queryKey: ['headless-mail-folders', activeMailboxId],
    queryFn: () => headlessMailApi.listFolders(activeMailboxId),
    enabled: accountsConnected && Boolean(activeMailboxId),
    refetchInterval: 45000,
  });

  const { data: labels = [], refetch: refetchLabels } = useQuery({
    queryKey: ['headless-mail-labels', activeMailboxId],
    queryFn: () => headlessMailApi.listLabels(activeMailboxId),
    enabled: accountsConnected && Boolean(activeMailboxId),
  });

  const activeFolder = useMemo(() => {
    if (!folders.length) return null;
    if (selectedFolderId) {
      return folders.find((f) => f.id === selectedFolderId) || folders[0];
    }
    return folders.find((f) => f.system_role === 'inbox') || folders[0];
  }, [folders, selectedFolderId]);

  // 3. Messages List
  const {
    data: listData,
    isLoading: listLoading,
    isFetching: listFetching,
    refetch: refetchMessages,
  } = useQuery({
    queryKey: [
      'headless-mail-messages',
      activeMailboxId,
      activeFolder?.id,
      selectedLabelId,
      page,
      debouncedSearch,
      filterMode,
    ],
    queryFn: () =>
      headlessMailApi.listMessages({
        mailbox_id: activeMailboxId,
        folder_id: selectedLabelId ? undefined : activeFolder?.id,
        label_id: selectedLabelId,
        q: debouncedSearch || undefined,
        is_read: filterMode === 'unread' ? false : undefined,
        is_starred: filterMode === 'starred' ? true : undefined,
        has_attachments: filterMode === 'attachments' ? true : undefined,
        page,
        page_size: 25,
      }),
    enabled: accountsConnected && Boolean(activeMailboxId) && Boolean(activeFolder?.id || selectedLabelId),
    placeholderData: (prev) => prev,
  });

  const messages = listData?.items || [];

  // 4. Selected Message Detail + Full Thread
  const { data: selectedMessage, isLoading: detailLoading } = useQuery({
    queryKey: ['headless-mail-message', activeMailboxId, selectedMessageId],
    queryFn: async () => {
      const detail = await headlessMailApi.getMessage(selectedMessageId!, activeMailboxId, true);
      queryClient.invalidateQueries({ queryKey: ['headless-mail-folders'] });
      return detail;
    },
    enabled: accountsConnected && Boolean(activeMailboxId) && Boolean(selectedMessageId),
  });

  const { data: threadMessages = [] } = useQuery({
    queryKey: ['headless-mail-thread', activeMailboxId, selectedMessage?.thread_id],
    queryFn: () => headlessMailApi.getThread(selectedMessage!.thread_id!, activeMailboxId),
    enabled: accountsConnected && Boolean(activeMailboxId) && Boolean(selectedMessage?.thread_id),
  });

  // 5. Real-time WebSocket (wss://mail.uyol.app/api/v1/ws)
  useEffect(() => {
    if (!accountsConnected || !activeMailboxId) return;
    let alive = true;
    let reconnectTimer: number | null = null;

    const connect = () => {
      const ws = createMailWebSocket(activeMailboxId);
      if (!ws) return;
      wsRef.current = ws;

      ws.onopen = () => {
        if (alive) setWsLive(true);
      };
      ws.onmessage = (evt) => {
        try {
          const payload = JSON.parse(evt.data);
          if (payload.event === 'message.received') {
            toast('info', `Yeni məktub: ${payload.subject || 'Gələnlər qutusu yeniləndi'}`);
            queryClient.invalidateQueries({ queryKey: ['headless-mail-messages'] });
            queryClient.invalidateQueries({ queryKey: ['headless-mail-folders'] });
          } else if (payload.event === 'message.sent' || payload.event === 'message.updated') {
            queryClient.invalidateQueries({ queryKey: ['headless-mail-messages'] });
            queryClient.invalidateQueries({ queryKey: ['headless-mail-folders'] });
          }
        } catch {
          // ignore ping frames
        }
      };
      ws.onclose = () => {
        if (!alive) return;
        setWsLive(false);
        reconnectTimer = window.setTimeout(connect, 10000);
      };
      ws.onerror = () => {
        ws.close();
      };
    };

    connect();
    return () => {
      alive = false;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [accountsConnected, activeMailboxId, queryClient, toast]);

  // Not signed into accounts.uyol.app yet -> clean 1-click prompt
  if (!accountsConnected) {
    return (
      <div className="max-w-lg mx-auto py-12">
        <Card className="p-8 text-center space-y-4">
          <div className="h-14 w-14 rounded-2xl bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center mx-auto">
            <MailIcon className="h-7 w-7" />
          </div>
          <h3 className="text-xl font-bold text-[#333333] dark:text-[#F2F2F2]">
            mail.uyol.app üçün Mərkəzi Hesab Qoşulması Lazımdır
          </h3>
          <p className="text-sm text-[#666666] dark:text-[#B5B5B5] leading-relaxed">
            Yeni <strong>U-Yol Headless Mail Server</strong> birbaşa{' '}
            <code className="px-1.5 py-0.5 rounded bg-[#F2F2F7] dark:bg-[#1E1E1E] text-xs">
              accounts.uyol.app
            </code>{' '}
            tokeni ilə işləyir. Əlavə mail şifrəsi yazmadan poçt qutunuzu açmaq üçün Mərkəzi Hesablar bölməsindən qoşulun (və ya çıxıb yenidən daxil olun).
          </p>
          <div className="flex justify-center gap-2 pt-2">
            <Button variant="primary" onClick={() => navigate('/admin/accounts')}>
              accounts.uyol.app-a Qoşul
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const refreshAll = () => {
    void refetchMailboxes();
    void refetchFolders();
    void refetchLabels();
    void refetchMessages();
  };

  const handleToggleStar = async (msg: HeadlessMessageSummary, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await headlessMailApi.updateMessage(msg.id, { is_starred: !msg.is_starred }, activeMailboxId);
      void refetchMessages();
    } catch (err) {
      toast('error', extractMailError(err));
    }
  };

  const handleToggleRead = async (msg: HeadlessMessageSummary | HeadlessMessageDetail) => {
    try {
      await headlessMailApi.updateMessage(msg.id, { is_read: !msg.is_read }, activeMailboxId);
      void refetchMessages();
      void refetchFolders();
    } catch (err) {
      toast('error', extractMailError(err));
    }
  };

  const handleDeleteMsg = async (msgId: string, permanent = false) => {
    try {
      await headlessMailApi.deleteMessage(msgId, activeMailboxId, permanent);
      toast('success', permanent ? 'Məktub birdəfəlik silindi' : 'Məktub Zibil qutusuna köçürüldü');
      if (selectedMessageId === msgId) setSelectedMessageId(null);
      void refetchMessages();
      void refetchFolders();
    } catch (err) {
      toast('error', extractMailError(err));
    }
  };

  const handleMoveToRole = async (msgId: string, role: string) => {
    try {
      await headlessMailApi.updateMessage(msgId, { folder_role: role }, activeMailboxId);
      toast('success', 'Məktub köçürüldü');
      if (selectedMessageId === msgId) setSelectedMessageId(null);
      void refetchMessages();
      void refetchFolders();
    } catch (err) {
      toast('error', extractMailError(err));
    }
  };

  const handleSnooze = async (msgId: string, hours: number) => {
    try {
      const until = new Date(Date.now() + hours * 3600 * 1000).toISOString();
      await headlessMailApi.updateMessage(msgId, { snoozed_until: until }, activeMailboxId);
      toast('success', `Məktub ${hours} saat təxirə salındı (snooze)`);
      void refetchMessages();
    } catch (err) {
      toast('error', extractMailError(err));
    }
  };

  const handleToggleLabelOnMsg = async (msg: HeadlessMessageDetail, labelId: string) => {
    const has = msg.labels.some((l) => l.id === labelId);
    try {
      await headlessMailApi.updateMessage(
        msg.id,
        has ? { remove_label_ids: [labelId] } : { add_label_ids: [labelId] },
        activeMailboxId,
      );
      queryClient.invalidateQueries({ queryKey: ['headless-mail-message', activeMailboxId, msg.id] });
      void refetchMessages();
    } catch (err) {
      toast('error', extractMailError(err));
    }
  };

  const handleBulk = async (
    action: 'mark_read' | 'mark_unread' | 'star' | 'delete' | 'permanent_delete' | 'move',
    targetFolderId?: string,
  ) => {
    if (!checkedIds.length) return;
    try {
      await headlessMailApi.bulkAction({
        mailbox_id: activeMailboxId,
        message_ids: checkedIds,
        action,
        folder_id: targetFolderId,
      });
      setCheckedIds([]);
      setMoveDropdownOpen(false);
      toast('success', 'Toplu əməliyyat tamamlandı');
      void refetchMessages();
      void refetchFolders();
    } catch (err) {
      toast('error', extractMailError(err));
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    try {
      await headlessMailApi.createFolder(newFolderName.trim(), activeMailboxId);
      setNewFolderName('');
      setAddingFolder(false);
      toast('success', 'Yeni qovluq yaradıldı');
      void refetchFolders();
    } catch (err) {
      toast('error', extractMailError(err));
    }
  };

  const handleDeleteFolder = async (f: HeadlessFolder, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm(`"${f.name}" qovluğunu silmək istədiyinizə əminsiniz?`)) return;
    try {
      await headlessMailApi.deleteFolder(f.id, activeMailboxId);
      if (selectedFolderId === f.id) setSelectedFolderId(undefined);
      toast('success', 'Qovluq silindi');
      void refetchFolders();
    } catch (err) {
      toast('error', extractMailError(err));
    }
  };

  const handleCreateLabel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLabelName.trim()) return;
    try {
      await headlessMailApi.createLabel(newLabelName.trim(), newLabelColor, activeMailboxId);
      setNewLabelName('');
      setAddingLabel(false);
      toast('success', 'Yeni etiket yaradıldı');
      void refetchLabels();
    } catch (err) {
      toast('error', extractMailError(err));
    }
  };

  const handleDeleteLabel = async (labelId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await headlessMailApi.deleteLabel(labelId, activeMailboxId);
      if (selectedLabelId === labelId) setSelectedLabelId(undefined);
      void refetchLabels();
    } catch (err) {
      toast('error', extractMailError(err));
    }
  };

  const handleDownloadAttachment = async (attId: string, filename: string) => {
    try {
      const blob = await headlessMailApi.downloadAttachment(attId, activeMailboxId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast('error', extractMailError(err, 'Fayl endirilmədi'));
    }
  };

  const handleDownloadRaw = async (msgId: string, subject: string) => {
    try {
      const blob = await headlessMailApi.downloadRawEml(msgId, activeMailboxId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(subject || 'message').slice(0, 40)}.eml`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast('error', extractMailError(err, '.eml yüklənmədi'));
    }
  };

  const openReply = (msg: HeadlessMessageDetail, all = false) => {
    const toAddr = msg.reply_to || msg.from_address;
    const ccAddrs = all
      ? [
          ...(msg.to_addresses || []).map((r) => r.address),
          ...(msg.cc_addresses || []).map((r) => r.address),
        ].filter((a) => a && a !== activeAccessible?.mailbox.address && a !== toAddr)
      : [];
    setComposeInitial({
      to: toAddr,
      cc: ccAddrs.join(', '),
      subject: msg.subject?.toLowerCase().startsWith('re:') ? msg.subject : `Re: ${msg.subject || ''}`,
      bodyText: `\n\n--- ${formatFullDate(msg.received_at || msg.sent_at)} · ${msg.from_address} ---\n${msg.body_text || ''}`,
      inReplyTo: msg.rfc_message_id || undefined,
      references: [msg.references_header, msg.rfc_message_id].filter(Boolean).join(' ') || undefined,
    });
    setComposeOpen(true);
  };

  const openForward = (msg: HeadlessMessageDetail) => {
    setComposeInitial({
      subject: msg.subject?.toLowerCase().startsWith('fwd:') ? msg.subject : `Fwd: ${msg.subject || ''}`,
      bodyText: `\n\n---------- Yönləndirilmiş məktub ----------\nKimdən: ${msg.from_address}\nTarix: ${formatFullDate(msg.received_at || msg.sent_at)}\nMövzu: ${msg.subject}\n\n${msg.body_text || ''}`,
    });
    setComposeOpen(true);
  };

  const openEditDraft = (msg: HeadlessMessageDetail) => {
    setComposeInitial({
      draftId: msg.id,
      to: (msg.to_addresses || []).map((r) => r.address).join(', '),
      cc: (msg.cc_addresses || []).map((r) => r.address).join(', '),
      bcc: (msg.bcc_addresses || []).map((r) => r.address).join(', '),
      subject: msg.subject || '',
      bodyText: msg.body_text || '',
      scheduledAt: msg.scheduled_at || undefined,
      existingAttachments: msg.attachments || [],
    });
    setComposeOpen(true);
  };

  const quotaPct = activeAccessible?.mailbox.quota_bytes
    ? Math.min(100, Math.round((activeAccessible.mailbox.used_bytes / activeAccessible.mailbox.quota_bytes) * 100))
    : 0;
  const totalPages = Math.max(1, Math.ceil((listData?.total || 0) / 25));

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="h-9 w-9 rounded-[10px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center">
            <MailIcon className="h-4.5 w-4.5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold text-[#333333] dark:text-[#F2F2F2]">
                Korporativ Poçt
              </h2>
              <Badge variant={wsLive ? 'success' : 'slate'}>
                {wsLive ? (
                  <span className="inline-flex items-center gap-1">
                    <Wifi className="h-3 w-3" /> Canlı
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1">
                    <WifiOff className="h-3 w-3" /> Gözləyir
                  </span>
                )}
              </Badge>
            </div>
            <p className="text-xs text-[#666666] dark:text-[#B5B5B5]">
              {activeAccessible?.mailbox.address || 'Poçt qutusu yüklənir...'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isMailAdmin && (
            <Button variant="secondary" size="sm" onClick={() => navigate('/mail/accounts')}>
              <Settings className="h-4 w-4 mr-1.5" />
              Mail İdarəetmə Mərkəzi
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setSettingsOpen(true)}
            disabled={!activeAccessible}
          >
            <Settings className="h-4 w-4 mr-1.5" />
            Qutu Ayarları
          </Button>
          <Button variant="secondary" size="sm" onClick={refreshAll} isLoading={listFetching}>
            <RefreshCw className="h-4 w-4" />
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={!activeAccessible}
            onClick={() => {
              setComposeInitial(null);
              setComposeOpen(true);
            }}
          >
            <PenSquare className="h-4 w-4 mr-1.5" />
            Yeni Məktub
          </Button>
        </div>
      </div>

      {/* Main 3-Pane Webmail Layout */}
      <Card className="p-0 overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[70vh]">
        {/* LEFT PANE: Mailbox Switcher, Folders & Labels */}
        <div className="lg:col-span-3 xl:col-span-2 border-b lg:border-b-0 lg:border-r border-[#E6E6E6] dark:border-[#333333] p-3.5 space-y-4 bg-[#F2F2F7]/50 dark:bg-[#1E1E1E]/40">
          {/* Mailbox Switcher */}
          {mailboxes.length > 0 && (
            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
                Poçt Qutusu ({mailboxes.length})
              </label>
              <select
                value={activeMailboxId || ''}
                onChange={(e) => {
                  setSelectedMailboxId(e.target.value);
                  setSelectedFolderId(undefined);
                  setSelectedLabelId(undefined);
                  setSelectedMessageId(null);
                  setPage(1);
                }}
                className="w-full h-9 px-2.5 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#262626] text-xs font-medium"
              >
                {mailboxes.map((m) => (
                  <option key={m.mailbox.id} value={m.mailbox.id}>
                    {m.mailbox.address} {m.mailbox.mailbox_type === 'shared' ? '(Paylaşılan)' : ''}
                  </option>
                ))}
              </select>
              {activeAccessible && (
                <div className="space-y-1 pt-0.5">
                  <div className="h-1.5 rounded-full bg-[#E6E6E6] dark:bg-[#333333] overflow-hidden">
                    <div className="h-full bg-[#DDF32C]" style={{ width: `${quotaPct}%` }} />
                  </div>
                  <p className="text-[10px] text-[#737373] flex justify-between">
                    <span>{formatSize(activeAccessible.mailbox.used_bytes)}</span>
                    <span>{formatSize(activeAccessible.mailbox.quota_bytes)}</span>
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Folders */}
          <div className="space-y-1">
            <div className="flex items-center justify-between px-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
                Qovluqlar
              </span>
              <button
                type="button"
                title="Yeni qovluq"
                onClick={() => setAddingFolder((v) => !v)}
                className="p-0.5 rounded hover:bg-[#E6E6E6] dark:hover:bg-[#333333]"
              >
                <FolderPlus className="h-3.5 w-3.5 text-[#666666]" />
              </button>
            </div>

            {addingFolder && (
              <form onSubmit={handleCreateFolder} className="flex gap-1 pb-1">
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="Qovluq adı..."
                  className="flex-1 min-w-0 h-8 px-2 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] bg-white dark:bg-[#262626] text-xs"
                  autoFocus
                />
                <button
                  type="submit"
                  className="px-2 h-8 rounded-[8px] bg-[#DDF32C] text-[#1E1E1E] text-xs font-semibold"
                >
                  +
                </button>
              </form>
            )}

            {foldersLoading || mailboxesLoading ? (
              <Skeleton className="h-36 w-full" />
            ) : (
              folders.map((f) => {
                const Icon = folderIcon(f.system_role);
                const isActive = !selectedLabelId && activeFolder?.id === f.id;
                return (
                  <div
                    key={f.id}
                    onClick={() => {
                      setSelectedFolderId(f.id);
                      setSelectedLabelId(undefined);
                      setSelectedMessageId(null);
                      setCheckedIds([]);
                      setPage(1);
                    }}
                    className={`group flex items-center justify-between px-2.5 py-2 rounded-[10px] cursor-pointer text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-[#DDF32C] text-[#1E1E1E] font-semibold'
                        : 'text-[#3A3A3A] dark:text-[#CCCCCC] hover:bg-[#E6E6E6]/70 dark:hover:bg-[#333333]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0 truncate">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{folderDisplayName(f)}</span>
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {f.unread_count > 0 && (
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                            isActive ? 'bg-[#1E1E1E] text-[#DDF32C]' : 'bg-[#1E1E1E] text-white'
                          }`}
                        >
                          {f.unread_count}
                        </span>
                      )}
                      {!f.system_role && (
                        <button
                          type="button"
                          onClick={(e) => handleDeleteFolder(f, e)}
                          className="opacity-0 group-hover:opacity-100 text-red-600 p-0.5"
                          title="Qovluğu sil"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Labels */}
          <div className="space-y-1 pt-2 border-t border-[#E6E6E6] dark:border-[#333333]">
            <div className="flex items-center justify-between px-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
                Etiketlər
              </span>
              <button
                type="button"
                title="Yeni etiket"
                onClick={() => setAddingLabel((v) => !v)}
                className="p-0.5 rounded hover:bg-[#E6E6E6] dark:hover:bg-[#333333]"
              >
                <Plus className="h-3.5 w-3.5 text-[#666666]" />
              </button>
            </div>

            {addingLabel && (
              <form onSubmit={handleCreateLabel} className="flex items-center gap-1 pb-1">
                <input
                  type="color"
                  value={newLabelColor}
                  onChange={(e) => setNewLabelColor(e.target.value)}
                  className="h-8 w-7 rounded cursor-pointer border-0"
                />
                <input
                  type="text"
                  value={newLabelName}
                  onChange={(e) => setNewLabelName(e.target.value)}
                  placeholder="Etiket..."
                  className="flex-1 min-w-0 h-8 px-2 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] bg-white dark:bg-[#262626] text-xs"
                />
                <button
                  type="submit"
                  className="px-2 h-8 rounded-[8px] bg-[#DDF32C] text-[#1E1E1E] text-xs font-semibold"
                >
                  +
                </button>
              </form>
            )}

            {labels.map((lbl) => {
              const isActive = selectedLabelId === lbl.id;
              return (
                <div
                  key={lbl.id}
                  onClick={() => {
                    setSelectedLabelId(isActive ? undefined : lbl.id);
                    setSelectedMessageId(null);
                    setPage(1);
                  }}
                  className={`group flex items-center justify-between px-2.5 py-1.5 rounded-[10px] cursor-pointer text-xs ${
                    isActive
                      ? 'bg-[#DDF32C] text-[#1E1E1E] font-semibold'
                      : 'text-[#3A3A3A] dark:text-[#CCCCCC] hover:bg-[#E6E6E6]/70 dark:hover:bg-[#333333]'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: lbl.color || '#DDF32C' }}
                    />
                    <span className="truncate">{lbl.name}</span>
                  </span>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteLabel(lbl.id, e)}
                    className="opacity-0 group-hover:opacity-100 text-red-600 p-0.5"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* MIDDLE PANE: Messages List */}
        <div
          className={`lg:col-span-4 xl:col-span-4 border-b lg:border-b-0 lg:border-r border-[#E6E6E6] dark:border-[#333333] flex flex-col ${
            selectedMessageId ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* Search & Filter Bar */}
          <div className="p-3 border-b border-[#E6E6E6] dark:border-[#333333] space-y-2">
            <div className="relative">
              <Search className="h-4 w-4 text-[#8C8C8C] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Məktublarda axtar..."
                className="w-full h-9 pl-9 pr-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#F2F2F7]/60 dark:bg-[#1E1E1E] text-xs"
              />
            </div>

            <div className="flex items-center justify-between gap-1.5 flex-wrap">
              <div className="flex items-center gap-1">
                {(['all', 'unread', 'starred', 'attachments'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setFilterMode(m);
                      setPage(1);
                    }}
                    className={`px-2 py-1 rounded-[8px] text-[11px] font-medium ${
                      filterMode === m
                        ? 'bg-[#1E1E1E] text-[#DDF32C]'
                        : 'text-[#666666] hover:bg-[#F2F2F2] dark:text-[#CCCCCC] dark:hover:bg-[#333333]'
                    }`}
                  >
                    {m === 'all'
                      ? 'Hamısı'
                      : m === 'unread'
                        ? 'Oxunmamış'
                        : m === 'starred'
                          ? 'Ulduzlu'
                          : 'Fayllı'}
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-[#737373]">{listData?.total ?? 0} məktub</span>
            </div>

            {/* Bulk Action Strip */}
            {checkedIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-[#E6E6E6] dark:border-[#333333] text-xs">
                <span className="font-semibold text-[#333333] dark:text-[#DDF32C] mr-1">
                  {checkedIds.length} seçilib:
                </span>
                <button
                  type="button"
                  onClick={() => handleBulk('mark_read')}
                  className="px-2 py-1 rounded bg-[#F2F2F7] dark:bg-[#1E1E1E] hover:bg-[#DDF32C] hover:text-[#1E1E1E]"
                >
                  Oxunmuş
                </button>
                <button
                  type="button"
                  onClick={() => handleBulk('star')}
                  className="px-2 py-1 rounded bg-[#F2F2F7] dark:bg-[#1E1E1E] hover:bg-[#DDF32C] hover:text-[#1E1E1E]"
                >
                  Ulduzla
                </button>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setMoveDropdownOpen((v) => !v)}
                    className="px-2 py-1 rounded bg-[#F2F2F7] dark:bg-[#1E1E1E] inline-flex items-center gap-1"
                  >
                    <FolderInput className="h-3 w-3" /> Köçür
                  </button>
                  {moveDropdownOpen && (
                    <div className="absolute left-0 top-full mt-1 z-20 w-40 rounded-[10px] bg-white dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] shadow-lg p-1">
                      {folders.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => handleBulk('move', f.id)}
                          className="w-full text-left px-2.5 py-1.5 rounded text-xs hover:bg-[#F2F2F7] dark:hover:bg-[#333333]"
                        >
                          {folderDisplayName(f)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    handleBulk(activeFolder?.system_role === 'trash' ? 'permanent_delete' : 'delete')
                  }
                  className="px-2 py-1 rounded bg-red-500/15 text-red-600"
                >
                  Sil
                </button>
              </div>
            )}
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto divide-y divide-[#E6E6E6] dark:divide-[#333333]">
            {listLoading ? (
              <div className="p-4 space-y-3">
                {[1, 2, 3, 4, 5].map((i) => (
                  <Skeleton key={i} className="h-16 w-full" />
                ))}
              </div>
            ) : messages.length === 0 ? (
              <div className="py-16 text-center px-4 text-sm text-[#737373]">
                Bu bölmədə məktub yoxdur.
              </div>
            ) : (
              messages.map((msg) => {
                const isSelected = selectedMessageId === msg.id;
                const isChecked = checkedIds.includes(msg.id);
                return (
                  <div
                    key={msg.id}
                    onClick={() => setSelectedMessageId(msg.id)}
                    className={`px-3.5 py-3 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#DDF32C]/20 border-l-3 border-l-[#DDF32C]'
                        : !msg.is_read
                          ? 'bg-[#FCFCFC] dark:bg-[#262626]'
                          : 'bg-[#F2F2F7]/30 dark:bg-[#1E1E1E]/20'
                    } hover:bg-[#F2F2F7] dark:hover:bg-[#333333]/60`}
                  >
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCheckedIds((prev) =>
                            isChecked ? prev.filter((id) => id !== msg.id) : [...prev, msg.id],
                          );
                        }}
                        className="mt-0.5 text-[#8C8C8C] hover:text-[#333333]"
                      >
                        {isChecked ? (
                          <CheckSquare className="h-4 w-4 text-[#1E1E1E] dark:text-[#DDF32C]" />
                        ) : (
                          <Square className="h-4 w-4" />
                        )}
                      </button>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-xs truncate ${
                              !msg.is_read
                                ? 'font-bold text-[#1E1E1E] dark:text-white'
                                : 'font-medium text-[#3A3A3A] dark:text-[#CCCCCC]'
                            }`}
                          >
                            {msg.from_name || msg.from_address}
                          </span>
                          <span className="text-[10px] text-[#737373] shrink-0">
                            {formatMailDate(msg.received_at || msg.sent_at)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <p
                            className={`text-xs truncate ${
                              !msg.is_read
                                ? 'font-semibold text-[#333333] dark:text-[#F2F2F2]'
                                : 'text-[#555555] dark:text-[#B5B5B5]'
                            }`}
                          >
                            {msg.is_draft && (
                              <span className="text-amber-600 font-semibold mr-1">[Qaralama]</span>
                            )}
                            {msg.subject || '(Mövzusuz)'}
                          </p>
                          <div className="flex items-center gap-1 shrink-0">
                            {msg.has_attachments && <Paperclip className="h-3 w-3 text-[#737373]" />}
                            <button type="button" onClick={(e) => handleToggleStar(msg, e)}>
                              <Star
                                className={`h-3.5 w-3.5 ${
                                  msg.is_starred
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-[#B5B5B5] hover:text-amber-400'
                                }`}
                              />
                            </button>
                          </div>
                        </div>
                        <p className="text-[11px] text-[#737373] truncate mt-0.5">
                          {msg.snippet || ''}
                        </p>
                        {msg.labels.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {msg.labels.map((l) => (
                              <span
                                key={l.id}
                                className="px-1.5 py-0.5 rounded text-[9px] font-semibold text-[#1E1E1E]"
                                style={{ backgroundColor: l.color || '#DDF32C' }}
                              >
                                {l.name}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="px-3 py-2 border-t border-[#E6E6E6] dark:border-[#333333] flex items-center justify-between text-xs">
              <Button
                size="sm"
                variant="secondary"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
              <span className="text-[#666666] dark:text-[#B5B5B5]">
                {page} / {totalPages}
              </span>
              <Button
                size="sm"
                variant="secondary"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
        </div>

        {/* RIGHT PANE: Thread / Message Detail */}
        <div
          className={`lg:col-span-5 xl:col-span-6 flex flex-col ${
            selectedMessageId ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {!selectedMessageId ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-[#737373] space-y-2">
              <MailOpen className="h-10 w-10 opacity-40" />
              <p className="text-sm font-medium">Oxumaq üçün siyahıdan məktub seçin</p>
            </div>
          ) : detailLoading || !selectedMessage ? (
            <div className="p-6 space-y-4">
              <Skeleton className="h-8 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-64 w-full" />
            </div>
          ) : (
            <div className="flex-1 flex flex-col overflow-hidden">
              {/* Detail Action Bar */}
              <div className="px-4 py-2.5 border-b border-[#E6E6E6] dark:border-[#333333] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedMessageId(null)}
                    className="lg:hidden p-1.5 rounded hover:bg-[#F2F2F2]"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  {selectedMessage.is_draft ? (
                    <Button size="sm" variant="primary" onClick={() => openEditDraft(selectedMessage)}>
                      <PenSquare className="h-3.5 w-3.5 mr-1" />
                      Qaralamanı Redaktə Et / Göndər
                    </Button>
                  ) : (
                    <>
                      <Button size="sm" variant="secondary" onClick={() => openReply(selectedMessage, false)}>
                        <Reply className="h-3.5 w-3.5 mr-1" />
                        Cavabla
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => openReply(selectedMessage, true)}>
                        <ReplyAll className="h-3.5 w-3.5 mr-1" />
                        Hamısına
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => openForward(selectedMessage)}>
                        <Forward className="h-3.5 w-3.5 mr-1" />
                        Yönləndir
                      </Button>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    title="Oxunmamış / Oxunmuş"
                    onClick={() => handleToggleRead(selectedMessage)}
                    className="p-1.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] hover:bg-[#F2F2F2]"
                  >
                    <MailOpen className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Arxivlə"
                    onClick={() => handleMoveToRole(selectedMessage.id, 'archive')}
                    className="p-1.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] hover:bg-[#F2F2F2]"
                  >
                    <Archive className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="4 saat təxirə sal (Snooze)"
                    onClick={() => handleSnooze(selectedMessage.id, 4)}
                    className="p-1.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] hover:bg-[#F2F2F2]"
                  >
                    <Clock className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Orijinal .eml yüklə"
                    onClick={() => handleDownloadRaw(selectedMessage.id, selectedMessage.subject)}
                    className="p-1.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] hover:bg-[#F2F2F2]"
                  >
                    <FileCode2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title={activeFolder?.system_role === 'trash' ? 'Birdəfəlik sil' : 'Zibil qutusuna at'}
                    onClick={() =>
                      handleDeleteMsg(selectedMessage.id, activeFolder?.system_role === 'trash')
                    }
                    className="p-1.5 rounded-[8px] border border-[#E6E6E6] dark:border-[#333333] hover:bg-red-500/15 text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Message Content + Thread History */}
              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-semibold text-[#333333] dark:text-[#F2F2F2]">
                      {selectedMessage.subject || '(Mövzusuz)'}
                    </h3>
                    {selectedMessage.virus_status && (
                      <Badge variant={selectedMessage.virus_status === 'clean' ? 'success' : 'danger'}>
                        <ShieldCheck className="h-3 w-3 mr-1" />
                        ClamAV: {selectedMessage.virus_status}
                      </Badge>
                    )}
                    {selectedMessage.spam_status && selectedMessage.spam_status !== 'ham' && (
                      <Badge variant="warning">Spam: {selectedMessage.spam_status}</Badge>
                    )}
                  </div>

                  <div className="text-xs text-[#666666] dark:text-[#B5B5B5] space-y-0.5">
                    <p>
                      <strong className="text-[#333333] dark:text-[#F2F2F2]">Kimdən:</strong>{' '}
                      {selectedMessage.from_name ? `${selectedMessage.from_name} ` : ''}
                      &lt;{selectedMessage.from_address}&gt;
                    </p>
                    <p>
                      <strong className="text-[#333333] dark:text-[#F2F2F2]">Kimə:</strong>{' '}
                      {(selectedMessage.to_addresses || []).map((r) => r.address).join(', ') || '—'}
                    </p>
                    {selectedMessage.cc_addresses && selectedMessage.cc_addresses.length > 0 && (
                      <p>
                        <strong className="text-[#333333] dark:text-[#F2F2F2]">CC:</strong>{' '}
                        {selectedMessage.cc_addresses.map((r) => r.address).join(', ')}
                      </p>
                    )}
                    <p>
                      <strong className="text-[#333333] dark:text-[#F2F2F2]">Tarix:</strong>{' '}
                      {formatFullDate(selectedMessage.received_at || selectedMessage.sent_at)}
                    </p>
                  </div>

                  {/* Quick Label Picker */}
                  {labels.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <Tag className="h-3.5 w-3.5 text-[#737373]" />
                      {labels.map((l) => {
                        const attached = selectedMessage.labels.some((ml) => ml.id === l.id);
                        return (
                          <button
                            key={l.id}
                            type="button"
                            onClick={() => handleToggleLabelOnMsg(selectedMessage, l.id)}
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border transition-opacity ${
                              attached ? 'opacity-100 border-[#1E1E1E]' : 'opacity-45 hover:opacity-80 border-transparent'
                            }`}
                            style={{ backgroundColor: l.color || '#DDF32C', color: '#1E1E1E' }}
                          >
                            {attached ? '✓ ' : '+ '}
                            {l.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Body */}
                <div className="rounded-[12px] border border-[#E6E6E6] dark:border-[#333333] overflow-hidden bg-white">
                  {selectedMessage.body_html ? (
                    <iframe
                      title="Email body"
                      sandbox="allow-same-origin"
                      srcDoc={buildSafeEmailSrcDoc(selectedMessage.body_html)}
                      className="w-full min-h-[320px] border-0"
                    />
                  ) : (
                    <pre className="p-4 text-sm text-[#333333] whitespace-pre-wrap font-sans leading-relaxed">
                      {selectedMessage.body_text || '(Məzmun boşdur)'}
                    </pre>
                  )}
                </div>

                {/* Attachments */}
                {selectedMessage.attachments && selectedMessage.attachments.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-[#333333] dark:text-[#F2F2F2] flex items-center gap-1.5">
                      <Paperclip className="h-3.5 w-3.5" />
                      Əlavə Fayllar ({selectedMessage.attachments.length})
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {selectedMessage.attachments.map((att) => (
                        <button
                          key={att.id}
                          type="button"
                          onClick={() => handleDownloadAttachment(att.id, att.filename)}
                          className="inline-flex items-center gap-2 px-3 py-2 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] bg-[#F2F2F7] dark:bg-[#1E1E1E] hover:border-[#DDF32C] text-xs"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span className="font-medium max-w-[180px] truncate">{att.filename}</span>
                          <span className="text-[#737373]">({formatSize(att.size_bytes)})</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Other messages in the same thread */}
                {threadMessages.length > 1 && (
                  <div className="pt-4 border-t border-[#E6E6E6] dark:border-[#333333] space-y-2">
                    <p className="text-xs font-semibold text-[#666666] dark:text-[#B5B5B5]">
                      Yazışma tarixçəsi ({threadMessages.length} mesaj)
                    </p>
                    <div className="space-y-2">
                      {threadMessages
                        .filter((tm) => tm.id !== selectedMessage.id)
                        .map((tm) => (
                          <div
                            key={tm.id}
                            onClick={() => setSelectedMessageId(tm.id)}
                            className="p-3 rounded-[10px] border border-[#E6E6E6] dark:border-[#333333] hover:bg-[#F2F2F7] dark:hover:bg-[#1E1E1E] cursor-pointer text-xs"
                          >
                            <div className="flex justify-between gap-2">
                              <span className="font-semibold">{tm.from_name || tm.from_address}</span>
                              <span className="text-[#737373]">{formatMailDate(tm.received_at || tm.sent_at)}</span>
                            </div>
                            <p className="text-[#666666] dark:text-[#B5B5B5] truncate mt-0.5">
                              {tm.snippet || tm.body_text?.slice(0, 120)}
                            </p>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </Card>

      {/* Compose Modal */}
      <ComposeModal
        isOpen={composeOpen}
        mailboxId={activeMailboxId}
        fromEmail={activeAccessible?.mailbox.address || ''}
        signatureText={activeAccessible?.mailbox.signature_text}
        initialData={composeInitial}
        onClose={() => setComposeOpen(false)}
        onSent={refreshAll}
      />

      {/* Mailbox Settings, Shared Access, Filters & App Passwords Modal */}
      <MailSettingsModal
        isOpen={settingsOpen}
        accessibleMailbox={activeAccessible}
        folders={folders}
        labels={labels}
        clientConfig={healthData?.clientConfig}
        onClose={() => setSettingsOpen(false)}
        onUpdated={refreshAll}
      />
    </div>
  );
};

export default Mail;

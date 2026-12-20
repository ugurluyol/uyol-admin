import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Mail as MailIcon,
  Inbox,
  Send,
  FileText,
  Archive,
  AlertOctagon,
  Trash2,
  Folder,
  PenSquare,
  Search,
  RefreshCw,
  Star,
  Paperclip,
  Reply,
  ReplyAll,
  Forward,
  MailOpen,
  Download,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  Users,
  FolderInput,
  CheckSquare,
  Square,
  ArrowLeft,
  Lock,
  Eye,
  EyeOff,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { useDebounce } from '../../hooks/useDebounce';
import { mailApi } from '../../api/mail.api';
import { MailFolder, MailMessageDetail, MailMessageSummary } from '../../types/mail';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Input from '../../components/ui/Input';
import Badge from '../../components/ui/Badge';
import Skeleton from '../../components/ui/Skeleton';
import { ConfirmationModal } from '../../components/modal/ConfirmationModal';
import { ComposeInitialData, ComposeModal } from './ComposeModal';

function formatMailDate(iso: string): string {
  try {
    const d = new Date(iso);
    const now = new Date();
    const sameDay =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    if (sameDay) {
      return d.toLocaleTimeString('az-AZ', { hour: '2-digit', minute: '2-digit' });
    }
    const sameYear = d.getFullYear() === now.getFullYear();
    if (sameYear) {
      return d.toLocaleDateString('az-AZ', { day: '2-digit', month: 'short' });
    }
    return d.toLocaleDateString('az-AZ', { day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch {
    return '';
  }
}

function formatFullDate(iso: string): string {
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
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFolderIcon(type: MailFolder['type']) {
  switch (type) {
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

function buildSafeEmailSrcDoc(bodyHtml: string): string {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  body {
    margin: 0;
    padding: 16px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    font-size: 14px;
    line-height: 1.6;
    color: #1e293b;
    background: #ffffff;
    word-break: break-word;
  }
  img { max-width: 100%; height: auto; }
  a { color: #7c3aed; }
  blockquote {
    margin: 12px 0;
    padding-left: 12px;
    border-left: 3px solid #cbd5e1;
    color: #475569;
  }
  pre {
    background: #f8fafc;
    padding: 12px;
    border-radius: 8px;
    overflow-x: auto;
  }
</style>
</head>
<body>${bodyHtml}</body>
</html>`;
}

export const Mail: React.FC = () => {
  const { user, isSuperAdmin, mailSession, mailEmail, setMailConnection } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // Mailbox connection state (for legacy non-@uyol.app admin accounts or expired mail session)
  const [connectEmail, setConnectEmail] = useState(
    user?.email?.endsWith('@uyol.app') ? user.email : ''
  );
  const [connectPassword, setConnectPassword] = useState('');
  const [showConnectPw, setShowConnectPw] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);

  // Mail client state
  const [activeFolder, setActiveFolder] = useState('INBOX');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 400);
  const [filterMode, setFilterMode] = useState<'all' | 'unread' | 'starred'>('all');
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [checkedUids, setCheckedUids] = useState<string[]>([]);
  const [moveDropdownOpen, setMoveDropdownOpen] = useState(false);

  // Modals
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeInitial, setComposeInitial] = useState<ComposeInitialData | null>(null);
  const [emptyTrashModalOpen, setEmptyTrashModalOpen] = useState(false);
  const [isEmptyingTrash, setIsEmptyingTrash] = useState(false);

  // Change own password modal
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [isChangingPw, setIsChangingPw] = useState(false);

  const hasMailSession = Boolean(mailSession);

  // Folders query
  const {
    data: foldersData,
    isLoading: foldersLoading,
    error: foldersError,
    refetch: refetchFolders,
  } = useQuery({
    queryKey: ['mail-folders', mailEmail],
    queryFn: () => mailApi.getFolders(),
    enabled: hasMailSession,
    refetchInterval: 45000,
    retry: false,
  });

  const folders = foldersData?.folders || [];
  const activeFolderObj = useMemo(
    () => folders.find((f) => f.name === activeFolder),
    [folders, activeFolder]
  );

  // Messages list query
  const {
    data: listData,
    isLoading: listLoading,
    isFetching: listFetching,
    refetch: refetchMessages,
  } = useQuery({
    queryKey: ['mail-messages', mailEmail, activeFolder, page, debouncedSearch, filterMode],
    queryFn: () =>
      mailApi.getMessages({
        folder: activeFolder,
        page,
        pageSize: 25,
        search: debouncedSearch,
        filter: filterMode,
      }),
    enabled: hasMailSession && !foldersError,
    placeholderData: (prev) => prev,
    retry: false,
  });

  const messages = listData?.messages || [];

  // Selected message detail query
  const {
    data: selectedMessage,
    isLoading: detailLoading,
  } = useQuery({
    queryKey: ['mail-message', mailEmail, activeFolder, selectedUid],
    queryFn: async () => {
      const detail = await mailApi.getMessage(selectedUid!, activeFolder, true);
      // Refresh unread badge counts & list seen state silently
      queryClient.invalidateQueries({ queryKey: ['mail-folders'] });
      queryClient.setQueryData(
        ['mail-messages', mailEmail, activeFolder, page, debouncedSearch, filterMode],
        (old: any) => {
          if (!old?.messages) return old;
          return {
            ...old,
            messages: old.messages.map((m: MailMessageSummary) =>
              m.uid === selectedUid ? { ...m, seen: true } : m
            ),
          };
        }
      );
      return detail;
    },
    enabled: hasMailSession && Boolean(selectedUid),
    retry: false,
  });

  const handleConnectMailbox = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsConnecting(true);
    try {
      const res = await mailApi.connectMailbox(connectEmail.trim(), connectPassword);
      setMailConnection(res.mailSession, res.mailEmail);
      setConnectPassword('');
      toast('success', `${res.mailEmail} poçt qutusuna qoşuldunuz`);
      queryClient.invalidateQueries({ queryKey: ['mail-folders'] });
      queryClient.invalidateQueries({ queryKey: ['mail-messages'] });
    } catch (err: any) {
      toast(
        'error',
        err.response?.data?.message || err.response?.data?.detail || 'Poçt qutusuna qoşulma alınmadı'
      );
    } finally {
      setIsConnecting(false);
    }
  };

  const refreshAll = () => {
    refetchFolders();
    refetchMessages();
    if (selectedUid) {
      queryClient.invalidateQueries({ queryKey: ['mail-message', mailEmail, activeFolder, selectedUid] });
    }
  };

  const handleSelectFolder = (folderName: string) => {
    setActiveFolder(folderName);
    setPage(1);
    setSelectedUid(null);
    setCheckedUids([]);
    setMoveDropdownOpen(false);
  };

  const toggleCheck = (uid: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setCheckedUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const toggleSelectAll = () => {
    if (checkedUids.length === messages.length && messages.length > 0) {
      setCheckedUids([]);
    } else {
      setCheckedUids(messages.map((m) => m.uid));
    }
  };

  const handleToggleStar = async (msg: MailMessageSummary | MailMessageDetail, e?: React.MouseEvent) => {
    e?.stopPropagation();
    try {
      await mailApi.updateFlags(msg.uid, { folder: activeFolder, flagged: !msg.flagged });
      refreshAll();
    } catch {
      toast('error', 'Ulduz statusu yenilənmədi');
    }
  };

  const handleMarkSeen = async (uids: string[], seen: boolean) => {
    if (uids.length === 0) return;
    try {
      await mailApi.bulkFlags({ folder: activeFolder, uids, seen });
      toast('success', seen ? 'Oxunmuş kimi işarələndi' : 'Oxunmamış kimi işarələndi');
      setCheckedUids([]);
      refreshAll();
    } catch {
      toast('error', 'Əməliyyat uğursuz oldu');
    }
  };

  const handleDelete = async (uids: string[]) => {
    if (uids.length === 0) return;
    const isTrash = activeFolderObj?.type === 'trash';
    try {
      await mailApi.deleteMessages({ folder: activeFolder, uids, permanent: isTrash });
      toast('success', isTrash ? 'Məktub həmişəlik silindi' : 'Zibil qutusuna köçürüldü');
      if (selectedUid && uids.includes(selectedUid)) {
        setSelectedUid(null);
      }
      setCheckedUids([]);
      refreshAll();
    } catch {
      toast('error', 'Silinmə zamanı xəta baş verdi');
    }
  };

  const handleMove = async (uids: string[], targetFolder: string) => {
    if (uids.length === 0) return;
    try {
      await mailApi.moveMessages({ sourceFolder: activeFolder, targetFolder, uids });
      toast('success', 'Məktub köçürüldü');
      if (selectedUid && uids.includes(selectedUid)) {
        setSelectedUid(null);
      }
      setCheckedUids([]);
      setMoveDropdownOpen(false);
      refreshAll();
    } catch {
      toast('error', 'Köçürmə uğursuz oldu');
    }
  };

  const handleEmptyTrash = async () => {
    setIsEmptyingTrash(true);
    try {
      const res = await mailApi.emptyTrash();
      toast('success', `Zibil qutusu təmizləndi (${res.deleted} məktub silindi)`);
      setEmptyTrashModalOpen(false);
      setSelectedUid(null);
      setCheckedUids([]);
      refreshAll();
    } catch {
      toast('error', 'Zibil qutusu təmizlənmədi');
    } finally {
      setIsEmptyingTrash(false);
    }
  };

  const openComposeNew = () => {
    setComposeInitial({ mode: 'new' });
    setComposeOpen(true);
  };

  const openReply = (detail: MailMessageDetail, replyAll: boolean) => {
    const replyTarget =
      detail.replyTo?.[0]?.email || detail.from.email || '';
    const ccEmails = replyAll
      ? [...detail.to, ...detail.cc]
          .map((a) => a.email)
          .filter((em) => em && em.toLowerCase() !== (mailEmail || '').toLowerCase() && em.toLowerCase() !== replyTarget.toLowerCase())
      : [];
    const subj = detail.subject.toLowerCase().startsWith('re:')
      ? detail.subject
      : `Re: ${detail.subject}`;
    const quoted = `<br/><br/><div style="border-left:3px solid #cbd5e1;padding-left:12px;color:#64748b;">
      <p style="font-size:12px;margin:0 0 8px 0;"><strong>${detail.from.name} &lt;${detail.from.email}&gt;</strong> — ${formatFullDate(detail.date)}:</p>
      ${detail.bodyHtml || `<pre style="white-space:pre-wrap;font-family:inherit;">${detail.bodyText}</pre>`}
    </div>`;
    setComposeInitial({
      mode: replyAll ? 'replyAll' : 'reply',
      to: replyTarget,
      cc: ccEmails.join(', '),
      subject: subj,
      bodyHtml: quoted,
      inReplyTo: detail.messageId,
      references: [detail.references, detail.messageId].filter(Boolean).join(' '),
    });
    setComposeOpen(true);
  };

  const openForward = (detail: MailMessageDetail) => {
    const subj = detail.subject.toLowerCase().startsWith('fwd:')
      ? detail.subject
      : `Fwd: ${detail.subject}`;
    const forwarded = `<br/><br/><div style="border-left:3px solid #cbd5e1;padding-left:12px;color:#64748b;">
      <p style="font-size:12px;margin:0 0 8px 0;">
        ---------- Yönləndirilmiş məktub ----------<br/>
        <strong>Kimdən:</strong> ${detail.from.name} &lt;${detail.from.email}&gt;<br/>
        <strong>Tarix:</strong> ${formatFullDate(detail.date)}<br/>
        <strong>Mövzu:</strong> ${detail.subject}
      </p>
      ${detail.bodyHtml || `<pre style="white-space:pre-wrap;font-family:inherit;">${detail.bodyText}</pre>`}
    </div>`;
    setComposeInitial({
      mode: 'forward',
      to: '',
      subject: subj,
      bodyHtml: forwarded,
    });
    setComposeOpen(true);
  };

  const openDraftForEdit = (detail: MailMessageDetail) => {
    setComposeInitial({
      mode: 'draft',
      to: detail.to.map((a) => a.email).join(', '),
      cc: detail.cc.map((a) => a.email).join(', '),
      subject: detail.subject === '(Mövzusuz)' ? '' : detail.subject,
      bodyHtml: detail.bodyHtml || detail.bodyText.replace(/\n/g, '<br/>'),
      draftUid: detail.uid,
    });
    setComposeOpen(true);
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPw.length < 6) {
      toast('error', 'Yeni şifrə ən azı 6 simvol olmalıdır');
      return;
    }
    if (newPw !== confirmPw) {
      toast('error', 'Yeni şifrələr uyğun gəlmir');
      return;
    }
    setIsChangingPw(true);
    try {
      const res = await mailApi.changeOwnPassword(curPw, newPw);
      if (res.mailSession && mailEmail) {
        setMailConnection(res.mailSession, mailEmail);
      }
      toast('success', res.message || 'Şifrə yeniləndi');
      setPwModalOpen(false);
      setCurPw('');
      setNewPw('');
      setConfirmPw('');
    } catch (err: any) {
      toast('error', err.response?.data?.message || err.response?.data?.detail || 'Şifrə dəyişdirilmədi');
    } finally {
      setIsChangingPw(false);
    }
  };

  const needsMailboxAuth = !hasMailSession || Boolean((foldersError as any)?.response?.status === 401 || (foldersError as any)?.response?.status === 428);

  if (needsMailboxAuth) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">
              UYOL Mail (Poçt)
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              Korporativ @uyol.app e-poçt qutunuza qoşularaq məktubları idarə edin.
            </p>
          </div>
          {isSuperAdmin && (
            <Button onClick={() => navigate('/mail/accounts')}>
              <Users className="h-4 w-4 mr-2" />
              Mail Hesablarını İdarə Et
            </Button>
          )}
        </div>

        <div className="max-w-md mx-auto pt-4">
          <Card className="p-7 space-y-5">
            <div className="text-center space-y-2">
              <div className="h-12 w-12 rounded-2xl bg-brand-100 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 flex items-center justify-center mx-auto">
                <MailIcon className="h-6 w-6" />
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Poçt Qutusuna Qoşul
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                @uyol.app hesabınızla daxil olduqda poçt qutunuz avtomatik açılır. Hazırkı sessiya üçün poçt məlumatlarınızı daxil edin.
              </p>
            </div>

            <form onSubmit={handleConnectMailbox} className="space-y-4">
              <Input
                label="E-poçt ünvanı"
                type="email"
                placeholder="admin@uyol.app"
                value={connectEmail}
                onChange={(e) => setConnectEmail(e.target.value)}
                required
              />
              <div className="relative">
                <Input
                  label="Poçt şifrəsi"
                  type={showConnectPw ? 'text' : 'password'}
                  placeholder="••••••"
                  value={connectPassword}
                  onChange={(e) => setConnectPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowConnectPw(!showConnectPw)}
                  className="absolute right-3.5 top-[34px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  {showConnectPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <Button type="submit" className="w-full" isLoading={isConnecting}>
                <Lock className="h-4 w-4 mr-2" />
                Poçt Qutusunu Aç
              </Button>
            </form>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">
              UYOL Mail
            </h2>
            <Badge variant="info">{mailEmail || foldersData?.email}</Badge>
          </div>
          <p className="text-sm text-slate-400 mt-0.5">
            Korporativ poçt qutusu — mail.uyol.app ilə canlı inteqrasiya.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setPwModalOpen(true)}>
            <KeyRound className="h-4 w-4 mr-1.5" />
            Şifrəni Dəyiş
          </Button>
          {isSuperAdmin && (
            <Button variant="outline" size="sm" onClick={() => navigate('/mail/accounts')}>
              <Users className="h-4 w-4 mr-1.5" />
              Mail Hesabları
            </Button>
          )}
          <Button size="sm" onClick={openComposeNew}>
            <PenSquare className="h-4 w-4 mr-1.5" />
            Yeni Məktub
          </Button>
        </div>
      </div>

      {/* Main 3-Pane Webmail Workspace */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden flex flex-col lg:flex-row h-[calc(100vh-195px)] min-h-[560px]">
        {/* Pane 1: Folders Rail */}
        <aside className="w-full lg:w-56 xl:w-60 border-b lg:border-b-0 lg:border-r border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-col shrink-0">
          <div className="p-3 hidden lg:block space-y-2">
            <Button className="w-full py-2.5" onClick={openComposeNew}>
              <PenSquare className="h-4 w-4 mr-2" />
              Yeni Məktub
            </Button>
            {isSuperAdmin && (
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => navigate('/mail/accounts')}
              >
                Mail Hesabları
              </Button>
            )}
          </div>

          <nav className="flex lg:flex-col gap-1 px-2.5 py-2 overflow-x-auto lg:overflow-y-auto flex-1">
            {foldersLoading ? (
              <div className="space-y-2 p-2 w-full">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
              </div>
            ) : (
              folders.map((folder) => {
                const Icon = getFolderIcon(folder.type);
                const isActive = folder.name === activeFolder;
                return (
                  <button
                    key={folder.name}
                    type="button"
                    onClick={() => handleSelectFolder(folder.name)}
                    className={`flex items-center justify-between px-3 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all ${
                      isActive
                        ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-850 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          isActive ? 'text-brand-600 dark:text-brand-400' : 'text-slate-400'
                        }`}
                      />
                      <span className="truncate">{folder.displayName}</span>
                    </span>
                    {folder.unread > 0 ? (
                      <span className="ml-2 px-2 py-0.5 text-[11px] font-bold rounded-full bg-[#DDF32C] text-[#1E1E1E]">
                        {folder.unread}
                      </span>
                    ) : folder.total > 0 ? (
                      <span className="ml-2 text-xs text-slate-400">{folder.total}</span>
                    ) : null}
                  </button>
                );
              })
            )}
          </nav>

          {/* Bottom Trash Action */}
          {activeFolderObj?.type === 'trash' && (activeFolderObj.total > 0) && (
            <div className="p-3 border-t border-slate-200/70 dark:border-slate-800 hidden lg:block">
              <Button
                variant="danger"
                size="sm"
                className="w-full"
                onClick={() => setEmptyTrashModalOpen(true)}
              >
                <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                Zibil qutusunu boşalt
              </Button>
            </div>
          )}
        </aside>

        {/* Pane 2: Message List */}
        <section
          className={`w-full lg:w-[360px] xl:w-[400px] border-r border-slate-200/70 dark:border-slate-800 flex flex-col min-h-0 shrink-0 ${
            selectedUid ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* Search + Filters */}
          <div className="p-3 border-b border-slate-200/70 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Məktublarda axtar..."
                  className="w-full pl-9 pr-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                />
              </div>
              <button
                type="button"
                onClick={refreshAll}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-brand-600 hover:bg-slate-50 dark:hover:bg-slate-850 transition-colors"
                title="Yenilə"
              >
                <RefreshCw className={`h-4 w-4 ${listFetching ? 'animate-spin text-brand-600' : ''}`} />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={toggleSelectAll}
                  className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  title="Hamısını seç"
                >
                  {checkedUids.length > 0 && checkedUids.length === messages.length ? (
                    <CheckSquare className="h-4 w-4 text-brand-600" />
                  ) : (
                    <Square className="h-4 w-4" />
                  )}
                </button>
                {(['all', 'unread', 'starred'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      setFilterMode(mode);
                      setPage(1);
                    }}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                      filterMode === mode
                        ? 'bg-[#DDF32C] text-[#1E1E1E]'
                        : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {mode === 'all' ? 'Hamısı' : mode === 'unread' ? 'Oxunmamış' : 'Ulduzlu'}
                  </button>
                ))}
              </div>

              {checkedUids.length > 0 && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleMarkSeen(checkedUids, true)}
                    className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                    title="Oxunmuş et"
                  >
                    <MailOpen className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(checkedUids)}
                    className="p-1.5 rounded-md text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                    title="Sil"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* List Body */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
            {listLoading ? (
              <div className="p-4 space-y-4">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="space-y-2">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-3.5 w-full" />
                  </div>
                ))}
              </div>
            ) : messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full px-6 py-12 text-center text-slate-400">
                <Inbox className="h-10 w-10 mb-3 opacity-40" />
                <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                  Məktub tapılmadı
                </p>
                <p className="text-xs mt-1">
                  Bu qovluqda hələ heç bir məktub yoxdur.
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const isSelected = msg.uid === selectedUid;
                const isChecked = checkedUids.includes(msg.uid);
                const displayPerson =
                  activeFolderObj?.type === 'sent' && msg.to?.[0]
                    ? `Kimə: ${msg.to[0].name || msg.to[0].email}`
                    : msg.from.name || msg.from.email;
                return (
                  <div
                    key={msg.uid}
                    onClick={() => setSelectedUid(msg.uid)}
                    className={`px-3.5 py-3 cursor-pointer transition-colors relative ${
                      isSelected
                        ? 'bg-brand-50/80 dark:bg-brand-950/40 border-l-3 border-brand-600'
                        : !msg.seen
                        ? 'bg-slate-50/70 dark:bg-slate-850/40 hover:bg-slate-100/70 dark:hover:bg-slate-850/80'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-850/40'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={(e) => toggleCheck(msg.uid, e)}
                        className="mt-1 text-slate-400 hover:text-brand-600 shrink-0"
                      >
                        {isChecked ? (
                          <CheckSquare className="h-4 w-4 text-brand-600" />
                        ) : (
                          <Square className="h-4 w-4" />
                        )}
                      </button>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {!msg.seen && (
                              <span className="h-2 w-2 rounded-full bg-[#DDF32C] ring-1 ring-[#1E1E1E]/30 shrink-0" />
                            )}
                            <span
                              className={`text-sm truncate ${
                                !msg.seen
                                  ? 'font-bold text-slate-900 dark:text-slate-50'
                                  : 'font-medium text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {displayPerson}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-400 shrink-0">
                            {formatMailDate(msg.date)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <p
                            className={`text-xs truncate ${
                              !msg.seen
                                ? 'font-semibold text-slate-800 dark:text-slate-100'
                                : 'text-slate-600 dark:text-slate-350'
                            }`}
                          >
                            {msg.subject}
                          </p>
                          <div className="flex items-center gap-1 shrink-0">
                            {msg.hasAttachments && (
                              <Paperclip className="h-3.5 w-3.5 text-slate-400" />
                            )}
                            <button
                              type="button"
                              onClick={(e) => handleToggleStar(msg, e)}
                              className="p-0.5 text-slate-300 hover:text-amber-500"
                            >
                              <Star
                                className={`h-3.5 w-3.5 ${
                                  msg.flagged ? 'fill-amber-400 text-amber-400' : ''
                                }`}
                              />
                            </button>
                          </div>
                        </div>

                        {msg.snippet && (
                          <p className="text-xs text-slate-400 dark:text-slate-500 truncate mt-1">
                            {msg.snippet}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Pagination Footer */}
          {listData && listData.total > 0 && (
            <div className="px-3.5 py-2.5 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 bg-slate-50/50 dark:bg-slate-950/40">
              <span>
                Cəmi <strong>{listData.total}</strong> məktub
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-1 rounded-md border border-slate-200 dark:border-slate-800 disabled:opacity-40 hover:bg-white dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="px-2 font-medium">
                  {page} / {listData.totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= listData.totalPages}
                  onClick={() => setPage((p) => Math.min(listData.totalPages, p + 1))}
                  className="p-1 rounded-md border border-slate-200 dark:border-slate-800 disabled:opacity-40 hover:bg-white dark:hover:bg-slate-800"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Pane 3: Message Reading Pane */}
        <section
          className={`flex-1 flex flex-col min-w-0 min-h-0 bg-white dark:bg-slate-900 ${
            selectedUid ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {!selectedUid ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400">
              <div className="h-16 w-16 rounded-2xl bg-brand-50 dark:bg-brand-950/40 text-brand-500 flex items-center justify-center mb-4">
                <MailIcon className="h-8 w-8" />
              </div>
              <h3 className="text-base font-bold text-slate-700 dark:text-slate-200">
                Oxumaq üçün məktub seçin
              </h3>
              <p className="text-xs text-slate-400 mt-1 max-w-xs">
                Sol siyahıdan istənilən məktuba klikləyin və ya yeni məktub yazmaq üçün yuxarıdakı düymədən istifadə edin.
              </p>
            </div>
          ) : detailLoading || !selectedMessage ? (
            <div className="p-6 space-y-4">
              <Skeleton className="h-7 w-2/3" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-64 w-full" />
            </div>
          ) : (
            <>
              {/* Action Toolbar */}
              <div className="px-5 py-3 border-b border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/50 dark:bg-slate-950/40">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedUid(null)}
                    className="lg:hidden p-2 rounded-lg text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  {activeFolderObj?.type === 'drafts' ? (
                    <Button size="sm" onClick={() => openDraftForEdit(selectedMessage)}>
                      <PenSquare className="h-3.5 w-3.5 mr-1.5" />
                      Qaralamanı Redaktə Et
                    </Button>
                  ) : (
                    <>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => openReply(selectedMessage, false)}
                      >
                        <Reply className="h-3.5 w-3.5 mr-1.5" />
                        Cavabla
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => openReply(selectedMessage, true)}
                      >
                        <ReplyAll className="h-3.5 w-3.5 mr-1.5" />
                        Hamısına
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => openForward(selectedMessage)}
                      >
                        <Forward className="h-3.5 w-3.5 mr-1.5" />
                        Yönləndir
                      </Button>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-1 relative">
                  <button
                    type="button"
                    onClick={() => handleToggleStar(selectedMessage)}
                    className="p-2 rounded-lg text-slate-400 hover:text-amber-500 hover:bg-slate-200/50 dark:hover:bg-slate-800"
                    title="Ulduzla"
                  >
                    <Star
                      className={`h-4 w-4 ${
                        selectedMessage.flagged ? 'fill-amber-400 text-amber-400' : ''
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMarkSeen([selectedMessage.uid], false)}
                    className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800"
                    title="Oxunmamış kimi işarələ"
                  >
                    <MailIcon className="h-4 w-4" />
                  </button>

                  {/* Move dropdown */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setMoveDropdownOpen(!moveDropdownOpen)}
                      className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800"
                      title="Qovluğa köçür"
                    >
                      <FolderInput className="h-4 w-4" />
                    </button>
                    {moveDropdownOpen && (
                      <div className="absolute right-0 mt-1 w-44 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg py-1 z-30">
                        {folders
                          .filter((f) => f.name !== activeFolder)
                          .map((f) => (
                            <button
                              key={f.name}
                              type="button"
                              onClick={() => handleMove([selectedMessage.uid], f.name)}
                              className="w-full text-left px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              {f.displayName}
                            </button>
                          ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDelete([selectedMessage.uid])}
                    className="p-2 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                    title={activeFolderObj?.type === 'trash' ? 'Həmişəlik sil' : 'Zibil qutusuna at'}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Email Header & Content */}
              <div className="flex-1 overflow-y-auto p-6 space-y-5">
                <div>
                  <h3 className="text-xl font-bold text-slate-900 dark:text-slate-50 leading-snug">
                    {selectedMessage.subject}
                  </h3>
                  <div className="mt-4 flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="h-10 w-10 rounded-full bg-brand-100 dark:bg-brand-950 text-brand-600 dark:text-brand-400 flex items-center justify-center font-bold text-sm shrink-0">
                        {(selectedMessage.from.name || selectedMessage.from.email || '?')[0].toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-x-2">
                          <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            {selectedMessage.from.name}
                          </span>
                          <span className="text-xs text-slate-400 truncate">
                            &lt;{selectedMessage.from.email}&gt;
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          Kimə: {selectedMessage.to.map((a) => a.email).join(', ') || '—'}
                        </p>
                        {selectedMessage.cc.length > 0 && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            Cc: {selectedMessage.cc.map((a) => a.email).join(', ')}
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="text-xs text-slate-400 shrink-0">
                      {formatFullDate(selectedMessage.date)}
                    </span>
                  </div>
                </div>

                {/* Attachments Bar */}
                {selectedMessage.attachments.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/70 dark:border-slate-800 space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                      <Paperclip className="h-3.5 w-3.5" />
                      Əlavə Fayllar ({selectedMessage.attachments.length})
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {selectedMessage.attachments.map((att) => (
                        <button
                          key={att.index}
                          type="button"
                          onClick={() =>
                            mailApi
                              .downloadAttachment(
                                selectedMessage.uid,
                                att.index,
                                activeFolder,
                                att.filename
                              )
                              .catch(() => toast('error', 'Fayl yüklənmədi'))
                          }
                          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-brand-400 text-xs transition-colors"
                        >
                          <Download className="h-3.5 w-3.5 text-brand-500" />
                          <span className="font-medium text-slate-700 dark:text-slate-200 max-w-[200px] truncate">
                            {att.filename}
                          </span>
                          <span className="text-slate-400">({formatSize(att.size)})</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Body */}
                <div className="border-t border-slate-150 dark:border-slate-800 pt-4">
                  {selectedMessage.bodyHtml ? (
                    <iframe
                      title="Email Body"
                      sandbox="allow-popups allow-popups-to-escape-sandbox"
                      srcDoc={buildSafeEmailSrcDoc(selectedMessage.bodyHtml)}
                      className="w-full min-h-[420px] rounded-xl border border-slate-200/60 dark:border-slate-800 bg-white"
                      onLoad={(e) => {
                        const frame = e.currentTarget;
                        try {
                          const h = frame.contentDocument?.body?.scrollHeight;
                          if (h && h > 200) {
                            frame.style.height = `${Math.min(h + 40, 1400)}px`;
                          }
                        } catch {
                          // Cross-origin sandboxed frame fallback
                        }
                      }}
                    />
                  ) : (
                    <pre className="whitespace-pre-wrap font-sans text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                      {selectedMessage.bodyText || '(Məktub mətni boşdur)'}
                    </pre>
                  )}
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Compose / Reply / Forward Modal */}
      <ComposeModal
        isOpen={composeOpen}
        onClose={() => setComposeOpen(false)}
        onSent={refreshAll}
        fromEmail={mailEmail || foldersData?.email || ''}
        initialData={composeInitial}
      />

      {/* Empty Trash Confirmation */}
      <ConfirmationModal
        isOpen={emptyTrashModalOpen}
        title="Zibil qutusunu boşalt"
        message="Zibil qutusundakı bütün məktublar həmişəlik silinəcək. Bu əməliyyatı geri qaytarmaq mümkün deyil."
        onConfirm={handleEmptyTrash}
        onCancel={() => setEmptyTrashModalOpen(false)}
        isConfirming={isEmptyingTrash}
      />

      {/* Change Own Password Modal */}
      {pwModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setPwModalOpen(false)}
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
          />
          <div className="relative w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  Şifrəni Dəyiş
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Yeni şifrə həm poçt, həm də admin panel girişi üçün tətbiq ediləcək.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPwModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleChangeOwnPassword} className="space-y-4">
              <Input
                label="Cari şifrə"
                type="password"
                value={curPw}
                onChange={(e) => setCurPw(e.target.value)}
                required
              />
              <Input
                label="Yeni şifrə (min. 6 simvol)"
                type="password"
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                required
              />
              <Input
                label="Yeni şifrə təkrarı"
                type="password"
                value={confirmPw}
                onChange={(e) => setConfirmPw(e.target.value)}
                required
              />
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => setPwModalOpen(false)}>
                  Ləğv et
                </Button>
                <Button type="submit" isLoading={isChangingPw}>
                  Şifrəni Yenilə
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Mail;

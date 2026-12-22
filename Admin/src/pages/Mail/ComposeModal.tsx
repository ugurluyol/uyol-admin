import React, { useEffect, useRef, useState } from 'react';
import {
  Clock,
  FileText,
  Loader2,
  Paperclip,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import { useToast } from '../../components/ui/Toast';
import {
  extractMailError,
  headlessMailApi,
  parseRecipientsString,
} from '../../api/headlessMail.api';
import type { HeadlessAttachment } from '../../types/headlessMail';

export interface ComposeInitialData {
  draftId?: string;
  to?: string;
  cc?: string;
  bcc?: string;
  subject?: string;
  bodyText?: string;
  inReplyTo?: string;
  references?: string;
  scheduledAt?: string;
  existingAttachments?: HeadlessAttachment[];
}

interface ComposeModalProps {
  isOpen: boolean;
  mailboxId?: string;
  fromEmail: string;
  signatureText?: string | null;
  initialData?: ComposeInitialData | null;
  onClose: () => void;
  onSent: () => void;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ComposeModal: React.FC<ComposeModalProps> = ({
  isOpen,
  mailboxId,
  fromEmail,
  signatureText,
  initialData,
  onClose,
  onSent,
}) => {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [draftId, setDraftId] = useState<string | undefined>(undefined);
  const [to, setTo] = useState('');
  const [cc, setCc] = useState('');
  const [bcc, setBcc] = useState('');
  const [showCcBcc, setShowCcBcc] = useState(false);
  const [subject, setSubject] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [showSchedule, setShowSchedule] = useState(false);
  const [attachments, setAttachments] = useState<HeadlessAttachment[]>([]);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [sending, setSending] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setDraftId(initialData?.draftId);
    setTo(initialData?.to || '');
    setCc(initialData?.cc || '');
    setBcc(initialData?.bcc || '');
    setShowCcBcc(Boolean(initialData?.cc || initialData?.bcc));
    setSubject(initialData?.subject || '');
    const baseBody = initialData?.bodyText || '';
    setBodyText(
      !initialData?.draftId && signatureText && !baseBody.includes(signatureText)
        ? `${baseBody}\n\n--\n${signatureText}`.trimStart()
        : baseBody,
    );
    setScheduledAt(initialData?.scheduledAt ? initialData.scheduledAt.slice(0, 16) : '');
    setShowSchedule(Boolean(initialData?.scheduledAt));
    setAttachments(initialData?.existingAttachments || []);
  }, [isOpen, initialData, signatureText]);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!selected.length) return;

    const totalSize =
      attachments.reduce((s, f) => s + f.size_bytes, 0) +
      selected.reduce((s, f) => s + f.size, 0);
    if (totalSize > 35 * 1024 * 1024) {
      toast('error', 'Əlavələrin ümumi ölçüsü maksimum 35 MB ola bilər');
      return;
    }

    setUploadingFiles(true);
    try {
      const uploaded: HeadlessAttachment[] = [];
      for (const file of selected) {
        const res = await headlessMailApi.uploadAttachment(file, mailboxId);
        uploaded.push(res);
      }
      setAttachments((prev) => [...prev, ...uploaded]);
      toast('success', `${uploaded.length} fayl yükləndi və antivirus skanından keçdi`);
    } catch (err) {
      toast('error', extractMailError(err, 'Fayl yüklənmədi (ölçü və ya ClamAV yoxlaması)'));
    } finally {
      setUploadingFiles(false);
    }
  };

  const escapeHtml = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\n/g, '<br/>');

  const handleSaveDraft = async () => {
    setSavingDraft(true);
    try {
      const toRecs = parseRecipientsString(to);
      const ccRecs = parseRecipientsString(cc);
      const bccRecs = parseRecipientsString(bcc);
      const isoSchedule = scheduledAt ? new Date(scheduledAt).toISOString() : null;

      if (draftId) {
        await headlessMailApi.updateDraft(
          draftId,
          {
            to: toRecs,
            cc: ccRecs,
            bcc: bccRecs,
            subject: subject.trim(),
            body_text: bodyText,
            body_html: `<div>${escapeHtml(bodyText)}</div>`,
            scheduled_at: isoSchedule,
          },
          mailboxId,
        );
      } else {
        const created = await headlessMailApi.sendMessage({
          mailbox_id: mailboxId,
          to: toRecs,
          cc: ccRecs,
          bcc: bccRecs,
          subject: subject.trim(),
          body_text: bodyText,
          body_html: `<div>${escapeHtml(bodyText)}</div>`,
          in_reply_to: initialData?.inReplyTo,
          references: initialData?.references,
          attachment_ids: attachments.map((a) => a.id),
          is_draft: true,
          scheduled_at: isoSchedule,
        });
        setDraftId(created.id);
      }
      toast('success', 'Qaralama yadda saxlandı');
      onSent();
    } catch (err) {
      toast('error', extractMailError(err, 'Qaralama saxlanmadı'));
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const toRecs = parseRecipientsString(to);
    if (toRecs.length === 0) {
      toast('error', 'Ən azı 1 düzgün alıcı e-poçt ünvanı daxil edin');
      return;
    }

    setSending(true);
    try {
      const ccRecs = parseRecipientsString(cc);
      const bccRecs = parseRecipientsString(bcc);
      const isoSchedule = showSchedule && scheduledAt ? new Date(scheduledAt).toISOString() : null;

      if (draftId && !isoSchedule) {
        await headlessMailApi.updateDraft(
          draftId,
          {
            to: toRecs,
            cc: ccRecs,
            bcc: bccRecs,
            subject: subject.trim() || '(Mövzusuz)',
            body_text: bodyText,
            body_html: `<div>${escapeHtml(bodyText)}</div>`,
          },
          mailboxId,
        );
        await headlessMailApi.sendDraft(draftId, mailboxId);
      } else {
        await headlessMailApi.sendMessage({
          mailbox_id: mailboxId,
          to: toRecs,
          cc: ccRecs,
          bcc: bccRecs,
          subject: subject.trim() || '(Mövzusuz)',
          body_text: bodyText,
          body_html: `<div>${escapeHtml(bodyText)}</div>`,
          in_reply_to: initialData?.inReplyTo,
          references: initialData?.references,
          attachment_ids: attachments.map((a) => a.id),
          is_draft: false,
          scheduled_at: isoSchedule,
          deliver_immediately: !isoSchedule,
        });
      }

      toast(
        'success',
        isoSchedule ? 'Məktub seçilmiş vaxta planlaşdırıldı' : 'Məktub DKIM imzası ilə göndərildi',
      );
      onSent();
      onClose();
    } catch (err) {
      toast('error', extractMailError(err, 'Məktub göndərilmədi'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1E1E]/60 backdrop-blur-xs p-3 sm:p-4">
      <div className="w-full max-w-2xl bg-[#FCFCFC] dark:bg-[#262626] rounded-2xl shadow-2xl border border-[#E6E6E6] dark:border-[#333333] overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#1E1E1E] text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="h-2.5 w-2.5 rounded-full bg-[#DDF32C] shrink-0" />
            <h3 className="text-sm font-semibold truncate">
              {draftId ? 'Qaralamanı Redaktə Et' : 'Yeni Məktub'}
            </h3>
            <span className="text-xs text-[#CCCCCC] truncate hidden sm:inline">
              · {fromEmail}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[8px] text-[#CCCCCC] hover:text-white hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
          <div className="p-5 space-y-3 overflow-y-auto flex-1">
            {/* To */}
            <div className="flex items-center gap-2 border-b border-[#E6E6E6] dark:border-[#333333] pb-2">
              <label className="text-xs font-semibold text-[#666666] dark:text-[#B5B5B5] w-14 shrink-0">
                Kimə
              </label>
              <input
                type="text"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                placeholder="ali@example.com, destek@uyol.app"
                className="flex-1 bg-transparent text-sm text-[#333333] dark:text-[#F2F2F2] focus:outline-none"
                required
              />
              {!showCcBcc && (
                <button
                  type="button"
                  onClick={() => setShowCcBcc(true)}
                  className="text-xs font-semibold text-[#666666] hover:text-[#333333] dark:text-[#DDF32C]"
                >
                  CC / BCC
                </button>
              )}
            </div>

            {showCcBcc && (
              <>
                <div className="flex items-center gap-2 border-b border-[#E6E6E6] dark:border-[#333333] pb-2">
                  <label className="text-xs font-semibold text-[#666666] dark:text-[#B5B5B5] w-14 shrink-0">
                    CC
                  </label>
                  <input
                    type="text"
                    value={cc}
                    onChange={(e) => setCc(e.target.value)}
                    placeholder="Vergüllə ayrılmış ünvanlar"
                    className="flex-1 bg-transparent text-sm text-[#333333] dark:text-[#F2F2F2] focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-2 border-b border-[#E6E6E6] dark:border-[#333333] pb-2">
                  <label className="text-xs font-semibold text-[#666666] dark:text-[#B5B5B5] w-14 shrink-0">
                    BCC
                  </label>
                  <input
                    type="text"
                    value={bcc}
                    onChange={(e) => setBcc(e.target.value)}
                    placeholder="Gizli surət ünvanları"
                    className="flex-1 bg-transparent text-sm text-[#333333] dark:text-[#F2F2F2] focus:outline-none"
                  />
                </div>
              </>
            )}

            {/* Subject */}
            <div className="flex items-center gap-2 border-b border-[#E6E6E6] dark:border-[#333333] pb-2">
              <label className="text-xs font-semibold text-[#666666] dark:text-[#B5B5B5] w-14 shrink-0">
                Mövzu
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Məktubun mövzusu"
                className="flex-1 bg-transparent text-sm font-medium text-[#333333] dark:text-[#F2F2F2] focus:outline-none"
              />
            </div>

            {/* Optional Schedule */}
            {showSchedule && (
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-[10px] bg-[#F2F2F7] dark:bg-[#1E1E1E] text-xs">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-[#333333] dark:text-[#DDF32C]" />
                  <span className="font-medium">Planlaşdırılmış göndəriş:</span>
                  <input
                    type="datetime-local"
                    value={scheduledAt}
                    onChange={(e) => setScheduledAt(e.target.value)}
                    className="px-2 py-1 rounded border border-[#E6E6E6] dark:border-[#333333] bg-white dark:bg-[#262626]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowSchedule(false);
                    setScheduledAt('');
                  }}
                  className="text-[#737373] hover:text-red-500"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* Body */}
            <textarea
              rows={11}
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
              placeholder="Məktubunuzu buraya yazın..."
              className="w-full bg-transparent text-sm text-[#333333] dark:text-[#F2F2F2] focus:outline-none resize-none leading-relaxed"
            />

            {/* Uploaded Attachments */}
            {attachments.length > 0 && (
              <div className="pt-2 border-t border-[#E6E6E6] dark:border-[#333333] space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#737373] flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  Əlavələr — ClamAV skanından keçdi ({attachments.length})
                </p>
                <div className="flex flex-wrap gap-2">
                  {attachments.map((att) => (
                    <div
                      key={att.id}
                      className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-[8px] bg-[#F2F2F7] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#333333] text-xs"
                    >
                      <Paperclip className="h-3.5 w-3.5 text-[#737373]" />
                      <span className="max-w-[180px] truncate font-medium">{att.filename}</span>
                      <span className="text-[#8C8C8C]">({formatSize(att.size_bytes)})</span>
                      <button
                        type="button"
                        onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                        className="text-[#8C8C8C] hover:text-red-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="px-5 py-3.5 bg-[#F2F2F7] dark:bg-[#1E1E1E] border-t border-[#E6E6E6] dark:border-[#333333] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                onChange={handleFileChange}
                className="hidden"
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={uploadingFiles}
                onClick={() => fileInputRef.current?.click()}
              >
                {uploadingFiles ? (
                  <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                ) : (
                  <Paperclip className="h-4 w-4 mr-1.5" />
                )}
                Fayl əlavə et
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setShowSchedule((v) => !v)}
              >
                <Clock className="h-4 w-4 mr-1.5" />
                Planlaşdır
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                isLoading={savingDraft}
                onClick={handleSaveDraft}
              >
                <FileText className="h-4 w-4 mr-1.5" />
                Qaralama
              </Button>
            </div>

            <div className="flex items-center gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={onClose}>
                Ləğv et
              </Button>
              <Button type="submit" variant="primary" size="sm" isLoading={sending} disabled={uploadingFiles}>
                <Send className="h-4 w-4 mr-1.5" />
                {showSchedule && scheduledAt ? 'Planlaşdır' : 'Göndər'}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

export default ComposeModal;

import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Send,
  Paperclip,
  Trash2,
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered,
  Save,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import { mailApi } from '../../api/mail.api';
import { useToast } from '../../components/ui/Toast';

export interface ComposeInitialData {
  mode: 'new' | 'reply' | 'replyAll' | 'forward' | 'draft';
  to?: string;
  cc?: string;
  subject?: string;
  bodyHtml?: string;
  inReplyTo?: string;
  references?: string;
  draftUid?: string;
}

interface ComposeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSent: () => void;
  fromEmail: string;
  initialData?: ComposeInitialData | null;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const ComposeModal: React.FC<ComposeModalProps> = ({
  isOpen,
  onClose,
  onSent,
  fromEmail,
  initialData,
}) => {
  const { toast } = useToast();
  const [to, setTo] = useState('');
  const [cc, setCc] = useState('');
  const [bcc, setBcc] = useState('');
  const [showCcBcc, setShowCcBcc] = useState(false);
  const [subject, setSubject] = useState('');
  const [attachments, setAttachments] = useState<File[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);

  const editorRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTo(initialData?.to || '');
    setCc(initialData?.cc || '');
    setBcc('');
    setShowCcBcc(Boolean(initialData?.cc));
    setSubject(initialData?.subject || '');
    setAttachments([]);
    setTimeout(() => {
      if (editorRef.current) {
        editorRef.current.innerHTML = initialData?.bodyHtml || '';
      }
    }, 0);
  }, [isOpen, initialData]);

  if (!isOpen) return null;

  const execFormat = (command: string) => {
    editorRef.current?.focus();
    document.execCommand(command, false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const total = [...attachments, ...files].reduce((acc, f) => acc + f.size, 0);
    if (total > 24 * 1024 * 1024) {
      toast('error', 'Əlavə faylların ümumi ölçüsü 24 MB-dan çox ola bilməz');
      return;
    }
    setAttachments((prev) => [...prev, ...files]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeAttachment = (idx: number) => {
    setAttachments((prev) => prev.filter((_, i) => i !== idx));
  };

  const buildFormData = () => {
    const fd = new FormData();
    const html = editorRef.current?.innerHTML || '';
    const text = editorRef.current?.innerText || '';
    fd.append('to', to.trim());
    fd.append('cc', cc.trim());
    fd.append('bcc', bcc.trim());
    fd.append('subject', subject.trim());
    fd.append('bodyHtml', html);
    fd.append('bodyText', text);
    if (initialData?.inReplyTo) fd.append('inReplyTo', initialData.inReplyTo);
    if (initialData?.references) fd.append('references', initialData.references);
    if (initialData?.draftUid) fd.append('draftUid', initialData.draftUid);
    attachments.forEach((file) => fd.append('attachments', file));
    return fd;
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!to.trim()) {
      toast('error', 'Zəhmət olmasa alıcı e-poçt ünvanını daxil edin');
      return;
    }
    setIsSending(true);
    try {
      await mailApi.sendMessage(buildFormData());
      toast('success', 'Məktub uğurla göndərildi');
      onSent();
      onClose();
    } catch (err: any) {
      toast('error', err.response?.data?.message || err.response?.data?.detail || 'Məktub göndərilmədi');
    } finally {
      setIsSending(false);
    }
  };

  const handleSaveDraft = async () => {
    setIsSavingDraft(true);
    try {
      await mailApi.saveDraft(buildFormData());
      toast('success', 'Qaralama yadda saxlanıldı');
      onSent();
      onClose();
    } catch (err: any) {
      toast('error', err.response?.data?.message || err.response?.data?.detail || 'Qaralama saxlanılmadı');
    } finally {
      setIsSavingDraft(false);
    }
  };

  const modalTitle =
    initialData?.mode === 'reply'
      ? 'Cavabla'
      : initialData?.mode === 'replyAll'
      ? 'Hamısına cavabla'
      : initialData?.mode === 'forward'
      ? 'Yönləndir'
      : initialData?.mode === 'draft'
      ? 'Qaralama redaktəsi'
      : 'Yeni Məktub';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div onClick={onClose} className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" />

      <div
        className={`relative w-full bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden transition-all duration-200 ${
          isExpanded ? 'max-w-5xl h-[88vh]' : 'max-w-2xl max-h-[85vh]'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{modalTitle}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Göndərən: {fromEmail}</p>
          </div>
          <div className="flex items-center space-x-1">
            <button
              type="button"
              onClick={() => setIsExpanded(!isExpanded)}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
              title={isExpanded ? 'Kiçilt' : 'Böyüt'}
            >
              {isExpanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSend} className="flex flex-col flex-1 min-h-0">
          <div className="px-6 py-3 space-y-2.5 border-b border-slate-150 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <label className="w-16 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Kimə
              </label>
              <input
                type="text"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                placeholder="email@example.com (bir neçəsi üçün vergüllə ayırın)"
                className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none py-1"
                required
              />
              {!showCcBcc && (
                <button
                  type="button"
                  onClick={() => setShowCcBcc(true)}
                  className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline"
                >
                  Cc / Bcc
                </button>
              )}
            </div>

            {showCcBcc && (
              <>
                <div className="flex items-center gap-3 border-t border-slate-100 dark:border-slate-800/70 pt-2">
                  <label className="w-16 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Cc
                  </label>
                  <input
                    type="text"
                    value={cc}
                    onChange={(e) => setCc(e.target.value)}
                    placeholder="Surət (optional)"
                    className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none py-1"
                  />
                </div>
                <div className="flex items-center gap-3 border-t border-slate-100 dark:border-slate-800/70 pt-2">
                  <label className="w-16 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Bcc
                  </label>
                  <input
                    type="text"
                    value={bcc}
                    onChange={(e) => setBcc(e.target.value)}
                    placeholder="Gizli surət (optional)"
                    className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none py-1"
                  />
                </div>
              </>
            )}

            <div className="flex items-center gap-3 border-t border-slate-100 dark:border-slate-800/70 pt-2">
              <label className="w-16 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Mövzu
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Məktubun mövzusu"
                className="flex-1 bg-transparent text-sm font-medium text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none py-1"
              />
            </div>
          </div>

          {/* Formatting Toolbar */}
          <div className="flex items-center gap-1 px-5 py-2 border-b border-slate-150 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30">
            <button
              type="button"
              onClick={() => execFormat('bold')}
              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
              title="Qalın"
            >
              <Bold className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => execFormat('italic')}
              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
              title="İtalik"
            >
              <Italic className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => execFormat('underline')}
              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
              title="Altı xətli"
            >
              <Underline className="h-4 w-4" />
            </button>
            <div className="h-4 w-px bg-slate-200 dark:bg-slate-800 mx-1" />
            <button
              type="button"
              onClick={() => execFormat('insertUnorderedList')}
              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
              title="Nöqtəli siyahı"
            >
              <List className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => execFormat('insertOrderedList')}
              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
              title="Nömrəli siyahı"
            >
              <ListOrdered className="h-4 w-4" />
            </button>
            <div className="h-4 w-px bg-slate-200 dark:bg-slate-800 mx-1" />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
            >
              <Paperclip className="h-3.5 w-3.5" />
              Fayl əlavə et
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              onChange={handleFileChange}
              className="hidden"
            />
          </div>

          {/* Editor Area */}
          <div className="flex-1 overflow-y-auto px-6 py-4 min-h-[220px]">
            <div
              ref={editorRef}
              contentEditable
              suppressContentEditableWarning
              className="w-full h-full min-h-[190px] text-sm text-slate-800 dark:text-slate-200 focus:outline-none leading-relaxed prose prose-sm dark:prose-invert max-w-none"
            />
          </div>

          {/* Attachments List */}
          {attachments.length > 0 && (
            <div className="px-6 py-2.5 border-t border-slate-150 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 flex flex-wrap gap-2">
              {attachments.map((file, idx) => (
                <div
                  key={`${file.name}-${idx}`}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                >
                  <Paperclip className="h-3.5 w-3.5 text-brand-500" />
                  <span className="font-medium text-slate-700 dark:text-slate-200 max-w-[180px] truncate">
                    {file.name}
                  </span>
                  <span className="text-slate-400">({formatFileSize(file.size)})</span>
                  <button
                    type="button"
                    onClick={() => removeAttachment(idx)}
                    className="text-slate-400 hover:text-red-500"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Footer */}
          <div className="flex items-center justify-between px-6 py-4 border-t border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
            <div className="flex items-center gap-2">
              <Button type="submit" isLoading={isSending} disabled={isSavingDraft}>
                <Send className="h-4 w-4 mr-2" />
                Göndər
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={handleSaveDraft}
                isLoading={isSavingDraft}
                disabled={isSending}
              >
                <Save className="h-4 w-4 mr-1.5" />
                Qaralama saxla
              </Button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
              title="Ləğv et"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

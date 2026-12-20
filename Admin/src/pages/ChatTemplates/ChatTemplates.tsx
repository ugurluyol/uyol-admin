import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { chatTemplatesApi } from '../../api/chat-templates.api';
import {
  ChatTemplateResponse,
  CreateChatTemplateRequest,
  UpdateChatTemplateRequest,
  TemplateCategory,
  TemplateTargetRole,
  TemplateLanguage
} from '../../types/chat-template';
import { DataTable, Column } from '../../components/table/DataTable';
import { ConfirmationModal } from '../../components/modal/ConfirmationModal';
import Card from '../../components/ui/Card';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { useDebounce } from '../../hooks/useDebounce';
import { Plus, Trash2, Edit3, X, MessageSquare, SlidersHorizontal, Eye } from 'lucide-react';

const chatTemplateSchema = z.object({
  title: z.string().min(1, 'Başlıq daxil edilməlidir').max(255, 'Başlıq 255 simvoldan çox ola bilməz'),
  content: z.string().min(1, 'Məzmun daxil edilməlidir').max(1000, 'Məzmun 1000 simvoldan çox ola bilməz'),
  category: z.enum(['GENERAL', 'GREETING', 'ARRIVAL', 'DELAY', 'LUGGAGE'] as const),
  targetRole: z.enum(['ALL', 'DRIVER', 'PASSENGER'] as const),
  language: z.enum(['az', 'en', 'ru'] as const),
  displayOrder: z.number().min(1, 'Sıra nömrəsi minimum 1 olmalıdır'),
  isActive: z.boolean(),
});

type ChatTemplateFormValues = z.infer<typeof chatTemplateSchema>;

export const ChatTemplates: React.FC = () => {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  // Filter States
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 500);
  const [filterRole, setFilterRole] = useState<string>('');
  const [filterCategory, setFilterCategory] = useState<string>('');
  const [filterLang, setFilterLang] = useState<string>('');
  const [filterActive, setFilterActive] = useState<string>('');

  // Target States for modals/actions
  const [deleteTarget, setDeleteTarget] = useState<number | null>(null);
  const [editTarget, setEditTarget] = useState<ChatTemplateResponse | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<ChatTemplateFormValues>({
    resolver: zodResolver(chatTemplateSchema),
    defaultValues: {
      title: '',
      content: '',
      category: 'GENERAL',
      targetRole: 'ALL',
      language: 'az',
      displayOrder: 1,
      isActive: true,
    },
  });

  const watchIsActive = watch('isActive');

  // Query Chat Templates list with filters and pagination
  const { data, isLoading, error } = useQuery({
    queryKey: ['chat-templates', page, debouncedSearch, filterRole, filterCategory, filterLang, filterActive],
    queryFn: () => {
      const activeParam = filterActive === 'true' ? true : filterActive === 'false' ? false : undefined;
      return chatTemplatesApi.getChatTemplates({
        page,
        size: 10,
        search: debouncedSearch || undefined,
        targetRole: filterRole || undefined,
        category: filterCategory || undefined,
        language: filterLang || undefined,
        isActive: activeParam,
        active: activeParam,
      });
    },
    placeholderData: (prev) => prev,
    retry: 1,
  });

  // Mutate: Create Chat Template
  const createMutation = useMutation({
    mutationFn: chatTemplatesApi.createChatTemplate,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['chat-templates'] });
      toast('success', 'Şablon mesaj uğurla yaradıldı');
      resetForm();
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Şablon mesaj yaradılarkən xəta baş verdi');
    },
  });

  // Mutate: Update Chat Template
  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: UpdateChatTemplateRequest }) =>
      chatTemplatesApi.updateChatTemplate(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['chat-templates'] });
      toast('success', 'Şablon mesaj uğurla yeniləndi');
      resetForm();
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Şablon mesaj yenilənərkən xəta baş verdi');
    },
  });

  // Mutate: Delete Chat Template
  const deleteMutation = useMutation({
    mutationFn: chatTemplatesApi.deleteChatTemplate,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['chat-templates'] });
      toast('success', 'Şablon mesaj uğurla silindi');
      setDeleteTarget(null);
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Şablon silinərkən xəta baş verdi');
      setDeleteTarget(null);
    },
  });

  // Mutate: Toggle Active
  const toggleActiveMutation = useMutation({
    mutationFn: chatTemplatesApi.toggleActiveTemplate,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['chat-templates'] });
      toast('success', 'Şablon statusu dəyişdirildi');
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Status dəyişdirilərkən xəta baş verdi');
    },
  });

  // Load details into the form for editing
  useEffect(() => {
    if (editTarget) {
      setValue('title', editTarget.title);
      setValue('content', editTarget.content);
      setValue('category', editTarget.category);
      setValue('targetRole', editTarget.targetRole);
      setValue('language', editTarget.language);
      setValue('displayOrder', editTarget.displayOrder);
      setValue('isActive', editTarget.isActive ?? editTarget.active ?? false);
    }
  }, [editTarget, setValue]);

  const onSubmit = (values: ChatTemplateFormValues) => {
    const payload = {
      ...values,
      category: 'GENERAL' as const,
      active: values.isActive,
    };
    if (editTarget) {
      updateMutation.mutate({
        id: editTarget.id,
        data: payload,
      });
    } else {
      createMutation.mutate(payload);
    }
  };

  const handleToggleActive = (id: number) => {
    toggleActiveMutation.mutate(id);
  };

  const resetForm = () => {
    setEditTarget(null);
    reset({
      title: '',
      content: '',
      category: 'GENERAL',
      targetRole: 'ALL',
      language: 'az',
      displayOrder: 1,
      isActive: true,
    });
  };

  // Helper translations for layout UI
  const getCategoryBadge = (category: TemplateCategory) => {
    const map: Record<TemplateCategory, { label: string; variant: 'slate' | 'info' | 'success' | 'warning' | 'danger' }> = {
      GENERAL: { label: 'Ümumi', variant: 'slate' },
      GREETING: { label: 'Salamlaşma', variant: 'info' },
      ARRIVAL: { label: 'Çatma', variant: 'success' },
      DELAY: { label: 'Gecikmə', variant: 'warning' },
      LUGGAGE: { label: 'Baqaj', variant: 'danger' },
    };
    return map[category] || { label: category, variant: 'slate' };
  };

  const getTargetRoleBadge = (role: TemplateTargetRole) => {
    const map: Record<TemplateTargetRole, { label: string; variant: 'slate' | 'success' | 'info' }> = {
      ALL: { label: 'Hamı', variant: 'slate' },
      DRIVER: { label: 'Sürücü', variant: 'success' },
      PASSENGER: { label: 'Sərnişin', variant: 'info' },
    };
    return map[role] || { label: role, variant: 'slate' };
  };

  const getLanguageLabel = (lang: TemplateLanguage) => {
    const map: Record<TemplateLanguage, string> = {
      az: 'AZ',
      en: 'EN',
      ru: 'RU',
    };
    return map[lang] || lang.toUpperCase();
  };

  const columns: Column<ChatTemplateResponse>[] = [
    {
      header: 'Sıra',
      accessor: 'displayOrder',
      className: 'font-bold text-slate-500 max-w-[60px] text-center',
    },
    {
      header: 'Başlıq',
      accessor: (row) => <span className="font-bold text-slate-800 dark:text-slate-200">{row.title}</span>,
    },
    {
      header: 'Mesaj Mətni',
      accessor: (row) => (
        <p className="text-slate-600 dark:text-slate-400 max-w-[280px] truncate" title={row.content}>
          {row.content}
        </p>
      ),
    },
    {
      header: 'Kateqoriya',
      accessor: (row) => {
        const { label, variant } = getCategoryBadge(row.category);
        return <Badge variant={variant}>{label}</Badge>;
      },
    },
    {
      header: 'Hədəf Rol',
      accessor: (row) => {
        const { label, variant } = getTargetRoleBadge(row.targetRole);
        return <Badge variant={variant}>{label}</Badge>;
      },
    },
    {
      header: 'Dil',
      accessor: (row) => <span className="font-semibold text-xs tracking-wider px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-350">{getLanguageLabel(row.language)}</span>,
      className: 'text-center max-w-[70px]',
    },
    {
      header: 'Status',
      accessor: (row) => {
        const isCurrentlyActive = row.isActive ?? row.active ?? false;
        return (
          <button
            onClick={(e) => {
              e.stopPropagation();
              handleToggleActive(row.id);
            }}
            title={isCurrentlyActive ? 'Deaktiv etmək üçün klikləyin' : 'Aktiv etmək üçün klikləyin'}
            className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-2 dark:focus:ring-offset-slate-900 ${
              isCurrentlyActive ? 'bg-[#DDF32C]' : 'bg-slate-250 dark:bg-slate-800'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                isCurrentlyActive ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </button>
        );
      },
      className: 'text-center max-w-[80px]',
    },
    {
      header: 'Əməliyyatlar',
      accessor: (row) => (
        <div className="flex justify-end space-x-2">
          <Button
            variant="outline"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              setEditTarget(row);
            }}
            title="Düzəliş et"
          >
            <Edit3 className="h-4 w-4 text-brand-650" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="text-red-650 border-red-200/50 hover:bg-red-50 dark:hover:bg-red-950/20"
            onClick={(e) => {
              e.stopPropagation();
              setDeleteTarget(row.id);
            }}
            title="Sil"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ),
      className: 'text-right max-w-[120px]',
    },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 flex items-center">
          <MessageSquare className="h-6 w-6 mr-2.5 text-brand-500" />
          Admin Şablon Mesajlar (Chat Templates)
        </h2>
        <p className="text-sm text-slate-400 mt-1">
          Mobil çat ekranında sürücü və sərnişinlər üçün sürətli cavab (Quick Replies) şablonlarını idarə edin.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Form Card */}
        <div className="lg:col-span-1">
          <Card className="sticky top-20 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-850 pb-3">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center">
                <Plus className="h-5 w-5 mr-1.5 text-brand-500 animate-pulse" />
                {editTarget ? 'Şablonu Redaktə Et' : 'Yeni Şablon Yarat'}
              </h3>
              {editTarget && (
                <button
                  onClick={resetForm}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-50 dark:hover:bg-slate-850 transition-colors"
                  title="Sıfırla"
                >
                  <X className="h-5 w-5" />
                </button>
              )}
            </div>

            <form onSubmit={handleSubmit(onSubmit as any)} className="space-y-4">
              <Input
                label="Şablon Başlığı"
                type="text"
                placeholder="Məs. Gecikirəm, Görüş yeri"
                error={errors.title?.message}
                {...register('title')}
              />

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Mesaj Mətni
                </label>
                <textarea
                  placeholder="Məs. Salam, 5 dəqiqəyə görüş yerində olacam."
                  rows={3}
                  {...register('content')}
                  className={`w-full px-4 py-2 bg-white dark:bg-slate-900 border ${
                    errors.content
                      ? 'border-red-500 focus:ring-red-500/20 focus:border-red-500'
                      : 'border-slate-200 dark:border-slate-800 focus:ring-brand-500/20 focus:border-brand-500'
                  } rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-4 transition-all duration-200`}
                />
                {errors.content?.message && (
                  <p className="text-xs font-medium text-red-500 dark:text-red-400">
                    {errors.content.message}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Hədəf Rol
                  </label>
                  <select
                    {...register('targetRole')}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:ring-brand-500/20 focus:border-brand-500 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-4 transition-all duration-200"
                  >
                    <option value="ALL">Hamı (ALL)</option>
                    <option value="DRIVER">Sürücü</option>
                    <option value="PASSENGER">Sərnişin</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Dil
                  </label>
                  <select
                    {...register('language')}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:ring-brand-500/20 focus:border-brand-500 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-4 transition-all duration-200"
                  >
                    <option value="az">Azərbaycanca</option>
                    <option value="en">İngiliscə</option>
                    <option value="ru">Rusca</option>
                  </select>
                </div>
              </div>

              <Input
                label="Sıra Nömrəsi"
                type="number"
                placeholder="1"
                error={errors.displayOrder?.message}
                {...register('displayOrder', { valueAsNumber: true })}
              />

              {/* Styled Switch/Toggle for Active Status */}
              <div className="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-850 rounded-xl border border-slate-150/60 dark:border-slate-800 transition-colors">
                <span className="flex flex-col pr-2">
                  <span className="text-xs font-bold text-slate-700 dark:text-white">Aktiv status</span>
                  <span className="text-[10px] text-slate-400 dark:text-slate-350 leading-normal mt-0.5">
                    Şablon mobil çatda dərhal göstərilsin
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setValue('isActive', !watchIsActive)}
                  className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-2 dark:focus:ring-offset-slate-900 ${
                    watchIsActive ? 'bg-[#DDF32C]' : 'bg-slate-300 dark:bg-slate-800'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      watchIsActive ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="flex space-x-2 pt-2">
                <Button
                  type="submit"
                  className="flex-1"
                  isLoading={createMutation.isPending || updateMutation.isPending}
                >
                  {editTarget ? 'Yenilə' : 'Yarat'}
                </Button>
                {editTarget && (
                  <Button variant="secondary" onClick={resetForm}>
                    Sıfırla
                  </Button>
                )}
              </div>
            </form>
          </Card>
        </div>

        {/* Right Table and Filters Card */}
        <div className="lg:col-span-2 space-y-4">
          <Card className="p-4 space-y-4">
            <div className="flex items-center space-x-2 border-b border-slate-100 dark:border-slate-850 pb-2">
              <SlidersHorizontal className="h-4.5 w-4.5 text-slate-450" />
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Filtrlər</h4>
            </div>

            {/* Filter controls Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-450">Hədəf Rol</label>
                <select
                  value={filterRole}
                  onChange={(e) => {
                    setFilterRole(e.target.value);
                    setPage(0);
                  }}
                  className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-850 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                >
                  <option value="">Hamısı (Rol)</option>
                  <option value="ALL">ALL (Hamı)</option>
                  <option value="DRIVER">Sürücü (DRIVER)</option>
                  <option value="PASSENGER">Sərnişin (PASSENGER)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-450">Kateqoriya</label>
                <select
                  value={filterCategory}
                  onChange={(e) => {
                    setFilterCategory(e.target.value);
                    setPage(0);
                  }}
                  className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-850 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                >
                  <option value="">Hamısı (Kateqoriya)</option>
                  <option value="GENERAL">Ümumi (GENERAL)</option>
                  <option value="GREETING">Salamlaşma (GREETING)</option>
                  <option value="ARRIVAL">Çatma (ARRIVAL)</option>
                  <option value="DELAY">Gecikmə (DELAY)</option>
                  <option value="LUGGAGE">Baqaj (LUGGAGE)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-450">Dil</label>
                <select
                  value={filterLang}
                  onChange={(e) => {
                    setFilterLang(e.target.value);
                    setPage(0);
                  }}
                  className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-850 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                >
                  <option value="">Hamısı (Dil)</option>
                  <option value="az">AZ (Azərbaycanca)</option>
                  <option value="en">EN (İngiliscə)</option>
                  <option value="ru">RU (Rusca)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-450">Status</label>
                <select
                  value={filterActive}
                  onChange={(e) => {
                    setFilterActive(e.target.value);
                    setPage(0);
                  }}
                  className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-850 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                >
                  <option value="">Hamısı (Status)</option>
                  <option value="true">Aktiv</option>
                  <option value="false">Deaktiv</option>
                </select>
              </div>
            </div>
          </Card>

          {/* Table Container */}
          <Card>
            <DataTable
              columns={columns}
              data={data?.content || []}
              isLoading={isLoading}
              error={error ? (error as any).message || 'Şablonları gətirərkən xəta baş verdi' : null}
              page={page}
              totalPages={data?.totalPages || 1}
              onPageChange={(p) => setPage(p)}
              searchValue={search}
              onSearchChange={(s) => {
                setSearch(s);
                setPage(0);
              }}
              searchPlaceholder="Başlıq və ya mətn üzrə axtar..."
            />
          </Card>
        </div>
      </div>

      {/* Confirmation modal */}
      <ConfirmationModal
        isOpen={!!deleteTarget}
        title="Şablonu sil"
        message="Bu şablon mesajı silmək istədiyinizə əminsiniz? Siyahıdan və çat çiplərindən birdəfəlik silinəcəkdir."
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget)}
        onCancel={() => setDeleteTarget(null)}
        isConfirming={deleteMutation.isPending}
      />
    </div>
  );
};

export default ChatTemplates;

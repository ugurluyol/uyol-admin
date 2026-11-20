import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { promocodesApi } from '../../api/promocodes.api';
import { PromocodeResponse } from '../../types/promocode';
import { DataTable, Column } from '../../components/table/DataTable';
import { ConfirmationModal } from '../../components/modal/ConfirmationModal';
import Card from '../../components/ui/Card';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { Plus, Trash2, Edit3, X } from 'lucide-react';

const promocodeSchema = z.object({
  name: z.string().min(1, 'Promokod adı daxil edilməlidir'),
  discountPercentage: z.coerce
    .number()
    .min(0, 'Endirim faizi minimum 0 olmalıdır')
    .max(100, 'Endirim faizi maksimum 100 ola bilər'),
  startsAt: z.string().min(1, 'Başlama tarixi daxil edilməlidir'),
  expiresAt: z.string().min(1, 'Bitmə tarixi daxil edilməlidir'),
  active: z.boolean(),
});

type PromocodeFormValues = z.infer<typeof promocodeSchema>;

export const Promocodes: React.FC = () => {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [deleteTarget, setDeleteTarget] = useState<number | null>(null);
  const [editTarget, setEditTarget] = useState<PromocodeResponse | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(promocodeSchema),
    defaultValues: {
      name: '',
      discountPercentage: 0,
      startsAt: '',
      expiresAt: '',
      active: true,
    },
  });

  // Query Promocodes list
  const { data: promocodes = [], isLoading, error } = useQuery({
    queryKey: ['promocodes'],
    queryFn: promocodesApi.getPromocodes,
  });

  // Mutate: Create Promocode
  const createMutation = useMutation({
    mutationFn: promocodesApi.createPromocode,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['promocodes'] });
      toast('success', 'Promokod uğurla yaradıldı');
      resetForm();
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Promokod yaradılarkən xəta baş verdi');
    },
  });

  // Mutate: Update Promocode
  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: any }) => promocodesApi.updatePromocode(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['promocodes'] });
      toast('success', 'Promokod uğurla yeniləndi');
      resetForm();
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Promokod yenilənərkən xəta baş verdi');
    },
  });

  // Mutate: Delete Promocode
  const deleteMutation = useMutation({
    mutationFn: promocodesApi.deletePromocode,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['promocodes'] });
      toast('success', 'Promokod silindi');
      setDeleteTarget(null);
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Promokod silinərkən xəta baş verdi');
      setDeleteTarget(null);
    },
  });

  // Populates form for editing
  useEffect(() => {
    if (editTarget) {
      setValue('name', editTarget.name);
      setValue('discountPercentage', editTarget.discountPercentage);
      // Format backend datetime strings to datetime-local inputs (YYYY-MM-DDTHH:MM)
      setValue('startsAt', editTarget.startsAt ? editTarget.startsAt.substring(0, 16) : '');
      setValue('expiresAt', editTarget.expiresAt ? editTarget.expiresAt.substring(0, 16) : '');
      setValue('active', editTarget.active);
    }
  }, [editTarget, setValue]);

  const onSubmit = (data: any) => {
    const values = data as PromocodeFormValues;

    // Use standard ISO format as required by the backend structure (e.g. 2026-08-22T10:22:44.209Z)
    const startsAtFormatted = new Date(values.startsAt).toISOString();
    const expiresAtFormatted = new Date(values.expiresAt).toISOString();

    if (editTarget) {
      updateMutation.mutate({
        id: editTarget.id,
        data: {
          name: values.name,
          discountPercentage: values.discountPercentage,
          startsAt: startsAtFormatted,
          expiresAt: expiresAtFormatted,
          active: values.active,
          isActive: values.active, // fallback
        },
      });
    } else {
      createMutation.mutate({
        name: values.name,
        discountPercentage: values.discountPercentage,
        startsAt: startsAtFormatted,
        expiresAt: expiresAtFormatted,
        active: values.active,
        isActive: values.active, // fallback
      } as any);
    }
  };

  const resetForm = () => {
    setEditTarget(null);
    reset({
      name: '',
      discountPercentage: 0,
      startsAt: '',
      expiresAt: '',
      active: true,
    });
  };

  const columns: Column<PromocodeResponse>[] = [
    {
      header: 'ID',
      accessor: 'id',
      className: 'font-mono text-xs max-w-[80px]',
    },
    {
      header: 'Promokod Adı',
      accessor: (row) => <span className="font-bold text-slate-800 dark:text-slate-200">{row.name}</span>,
    },
    {
      header: 'Endirim',
      accessor: (row) => `${row.discountPercentage}%`,
    },
    {
      header: 'Başlama Tarixi',
      accessor: (row) => new Date(row.startsAt).toLocaleString('az-AZ', { dateStyle: 'short', timeStyle: 'short' }),
    },
    {
      header: 'Bitmə Tarixi',
      accessor: (row) => new Date(row.expiresAt).toLocaleString('az-AZ', { dateStyle: 'short', timeStyle: 'short' }),
    },
    {
      header: 'İstifadə sayı',
      accessor: 'usageCount',
    },
    {
      header: 'Status',
      accessor: (row) => (
        <Badge variant={row.active ? 'success' : 'slate'}>
          {row.active ? 'Aktiv' : 'Deaktiv'}
        </Badge>
      ),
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
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ),
      className: 'text-right max-w-[120px]',
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">
          Promokodlar (Promocodes Management)
        </h2>
        <p className="text-sm text-slate-400 mt-1">
          İstifadəçilər üçün səyahət endirim promokodlarını yaradın, redaktə edin və ya silin.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Form Card */}
        <div className="lg:col-span-1">
          <Card className="sticky top-20 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-850 pb-2">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center">
                <Plus className="h-5 w-5 mr-1.5 text-brand-500" />
                {editTarget ? 'Promokodu Redaktə Et' : 'Yeni Promokod Yarat'}
              </h3>
              {editTarget && (
                <button onClick={resetForm} className="text-slate-400 hover:text-slate-600">
                  <X className="h-5 w-5" />
                </button>
              )}
            </div>

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <Input
                label="Kod Adı"
                type="text"
                placeholder="Məs. YAY2026, UYOL50"
                error={errors.name?.message}
                {...register('name')}
              />

              <Input
                label="Endirim Faizi (%)"
                type="number"
                placeholder="Endirim faizi"
                error={errors.discountPercentage?.message}
                {...register('discountPercentage')}
              />

              <Input
                label="Başlama Tarixi"
                type="datetime-local"
                error={errors.startsAt?.message}
                {...register('startsAt')}
              />

              <Input
                label="Bitmə Tarixi"
                type="datetime-local"
                error={errors.expiresAt?.message}
                {...register('expiresAt')}
              />

              <div className="flex items-center space-x-2 pt-2">
                <input
                  type="checkbox"
                  id="active"
                  className="h-4 w-4 text-brand-600 border-slate-300 dark:border-slate-800 rounded focus:ring-brand-500"
                  {...register('active')}
                />
                <label htmlFor="active" className="text-sm font-semibold text-slate-700 dark:text-slate-350">
                  Aktiv olsun
                </label>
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

        {/* Right Table Card */}
        <div className="lg:col-span-2">
          <Card>
            <DataTable
              columns={columns}
              data={promocodes}
              isLoading={isLoading}
              error={error ? (error as any).message || 'Məlumat gətirilərkən xəta baş verdi' : null}
            />
          </Card>
        </div>
      </div>

      {/* Confirmation delete modal */}
      <ConfirmationModal
        isOpen={!!deleteTarget}
        title="Promokodu sil"
        message="Bu promokodu silmək istədiyinizə əminsiniz? Bu əməliyyat geri qaytarıla bilməz."
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget)}
        onCancel={() => setDeleteTarget(null)}
        isConfirming={deleteMutation.isPending}
      />
    </div>
  );
};
export default Promocodes;

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { comfortAdvantagesApi } from '../../api/comfort-advantages.api';
import { ComfortAdvantageResponseDto } from '../../types/advantage';
import { DataTable, Column } from '../../components/table/DataTable';
import { ConfirmationModal } from '../../components/modal/ConfirmationModal';
import Card from '../../components/ui/Card';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import { useToast } from '../../components/ui/Toast';
import { Plus, Trash2 } from 'lucide-react';

const advantageSchema = z.object({
  advantage: z.string().min(1, 'Üstünlük mətni daxil edilməlidir'),
});

type AdvantageFormValues = z.infer<typeof advantageSchema>;

export const ComfortAdvantages: React.FC = () => {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<AdvantageFormValues>({
    resolver: zodResolver(advantageSchema),
    defaultValues: { advantage: '' },
  });

  // Query Comfort Advantages list
  const { data: advantages = [], isLoading, error } = useQuery({
    queryKey: ['comfort-advantages'],
    queryFn: comfortAdvantagesApi.getComfortAdvantages,
  });

  // Mutation for creating advantage
  const createMutation = useMutation({
    mutationFn: comfortAdvantagesApi.createComfortAdvantage,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['comfort-advantages'] });
      toast('success', 'Üstünlük uğurla əlavə edildi');
      reset();
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Üstünlük əlavə edilərkən xəta baş verdi');
    },
  });

  // Mutation for deleting advantage
  const deleteMutation = useMutation({
    mutationFn: comfortAdvantagesApi.deleteComfortAdvantage,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['comfort-advantages'] });
      toast('success', 'Üstünlük silindi');
      setDeleteTarget(null);
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Üstünlük silinərkən xəta baş verdi');
      setDeleteTarget(null);
    },
  });

  const onSubmit = (values: AdvantageFormValues) => {
    createMutation.mutate(values);
  };

  const columns: Column<ComfortAdvantageResponseDto>[] = [
    {
      header: 'ID',
      accessor: 'id',
      className: 'font-mono text-xs max-w-[200px] truncate',
    },
    {
      header: 'Üstünlük Mətni',
      accessor: 'advantage',
    },
    {
      header: 'Əməliyyatlar',
      accessor: (row) => (
        <Button
          variant="outline"
          size="sm"
          className="text-red-600 border-red-200/50 hover:bg-red-50 dark:hover:bg-red-950/20"
          onClick={(e) => {
            e.stopPropagation();
            setDeleteTarget(row.id);
          }}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      ),
      className: 'text-right max-w-[120px]',
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">
          Trip Comfort Advantages (Səfər Üstünlükləri)
        </h2>
        <p className="text-sm text-slate-400 mt-1">
          Sürücülərin səfərlər zamanı təqdim edə biləcəyi üstünlükləri idarə edin.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Side: Create Form */}
        <div className="lg:col-span-1">
          <Card className="sticky top-20">
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mb-4 flex items-center">
              <Plus className="h-5 w-5 mr-1.5 text-brand-500" />
              Yeni Üstünlük Əlavə Et
            </h3>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <Input
                label="Üstünlük Mətni"
                type="text"
                placeholder="Məs. Pulsuz su, Wifi, Kondisioner"
                error={errors.advantage?.message}
                {...register('advantage')}
              />
              <Button
                type="submit"
                className="w-full"
                isLoading={createMutation.isPending}
              >
                Əlavə et
              </Button>
            </form>
          </Card>
        </div>

        {/* Right Side: Comfort Advantages table */}
        <div className="lg:col-span-2">
          <Card>
            <DataTable
              columns={columns}
              data={advantages}
              isLoading={isLoading}
              error={error ? (error as any).message || 'Məlumat gətirilərkən xəta baş verdi' : null}
            />
          </Card>
        </div>
      </div>

      {/* Confirmation Overlay Modal */}
      <ConfirmationModal
        isOpen={!!deleteTarget}
        title="Üstünlüyü sil"
        message="Bu səfər üstünlüyünü silmək istədiyinizə əminsiniz? Səfər parametrlərindən silinəcəkdir."
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget)}
        onCancel={() => setDeleteTarget(null)}
        isConfirming={deleteMutation.isPending}
      />
    </div>
  );
};
export default ComfortAdvantages;

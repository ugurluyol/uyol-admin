import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { rulesApi } from '../../api/rules.api';
import { RuleResponseDto } from '../../types/rule';
import { DataTable, Column } from '../../components/table/DataTable';
import { ConfirmationModal } from '../../components/modal/ConfirmationModal';
import Card from '../../components/ui/Card';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import { useToast } from '../../components/ui/Toast';
import { Plus, Trash2 } from 'lucide-react';

const ruleSchema = z.object({
  rule: z.string().min(1, 'Qayda mətni daxil edilməlidir'),
});

type RuleFormValues = z.infer<typeof ruleSchema>;

export const Rules: React.FC = () => {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<RuleFormValues>({
    resolver: zodResolver(ruleSchema),
    defaultValues: { rule: '' },
  });

  const { data: rules = [], isLoading, error } = useQuery({
    queryKey: ['rules'],
    queryFn: rulesApi.getRules,
  });

  const createMutation = useMutation({
    mutationFn: rulesApi.createRule,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['rules'] });
      toast('success', 'Qayda uğurla əlavə edildi');
      reset();
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Qayda əlavə edilərkən xəta baş verdi');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: rulesApi.deleteRule,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['rules'] });
      toast('success', 'Qayda silindi');
      setDeleteTarget(null);
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Qayda silinərkən xəta baş verdi');
      setDeleteTarget(null);
    },
  });

  const onSubmit = (values: RuleFormValues) => {
    createMutation.mutate(values);
  };

  const columns: Column<RuleResponseDto>[] = [
    {
      header: 'ID',
      accessor: 'id',
      className: 'font-mono text-xs max-w-[200px] truncate',
    },
    {
      header: 'Qayda Mətni',
      accessor: 'rule',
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
          Trip Rules (Səfər Qaydaları)
        </h2>
        <p className="text-sm text-slate-400 mt-1">
          Səfərlər zamanı sürücülərin təyin edə biləcəyi trip qaydalarını idarə edin.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Side: Create Form */}
        <div className="lg:col-span-1">
          <Card className="sticky top-20">
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mb-4 flex items-center">
              <Plus className="h-5 w-5 mr-1.5 text-brand-500" />
              Yeni Qayda Əlavə Et
            </h3>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <Input
                label="Qayda Mətni"
                type="text"
                placeholder="Məs. Siqaret çəkmək olmaz, Ev heyvanı olmaz"
                error={errors.rule?.message}
                {...register('rule')}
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

        {/* Right Side: Table */}
        <div className="lg:col-span-2">
          <Card>
            <DataTable
              columns={columns}
              data={rules}
              isLoading={isLoading}
              error={error ? (error as any).message || 'Qaydalar gətirilərkən xəta baş verdi' : null}
            />
          </Card>
        </div>
      </div>

      {/* Confirmation Modal */}
      <ConfirmationModal
        isOpen={!!deleteTarget}
        title="Qaydanı sil"
        message="Bu trip qaydasını silmək istədiyinizə əminsiniz? Sürücülər artıq bu qaydanı seçə bilməyəcək."
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget)}
        onCancel={() => setDeleteTarget(null)}
        isConfirming={deleteMutation.isPending}
      />
    </div>
  );
};
export default Rules;

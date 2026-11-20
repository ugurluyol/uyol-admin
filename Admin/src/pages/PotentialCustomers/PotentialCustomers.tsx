import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { 
  Plus, 
  Trash2, 
  Edit3, 
  X, 
  Eye, 
  UserCheck, 
  Download, 
  Upload, 
  FileSpreadsheet, 
  UserPlus, 
  Search, 
  RefreshCw, 
  AlertCircle,
  TrendingUp,
  FileDown
} from 'lucide-react';
import { 
  potentialCustomersApi, 
  GetPotentialCustomersParams 
} from '../../api/potential-customers.api';
import { usersApi } from '../../api/users.api';
import { 
  PotentialCustomer, 
  LeadStatus, 
  LeadType 
} from '../../types/potential-customer';
import { DataTable, Column } from '../../components/table/DataTable';
import { ConfirmationModal } from '../../components/modal/ConfirmationModal';
import Card from '../../components/ui/Card';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../context/AuthContext';
import { useDebounce } from '../../hooks/useDebounce';
import { WhatsAppIcon } from '../../components/icons/WhatsAppIcon';
import { getWhatsAppUrl } from '../../utils/whatsapp';

// Zod schema for Create & Edit Potential Customer
const customerSchema = z.object({
  fullName: z.string().max(150, 'Maksimum 150 simvol').optional(),
  phoneNumber: z.string().min(7, 'Telefon minimum 7 simvol olmalıdır').max(50, 'Maksimum 50 simvol'),
  leadType: z.enum(['DRIVER', 'USER', 'OWNER'] as const),
  direction: z.string().optional(),
  notes: z.string().optional(),
});

type CustomerFormValues = z.infer<typeof customerSchema>;

export const PotentialCustomers: React.FC = () => {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { user } = useAuth();
  
  // Checking if current user is SUPER_ADMIN
  const isSuperAdmin = user?.roles?.includes('SUPER_ADMIN') || false;

  // Pagination & Filter States
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 500);
  const [leadType, setLeadType] = useState<LeadType | ''>('');
  const [status, setStatus] = useState<LeadStatus | ''>('');
  const [assignedAdminId, setAssignedAdminId] = useState<number | ''>('');
  const [directionFilter, setDirectionFilter] = useState('');
  const debouncedDirection = useDebounce(directionFilter, 500);

  // Modal States
  const [detailsTarget, setDetailsTarget] = useState<PotentialCustomer | null>(null);
  const [editTarget, setEditTarget] = useState<PotentialCustomer | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [statusTarget, setStatusTarget] = useState<PotentialCustomer | null>(null);
  const [assignTarget, setAssignTarget] = useState<PotentialCustomer | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PotentialCustomer | null>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);

  // Excel Import States
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [importResult, setImportResult] = useState<{
    totalRows: number;
    importedCount: number;
    failedCount: number;
    errors: string[];
  } | null>(null);

  // Forms setup
  const {
    register: registerCustomer,
    handleSubmit: handleSubmitCustomer,
    reset: resetCustomerForm,
    formState: { errors: customerErrors },
    setValue: setCustomerValue,
  } = useForm<CustomerFormValues>({
    resolver: zodResolver(customerSchema),
    defaultValues: {
      fullName: '',
      phoneNumber: '',
      leadType: 'DRIVER',
      direction: '',
      notes: '',
    },
  });

  const [statusFormState, setStatusFormState] = useState<{ status: LeadStatus; notes: string }>({
    status: 'NOT_CONTACTED',
    notes: '',
  });

  const [selectedAdminId, setSelectedAdminId] = useState<number | ''>('');

  // ----------------------------------------------------
  // Queries
  // ----------------------------------------------------

  // Fetch Potential Customers
  const queryParams: GetPotentialCustomersParams = {
    page,
    size: 15,
    search: debouncedSearch,
    leadType,
    status,
    assignedAdminId,
    direction: debouncedDirection,
  };

  const { data, isLoading, error } = useQuery({
    queryKey: ['potential-customers', queryParams],
    queryFn: () => potentialCustomersApi.getPotentialCustomers(queryParams),
    placeholderData: (prev) => prev,
  });

  // Fetch CRM Statistics
  const { data: stats, isLoading: isLoadingStats } = useQuery({
    queryKey: ['potential-customers-stats'],
    queryFn: potentialCustomersApi.getStats,
  });

  // Fetch Active Admins list (for assign target and filters)
  const { data: adminsData } = useQuery({
    queryKey: ['active-admins-list'],
    queryFn: () => usersApi.getUsers({ page: 0, size: 100, role: 'ADMIN' }),
  });

  // Filter list of users down to those that look like admins (or just all returned users since we passed role ADMIN)
  const adminsList = adminsData?.content || [];

  // ----------------------------------------------------
  // Mutations
  // ----------------------------------------------------

  // Create
  const createMutation = useMutation({
    mutationFn: potentialCustomersApi.createPotentialCustomer,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['potential-customers'] });
      queryClient.invalidateQueries({ queryKey: ['potential-customers-stats'] });
      toast('success', 'Müraciət uğurla yaradıldı');
      setIsCreateOpen(false);
      resetCustomerForm();
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Müraciət yaradılarkən xəta baş verdi');
    },
  });

  // Update
  const updateMutation = useMutation({
    mutationFn: ({ uid, data }: { uid: string; data: CustomerFormValues }) =>
      potentialCustomersApi.updatePotentialCustomer(uid, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['potential-customers'] });
      queryClient.invalidateQueries({ queryKey: ['potential-customers-stats'] });
      toast('success', 'Müraciət məlumatları yeniləndi');
      setEditTarget(null);
      resetCustomerForm();
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Məlumatlar yenilənərkən xəta baş verdi');
    },
  });

  // Delete
  const deleteMutation = useMutation({
    mutationFn: potentialCustomersApi.deletePotentialCustomer,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['potential-customers'] });
      queryClient.invalidateQueries({ queryKey: ['potential-customers-stats'] });
      toast('success', 'Müraciət siyahıdan silindi');
      setDeleteTarget(null);
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Müraciət silinərkən xəta baş verdi');
      setDeleteTarget(null);
    },
  });

  // Status & Note Patch
  const updateStatusMutation = useMutation({
    mutationFn: ({ uid, status, notes }: { uid: string; status: LeadStatus; notes?: string }) =>
      potentialCustomersApi.updateStatus(uid, { status, notes }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['potential-customers'] });
      queryClient.invalidateQueries({ queryKey: ['potential-customers-stats'] });
      toast('success', 'Müraciət statusu yeniləndi');
      setStatusTarget(null);
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Status yenilənərkən xəta baş verdi');
    },
  });

  // Assign Admin Patch
  const assignAdminMutation = useMutation({
    mutationFn: ({ uid, adminId }: { uid: string; adminId: number }) =>
      potentialCustomersApi.assignAdmin(uid, adminId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['potential-customers'] });
      queryClient.invalidateQueries({ queryKey: ['potential-customers-stats'] });
      toast('success', 'Müraciət müvafiq adminə təhkim olundu');
      setAssignTarget(null);
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Admin təyin edilərkən xəta baş verdi');
    },
  });

  // Excel Import Mutation
  const importExcelMutation = useMutation({
    mutationFn: potentialCustomersApi.importExcel,
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['potential-customers'] });
      queryClient.invalidateQueries({ queryKey: ['potential-customers-stats'] });
      setImportResult(res);
      setSelectedFile(null);
      if (res.failedCount === 0) {
        toast('success', `Excel idxalı uğurla tamamlandı: ${res.importedCount} sətir əlavə edildi.`);
      } else {
        toast('info', `İdxal qismən baş tutdu: ${res.importedCount} sətir yükləndi, ${res.failedCount} sətirdə xəta yarandı.`);
      }
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Excel faylı yüklənərkən xəta baş verdi');
    },
  });

  // ----------------------------------------------------
  // Excel Export and Template
  // ----------------------------------------------------

  const handleExportExcel = async () => {
    try {
      toast('success', 'Excel faylı hazırlanır...');
      const blob = await potentialCustomersApi.exportExcel(queryParams);
      const url = window.URL.createObjectURL(new Blob([blob]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `potensial_musteriler_${new Date().toISOString().split('T')[0]}.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err: any) {
      toast('error', 'Excel ixrac edilərkən xəta yarandı.');
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      const blob = await potentialCustomersApi.downloadTemplate();
      const url = window.URL.createObjectURL(new Blob([blob]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', 'potensial_musteriler_sabloni.xlsx');
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err: any) {
      toast('error', 'Şablon faylı yüklənərkən xəta yarandı.');
    }
  };

  // ----------------------------------------------------
  // Form Actions Handlers
  // ----------------------------------------------------

  const openEditModal = (customer: PotentialCustomer) => {
    setEditTarget(customer);
    setCustomerValue('fullName', customer.fullName || '');
    setCustomerValue('phoneNumber', customer.phoneNumber);
    setCustomerValue('leadType', customer.leadType);
    setCustomerValue('direction', customer.direction || '');
    setCustomerValue('notes', customer.notes || '');
  };

  const onCustomerSubmit = (data: CustomerFormValues) => {
    if (editTarget) {
      updateMutation.mutate({ uid: editTarget.uid, data });
    } else {
      createMutation.mutate(data);
    }
  };

  const handleStatusSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (statusTarget) {
      updateStatusMutation.mutate({
        uid: statusTarget.uid,
        status: statusFormState.status,
        notes: statusFormState.notes,
      });
    }
  };

  const handleAssignSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (assignTarget && selectedAdminId !== '') {
      assignAdminMutation.mutate({
        uid: assignTarget.uid,
        adminId: Number(selectedAdminId),
      });
    }
  };

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setSelectedFile(e.target.files[0]);
      setImportResult(null);
    }
  };

  const executeImport = () => {
    if (selectedFile) {
      importExcelMutation.mutate(selectedFile);
    }
  };

  // Helper translations and colors
  const getStatusBadge = (s: LeadStatus) => {
    const statuses: Record<
      LeadStatus,
      {
        text: string;
        variant: 'slate' | 'info' | 'warning' | 'success' | 'danger';
        className?: string;
      }
    > = {
      NOT_CONTACTED: { text: 'Əlaqə Saxlanılmayıb', variant: 'slate' },
      CONTACTED: { text: 'Əlaqə Saxlanılıb', variant: 'info' },
      IN_NEGOTIATION: { text: 'Danışıqlar Aparılır', variant: 'warning' },
      ACCEPTED: { text: 'Qəbul Edildi', variant: 'success' },
      REJECTED: { text: 'İmtina Edildi', variant: 'danger' },
      CALLBACK_LATER: {
        text: 'Sonra Zəng Ediləcək',
        variant: 'slate',
        className:
          '!bg-purple-500/10 !text-purple-600 dark:!bg-purple-400/10 dark:!text-purple-400',
      },
    };
    const current = statuses[s] || { text: s, variant: 'slate' };
    return (
      <Badge variant={current.variant} className={current.className}>
        {current.text}
      </Badge>
    );
  };

  const getLeadTypeBadge = (t: LeadType) => {
    const types: Record<
      LeadType,
      {
        text: string;
        variant: 'success' | 'info' | 'slate';
        className?: string;
      }
    > = {
      DRIVER: { text: 'Sürücü', variant: 'success' },
      USER: { text: 'Sərnişin', variant: 'info' },
      OWNER: {
        text: 'Sahibkar',
        variant: 'slate',
        className:
          '!bg-amber-500/10 !text-amber-600 dark:!bg-amber-400/10 dark:!text-amber-400',
      },
    };
    const current = types[t] || { text: t, variant: 'info' };
    return (
      <Badge variant={current.variant} className={current.className}>
        {current.text}
      </Badge>
    );
  };

  // Table Columns
  const columns: Column<PotentialCustomer>[] = [
    {
      header: 'ID',
      accessor: 'id',
      className: 'font-mono text-xs max-w-[60px]',
    },
    {
      header: 'Ad Soyad',
      accessor: (row) => (
        <span className="font-bold text-slate-800 dark:text-slate-200">
          {row.fullName || <span className="text-slate-400 dark:text-slate-600 font-normal italic">Qeyd edilməyib</span>}
        </span>
      ),
    },
    {
      header: 'Telefon',
      accessor: (row) => (
        <div className="flex items-center space-x-1.5 font-mono text-xs">
          <span>{row.phoneNumber}</span>
          <a
            href={getWhatsAppUrl(row.phoneNumber, "Salam, U-Yol platformasından yazırıq.")}
            target="_blank"
            rel="noopener noreferrer"
            title="WhatsApp ilə Əlaqə"
            className="p-1 text-emerald-600 hover:text-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 rounded-md transition-colors"
            onClick={(e) => e.stopPropagation()}
          >
            <WhatsAppIcon className="h-4 w-4" />
          </a>
        </div>
      ),
    },
    {
      header: 'Növ',
      accessor: (row) => getLeadTypeBadge(row.leadType),
    },
    {
      header: 'İstiqamət',
      accessor: (row) => row.direction || <span className="text-slate-400 dark:text-slate-600">—</span>,
    },
    {
      header: 'Status',
      accessor: (row) => getStatusBadge(row.status),
    },
    {
      header: 'Təhkim Olunub',
      accessor: (row) => row.assignedAdmin ? (
        <div className="text-xs">
          <p className="font-semibold text-slate-700 dark:text-slate-300">{row.assignedAdmin.fullName}</p>
          <p className="text-slate-400 text-[10px]">{row.assignedAdmin.email}</p>
        </div>
      ) : (
        <span className="text-slate-400 text-xs italic">Təyin edilməyib</span>
      ),
    },
    {
      header: 'Yaranma Tarixi',
      accessor: (row) => new Date(row.createdAt).toLocaleDateString('az-AZ', { dateStyle: 'short' }),
    },
    {
      header: 'Əməliyyatlar',
      accessor: (row) => (
        <div className="flex justify-end space-x-1.5" onClick={(e) => e.stopPropagation()}>
          {/* WhatsApp click-to-chat */}
          <a
            href={getWhatsAppUrl(row.phoneNumber, "Salam, U-Yol platformasından yazırıq.")}
            target="_blank"
            rel="noopener noreferrer"
            title="WhatsApp ilə Əlaqə"
            className="inline-flex items-center justify-center p-1.5 border border-emerald-100 hover:border-emerald-250 bg-emerald-50/30 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 rounded-lg transition-all"
            onClick={(e) => e.stopPropagation()}
          >
            <WhatsAppIcon className="h-4 w-4" />
          </a>

          {/* Details */}
          <Button
            variant="outline"
            size="sm"
            className="p-1.5"
            title="Ətraflı Baxış"
            onClick={() => setDetailsTarget(row)}
          >
            <Eye className="h-4 w-4 text-slate-500" />
          </Button>

          {/* Update status and note */}
          <Button
            variant="outline"
            size="sm"
            className="p-1.5"
            title="Statusu Yenilə"
            onClick={() => {
              setStatusTarget(row);
              setStatusFormState({ status: row.status, notes: row.notes || '' });
            }}
          >
            <UserCheck className="h-4 w-4 text-brand-650" />
          </Button>

          {/* Edit */}
          <Button
            variant="outline"
            size="sm"
            className="p-1.5"
            title="Redaktə Et"
            onClick={() => openEditModal(row)}
          >
            <Edit3 className="h-4 w-4 text-amber-500" />
          </Button>

          {/* Assign Admin (Super Admin Only) */}
          {isSuperAdmin && (
            <Button
              variant="outline"
              size="sm"
              className="p-1.5"
              title="Adminə Təhkim Et"
              onClick={() => {
                setAssignTarget(row);
                setSelectedAdminId(row.assignedAdmin?.id || '');
              }}
            >
              <UserPlus className="h-4 w-4 text-purple-500" />
            </Button>
          )}

          {/* Delete */}
          <Button
            variant="outline"
            size="sm"
            className="p-1.5 border-red-100 hover:bg-red-50 dark:hover:bg-red-950/20 text-red-650"
            title="Sil"
            onClick={() => setDeleteTarget(row)}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6 animate-fade-in pb-12">
      {/* Header and top controls */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">
            Potensial Müştərilər / Liderlər CRM
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Qeydiyyatdan keçməyən mobil tətbiq müraciətlərinin idarə edilməsi və status təqibi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleDownloadTemplate} className="gap-1.5">
            <Download className="h-4 w-4" /> Şablon Yüklə
          </Button>
          <Button variant="outline" size="sm" onClick={() => setIsImportOpen(true)} className="gap-1.5">
            <Upload className="h-4 w-4" /> Excel İdxal
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportExcel} className="gap-1.5">
            <FileSpreadsheet className="h-4 w-4" /> Excel İxrac
          </Button>
          <Button variant="primary" size="sm" onClick={() => { setIsCreateOpen(true); setEditTarget(null); resetCustomerForm(); }} className="gap-1.5">
            <Plus className="h-4 w-4" /> Yeni Lider Əlavə et
          </Button>
        </div>
      </div>

      {/* CRM Statistics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <Card className="flex items-center space-x-4 p-5">
          <div className="p-3 rounded-xl text-brand-600 bg-brand-50 dark:bg-brand-950/20 border border-brand-200/20">
            <TrendingUp className="h-6 w-6" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-450 dark:text-slate-400">Ümumi Lider Sayı</p>
            <h3 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 mt-0.5">
              {isLoadingStats ? <RefreshCw className="h-5 w-5 animate-spin text-slate-300" /> : stats?.totalLeads || 0}
            </h3>
          </div>
        </Card>

        <Card className="p-5 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-450 dark:text-slate-400 border-b pb-1 border-slate-100 dark:border-slate-800">Statuslar üzrə</p>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <span className="text-slate-400 block">Yeni:</span>
              <span className="font-bold text-slate-700 dark:text-slate-350">{stats?.countByStatus?.NOT_CONTACTED || 0}</span>
            </div>
            <div>
              <span className="text-info-500 block">Əlaqədə:</span>
              <span className="font-bold text-slate-700 dark:text-slate-350">{stats?.countByStatus?.CONTACTED || 0}</span>
            </div>
            <div>
              <span className="text-warning-500 block">Danışıq:</span>
              <span className="font-bold text-slate-700 dark:text-slate-350">{stats?.countByStatus?.IN_NEGOTIATION || 0}</span>
            </div>
            <div>
              <span className="text-success-500 block">Qəbul:</span>
              <span className="font-bold text-slate-700 dark:text-slate-350">{stats?.countByStatus?.ACCEPTED || 0}</span>
            </div>
          </div>
        </Card>

        <Card className="p-5 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-450 dark:text-slate-400 border-b pb-1 border-slate-100 dark:border-slate-800">Növlər üzrə</p>
          <div className="grid grid-cols-3 gap-1 text-xs">
            <div>
              <span className="text-success-500 block">Sürücü:</span>
              <span className="font-bold text-slate-700 dark:text-slate-350">{stats?.countByType?.DRIVER || 0}</span>
            </div>
            <div>
              <span className="text-info-500 block">Sərnişin:</span>
              <span className="font-bold text-slate-700 dark:text-slate-350">{stats?.countByType?.USER || 0}</span>
            </div>
            <div>
              <span className="text-purple-500 block">Sahibkar:</span>
              <span className="font-bold text-slate-700 dark:text-slate-350">{stats?.countByType?.OWNER || 0}</span>
            </div>
          </div>
        </Card>

        <Card className="p-5 space-y-2 overflow-y-auto max-h-[96px] scrollbar-thin">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-450 dark:text-slate-400 border-b pb-1 border-slate-100 dark:border-slate-800">Təhkim Olunan Adminlər</p>
          <div className="space-y-1 text-xs">
            {stats?.countByAssignedAdmin && Object.keys(stats.countByAssignedAdmin).length > 0 ? (
              Object.entries(stats.countByAssignedAdmin).map(([admin, count]) => (
                <div key={admin} className="flex justify-between text-[11px]">
                  <span className="text-slate-500 truncate max-w-[120px]">{admin}:</span>
                  <span className="font-bold text-slate-700 dark:text-slate-350">{count}</span>
                </div>
              ))
            ) : (
              <span className="text-slate-400 italic text-[11px]">Adminlərə təhkim olunmayıb</span>
            )}
          </div>
        </Card>
      </div>

      {/* Main Filter Section */}
      <Card>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-4">
          {/* Search Input */}
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4.5 w-4.5 text-slate-400" />
            <input
              type="text"
              placeholder="Ad, telefon, qeyd..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              className="w-full pl-10 pr-4 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg text-sm placeholder-slate-400 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition-all"
            />
          </div>

          {/* Lead Type filter */}
          <div>
            <select
              value={leadType}
              onChange={(e) => {
                setLeadType(e.target.value as LeadType | '');
                setPage(0);
              }}
              className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:ring-brand-500/20 focus:border-brand-500 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 transition-all duration-200"
            >
              <option value="">Bütün Növlər</option>
              <option value="DRIVER">Sürücü (DRIVER)</option>
              <option value="USER">Sərnişin (USER)</option>
              <option value="OWNER">Sahibkar (OWNER)</option>
            </select>
          </div>

          {/* Lead Status filter */}
          <div>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as LeadStatus | '');
                setPage(0);
              }}
              className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:ring-brand-500/20 focus:border-brand-500 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 transition-all duration-200"
            >
              <option value="">Bütün Statuslar</option>
              <option value="NOT_CONTACTED">Əlaqə Saxlanılmayıb</option>
              <option value="CONTACTED">Əlaqə Saxlanılıb</option>
              <option value="IN_NEGOTIATION">Danışıqlar Aparılır</option>
              <option value="ACCEPTED">Qəbul Edildi</option>
              <option value="REJECTED">İmtina Edildi</option>
              <option value="CALLBACK_LATER">Sonra Zəng Ediləcək</option>
            </select>
          </div>

          {/* Assigned Admin Filter */}
          <div>
            <select
              value={assignedAdminId}
              onChange={(e) => {
                setAssignedAdminId(e.target.value ? Number(e.target.value) : '');
                setPage(0);
              }}
              className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:ring-brand-500/20 focus:border-brand-500 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 transition-all duration-200"
            >
              <option value="">Bütün Təhkim Adminləri</option>
              {adminsList.map((admin) => (
                <option key={admin.uid} value={admin.uid}>
                  {admin.fullName || admin.email}
                </option>
              ))}
            </select>
          </div>

          {/* Direction Filter */}
          <div>
            <input
              type="text"
              placeholder="İstiqamət üzrə süzgəc..."
              value={directionFilter}
              onChange={(e) => {
                setDirectionFilter(e.target.value);
                setPage(0);
              }}
              className="w-full px-4 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg text-sm placeholder-slate-400 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition-all"
            />
          </div>
        </div>
      </Card>

      {/* Main DataTable */}
      <DataTable
        columns={columns}
        data={data?.content || []}
        isLoading={isLoading}
        error={error ? (error as any).message || 'Məlumatlar yüklənərkən xəta yarandı.' : null}
        page={page}
        totalPages={data?.totalPages || 1}
        onPageChange={(p) => setPage(p)}
        onRowClick={(row) => setDetailsTarget(row)}
      />

      {/* ----------------------------------------------------
          1. DETALLAR MODALI (VIEW DETAILS)
         ---------------------------------------------------- */}
      {detailsTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setDetailsTarget(null)} />
          <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl p-6 overflow-hidden animate-zoom-in">
            <div className="flex justify-between items-center pb-4 border-b border-slate-100 dark:border-slate-850">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">Lider Məlumatı</h3>
              <button onClick={() => setDetailsTarget(null)} className="text-slate-400 hover:text-slate-600 transition-colors">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="py-4 space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <span className="text-slate-400 block text-xs">Ad Soyad</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    {detailsTarget.fullName || <span className="text-slate-400 dark:text-slate-600 font-normal italic">Qeyd edilməyib</span>}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-xs">Telefon nömrəsi</span>
                  <div className="flex items-center space-x-1.5 mt-0.5">
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{detailsTarget.phoneNumber}</span>
                    <a
                      href={getWhatsAppUrl(detailsTarget.phoneNumber, "Salam, U-Yol platformasından yazırıq.")}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="WhatsApp ilə Əlaqə"
                      className="p-1 text-emerald-600 hover:text-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 rounded-md transition-colors"
                    >
                      <WhatsAppIcon className="h-4 w-4" />
                    </a>
                  </div>
                </div>
                <div>
                  <span className="text-slate-400 block text-xs">Müraciət Növü</span>
                  <span className="mt-1 block">{getLeadTypeBadge(detailsTarget.leadType)}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-xs">Mövcud Status</span>
                  <span className="mt-1 block">{getStatusBadge(detailsTarget.status)}</span>
                </div>
              </div>

              <div>
                <span className="text-slate-400 block text-xs">İstiqamət</span>
                <span className="text-slate-800 dark:text-slate-200 font-medium">{detailsTarget.direction || 'Qeyd edilməyib'}</span>
              </div>

              <div>
                <span className="text-slate-400 block text-xs">Admin Qeydləri</span>
                <p className="bg-slate-50 dark:bg-slate-950 p-3 rounded-lg text-slate-650 dark:text-slate-350 mt-1 border border-slate-100 dark:border-slate-850 max-h-24 overflow-y-auto whitespace-pre-wrap">
                  {detailsTarget.notes || 'Qeyd yoxdur'}
                </p>
              </div>

              <div className="border-t border-slate-100 dark:border-slate-850 pt-4 space-y-2 text-xs text-slate-450">
                <div className="flex justify-between">
                  <span>Təhkim olunan Admin:</span>
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {detailsTarget.assignedAdmin ? `${detailsTarget.assignedAdmin.fullName} (${detailsTarget.assignedAdmin.email})` : 'Təyin edilməyib'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Müraciət Qeydə Alan Admin:</span>
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {detailsTarget.createdByAdmin?.fullName || 'Sistem (Mobil Giriş Ekranı)'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Əlaqə Zamanı:</span>
                  <span>{detailsTarget.contactedAt ? new Date(detailsTarget.contactedAt).toLocaleString('az-AZ') : 'Əlaqə saxlanılmayıb'}</span>
                </div>
                <div className="flex justify-between">
                  <span>Yaranma Tarixi:</span>
                  <span>{new Date(detailsTarget.createdAt).toLocaleString('az-AZ')}</span>
                </div>
                <div className="flex justify-between">
                  <span>Son Yenilənmə:</span>
                  <span>{new Date(detailsTarget.updatedAt).toLocaleString('az-AZ')}</span>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-4 border-t border-slate-100 dark:border-slate-850">
              <Button variant="secondary" onClick={() => setDetailsTarget(null)}>Bağla</Button>
            </div>
          </div>
        </div>
      )}

      {/* ----------------------------------------------------
          2. YENİ / REDAKTƏ MODALI (CREATE / EDIT CUSTOMER)
         ---------------------------------------------------- */}
      {(isCreateOpen || editTarget) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => { setIsCreateOpen(false); setEditTarget(null); }} />
          <div className="relative w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl p-6 overflow-hidden animate-zoom-in">
            <div className="flex justify-between items-center pb-4 border-b border-slate-100 dark:border-slate-850">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {editTarget ? 'Lider Məlumatlarını Redaktə Et' : 'Yeni Lider Əlavə Et'}
              </h3>
              <button onClick={() => { setIsCreateOpen(false); setEditTarget(null); }} className="text-slate-400 hover:text-slate-600 transition-colors">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitCustomer(onCustomerSubmit)} className="py-4 space-y-4">
              <Input
                label="Ad Soyad (Könüllü)"
                id="fullName"
                placeholder="Rauf İsmayılov"
                error={customerErrors.fullName?.message}
                {...registerCustomer('fullName')}
              />

              <Input
                label="Telefon nömrəsi"
                id="phoneNumber"
                placeholder="+994501234567"
                error={customerErrors.phoneNumber?.message}
                {...registerCustomer('phoneNumber')}
              />

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Müraciət Növü</label>
                <select
                  {...registerCustomer('leadType')}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:ring-brand-500/20 focus:border-brand-500 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 transition-all duration-200"
                >
                  <option value="DRIVER">Sürücü (DRIVER)</option>
                  <option value="USER">Sərnişin (USER)</option>
                  <option value="OWNER">Sahibkar (OWNER)</option>
                </select>
              </div>

              <Input
                label="İstiqamət (Könüllü)"
                id="direction"
                placeholder="Bakı - Quba - Qusar"
                error={customerErrors.direction?.message}
                {...registerCustomer('direction')}
              />

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Qeydlər / Şərhlər</label>
                <textarea
                  {...registerCustomer('notes')}
                  placeholder="Əlavə qeydlər daxil edin..."
                  rows={3}
                  className="w-full px-4 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition-all"
                />
              </div>

              <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-100 dark:border-slate-850">
                <Button variant="secondary" type="button" onClick={() => { setIsCreateOpen(false); setEditTarget(null); }}>
                  Ləğv et
                </Button>
                <Button variant="primary" type="submit" isLoading={createMutation.isPending || updateMutation.isPending}>
                  Yadda Saxla
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ----------------------------------------------------
          3. STATUS DƏYİŞİMİ MODALI (STATUS UPDATE MODAL)
         ---------------------------------------------------- */}
      {statusTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setStatusTarget(null)} />
          <div className="relative w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl p-6 overflow-hidden animate-zoom-in">
            <div className="flex justify-between items-center pb-4 border-b border-slate-100 dark:border-slate-850">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">Statusu və Qeydi Yenilə</h3>
              <button onClick={() => setStatusTarget(null)} className="text-slate-400 hover:text-slate-600 transition-colors">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleStatusSubmit} className="py-4 space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Yeni Status</label>
                <select
                  value={statusFormState.status}
                  onChange={(e) => setStatusFormState({ ...statusFormState, status: e.target.value as LeadStatus })}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:ring-brand-500/20 focus:border-brand-500 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 transition-all duration-200"
                >
                  <option value="NOT_CONTACTED">Əlaqə Saxlanılmayıb</option>
                  <option value="CONTACTED">Əlaqə Saxlanılıb</option>
                  <option value="IN_NEGOTIATION">Danışıqlar Aparılır</option>
                  <option value="ACCEPTED">Qəbul Edildi</option>
                  <option value="REJECTED">İmtina Edildi</option>
                  <option value="CALLBACK_LATER">Sonra Zəng Ediləcək</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Görüş/Danışıq Qeydləri</label>
                <textarea
                  value={statusFormState.notes}
                  onChange={(e) => setStatusFormState({ ...statusFormState, notes: e.target.value })}
                  placeholder="Zəng edildi, razılaşdı, sabah ofisə gələcək..."
                  rows={4}
                  className="w-full px-4 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition-all"
                />
              </div>

              <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-100 dark:border-slate-850">
                <Button variant="secondary" type="button" onClick={() => setStatusTarget(null)}>
                  Ləğv et
                </Button>
                <Button variant="primary" type="submit" isLoading={updateStatusMutation.isPending}>
                  Yadda Saxla
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ----------------------------------------------------
          4. ADMİNƏ TƏHKİM ET MODALI (ASSIGN ADMIN MODAL)
         ---------------------------------------------------- */}
      {assignTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => setAssignTarget(null)} />
          <div className="relative w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl p-6 overflow-hidden animate-zoom-in">
            <div className="flex justify-between items-center pb-4 border-b border-slate-100 dark:border-slate-850">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">Administratora Təhkim Et</h3>
              <button onClick={() => setAssignTarget(null)} className="text-slate-400 hover:text-slate-600 transition-colors">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAssignSubmit} className="py-4 space-y-4">
              <p className="text-xs text-slate-500">
                Lider: <span className="font-bold text-slate-700 dark:text-slate-350">{assignTarget.fullName || assignTarget.phoneNumber}</span> ({getLeadTypeBadge(assignTarget.leadType)})
              </p>
              
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Məsul Administrator</label>
                <select
                  value={selectedAdminId}
                  onChange={(e) => setSelectedAdminId(e.target.value ? Number(e.target.value) : '')}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 focus:ring-brand-500/20 focus:border-brand-500 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 transition-all duration-200"
                >
                  <option value="">Admin Seçin...</option>
                  {adminsList.map((admin) => (
                    <option key={admin.uid} value={admin.uid}>
                      {admin.fullName || admin.email} ({admin.email})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-100 dark:border-slate-850">
                <Button variant="secondary" type="button" onClick={() => setAssignTarget(null)}>
                  Ləğv et
                </Button>
                <Button variant="primary" type="submit" isLoading={assignAdminMutation.isPending} disabled={selectedAdminId === ''}>
                  Təhkim Et
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ----------------------------------------------------
          5. EXCEL İDXAL MODALI (EXCEL IMPORT MODAL)
         ---------------------------------------------------- */}
      {isImportOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={() => { setIsImportOpen(false); setSelectedFile(null); setImportResult(null); }} />
          <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl p-6 overflow-hidden animate-zoom-in">
            <div className="flex justify-between items-center pb-4 border-b border-slate-100 dark:border-slate-850">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">Excel-dən Kütləvi İdxal</h3>
              <button onClick={() => { setIsImportOpen(false); setSelectedFile(null); setImportResult(null); }} className="text-slate-400 hover:text-slate-600 transition-colors">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="py-4 space-y-4">
              {!importResult ? (
                <div className="space-y-4">
                  <p className="text-xs text-slate-500">
                    Düzgün struktura malik Excel faylını seçin. Əgər şablonunuz yoxdursa, yuxarıdakı "Şablon Yüklə" düyməsindən istifadə edin.
                  </p>
                  
                  <div className="border-2 border-dashed border-slate-200 dark:border-slate-850 rounded-xl p-6 text-center space-y-2 hover:bg-slate-50/50 dark:hover:bg-slate-950/20 transition-colors">
                    <FileSpreadsheet className="h-10 w-10 text-slate-400 mx-auto" />
                    <input
                      type="file"
                      accept=".xlsx, .xls"
                      id="excel-file"
                      className="hidden"
                      onChange={handleImportFileChange}
                    />
                    <label htmlFor="excel-file" className="inline-block text-xs font-semibold text-brand-650 cursor-pointer hover:underline">
                      {selectedFile ? selectedFile.name : 'Excel faylını seçin'}
                    </label>
                    {selectedFile && (
                      <p className="text-[10px] text-slate-400">Ölçü: {(selectedFile.size / 1024).toFixed(1)} KB</p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="bg-slate-50 dark:bg-slate-950 p-2.5 rounded-lg border">
                      <span className="text-slate-400 block text-[10px] uppercase">Ümumi sətir</span>
                      <span className="text-base font-extrabold text-slate-800 dark:text-slate-200">{importResult.totalRows}</span>
                    </div>
                    <div className="bg-emerald-50 dark:bg-emerald-950/20 p-2.5 rounded-lg border border-emerald-100">
                      <span className="text-emerald-500 block text-[10px] uppercase">Uğurlu</span>
                      <span className="text-base font-extrabold text-emerald-600 dark:text-emerald-400">{importResult.importedCount}</span>
                    </div>
                    <div className="bg-red-50 dark:bg-red-950/20 p-2.5 rounded-lg border border-red-100">
                      <span className="text-red-500 block text-[10px] uppercase">Xətalı</span>
                      <span className="text-base font-extrabold text-red-650 dark:text-red-400">{importResult.failedCount}</span>
                    </div>
                  </div>

                  {importResult.errors && importResult.errors.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-xs font-semibold text-red-500 flex items-center gap-1">
                        <AlertCircle className="h-4 w-4" /> Aşkar edilən xətalar:
                      </span>
                      <div className="max-h-36 overflow-y-auto bg-red-50/50 dark:bg-red-950/10 p-3 rounded-lg border border-red-150/40 text-[11px] text-red-650 space-y-1 font-mono">
                        {importResult.errors.map((err, idx) => (
                          <p key={idx}>{err}</p>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-100 dark:border-slate-850">
              <Button
                variant="secondary"
                type="button"
                onClick={() => {
                  setIsImportOpen(false);
                  setSelectedFile(null);
                  setImportResult(null);
                }}
              >
                {importResult ? 'Bağla' : 'Ləğv et'}
              </Button>
              {!importResult && (
                <Button
                  variant="primary"
                  onClick={executeImport}
                  isLoading={importExcelMutation.isPending}
                  disabled={!selectedFile}
                >
                  Yüklə və İdxal et
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ----------------------------------------------------
          6. SİLMƏNİ TƏSDİQLƏMƏ MODALI (DELETE CONFIRMATION)
         ---------------------------------------------------- */}
      <ConfirmationModal
        isOpen={deleteTarget !== null}
        title="Lideri Sil"
        message={`"${deleteTarget?.fullName || deleteTarget?.phoneNumber}" müraciətini siyahıdan tamamilə silmək istədiyinizdən əminsiniz? Bu əməliyyat geri qaytarıla bilməz.`}
        isConfirming={deleteMutation.isPending}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.uid)}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};

export default PotentialCustomers;

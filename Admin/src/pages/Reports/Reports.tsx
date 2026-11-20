import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { reportsApi, AdminWeeklyReport } from '../../api/reports.api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { DataTable, Column } from '../../components/table/DataTable';
import Card from '../../components/ui/Card';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { 
  FileText, 
  Plus, 
  Calendar, 
  CheckCircle2, 
  MessageSquare, 
  User, 
  X, 
  AlertCircle 
} from 'lucide-react';

export const Reports: React.FC = () => {
  const queryClient = useQueryClient();
  const { user: currentUser } = useAuth();
  const { toast } = useToast();
  
  const isSuperAdmin = currentUser?.roles?.includes('SUPER_ADMIN');
  const [activeTab, setActiveTab] = useState<'my' | 'all'>('my');
  
  // Pagination
  const [myPage, setMyPage] = useState(0);
  const [allPage, setAllPage] = useState(0);

  // Modals state
  const [isSubmitOpen, setIsSubmitOpen] = useState(false);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);

  // New report form state
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [activitySummary, setActivitySummary] = useState('');
  const [submitError, setSubmitError] = useState('');

  // Review form state
  const [feedback, setFeedback] = useState('');
  const [reviewError, setReviewError] = useState('');

  // Helpers to prefill current week dates
  const prefillCurrentWeek = () => {
    const now = new Date();
    const day = now.getDay();
    // Monday
    const monday = new Date(now);
    const mDiff = now.getDate() - day + (day === 0 ? -6 : 1);
    monday.setDate(mDiff);
    // Sunday
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);

    setStartDate(monday.toISOString().split('T')[0]);
    setEndDate(sunday.toISOString().split('T')[0]);
  };

  const handleOpenSubmitModal = () => {
    prefillCurrentWeek();
    setTitle('');
    setActivitySummary('');
    setSubmitError('');
    setIsSubmitOpen(true);
  };

  // Queries
  const { data: myReportsData, isLoading: isMyLoading, error: myError } = useQuery({
    queryKey: ['my-reports', myPage],
    queryFn: () => reportsApi.getMyReports({ page: myPage, size: 10 }),
    enabled: activeTab === 'my',
  });

  const { data: allReportsData, isLoading: isAllLoading, error: allError } = useQuery({
    queryKey: ['all-reports', allPage],
    queryFn: () => reportsApi.getAllReports({ page: allPage, size: 10 }),
    enabled: activeTab === 'all' && !!isSuperAdmin,
  });

  const { data: reportDetails, isLoading: isDetailsLoading } = useQuery({
    queryKey: ['report-details', selectedReportId],
    queryFn: () => reportsApi.getReportById(selectedReportId!),
    enabled: !!selectedReportId,
  });

  // Mutations
  const submitMutation = useMutation({
    mutationFn: reportsApi.submitReport,
    onSuccess: () => {
      toast('success', 'Həftəlik hesabat uğurla göndərildi.');
      queryClient.invalidateQueries({ queryKey: ['my-reports'] });
      setIsSubmitOpen(false);
    },
    onError: (err: any) => {
      setSubmitError(err.response?.data?.message || err.message || 'Hesabat göndərilərkən xəta baş verdi.');
    }
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, feedback }: { id: string; feedback: string }) => 
      reportsApi.reviewReport(id, { superAdminNotes: feedback, status: 'REVIEWED' }),
    onSuccess: () => {
      toast('success', 'Hesabat uğurla yoxlanıldı və rəy əlavə edildi.');
      queryClient.invalidateQueries({ queryKey: ['all-reports'] });
      queryClient.invalidateQueries({ queryKey: ['my-reports'] });
      queryClient.invalidateQueries({ queryKey: ['report-details', selectedReportId] });
      setFeedback('');
    },
    onError: (err: any) => {
      setReviewError(err.response?.data?.message || err.message || 'Rəy əlavə edilərkən xəta baş verdi.');
    }
  });

  const handleSubmitReport = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !startDate || !endDate || !activitySummary.trim()) {
      setSubmitError('Zəhmət olmasa bütün sahələri doldurun.');
      return;
    }
    submitMutation.mutate({
      title: title.trim(),
      startDate,
      endDate,
      content: activitySummary.trim()
    });
  };

  const handleReviewReport = (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedback.trim()) {
      setReviewError('Zəhmət olmasa hesabat haqqında rəyinizi yazın.');
      return;
    }
    if (selectedReportId) {
      reviewMutation.mutate({
        id: selectedReportId,
        feedback: feedback.trim()
      });
    }
  };

  const myColumns: Column<AdminWeeklyReport>[] = [
    {
      header: 'Tarix Aralığı',
      accessor: (row) => (
        <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center">
          <Calendar className="h-4 w-4 mr-2 text-slate-400" />
          {row.startDate} / {row.endDate}
        </span>
      ),
    },
    {
      header: 'Status',
      accessor: (row) => (
        <Badge variant={row.status === 'REVIEWED' ? 'success' : 'warning'}>
          {row.status === 'REVIEWED' ? 'Yoxlanılıb' : 'Göndərilib'}
        </Badge>
      ),
    },
    {
      header: 'Yaradılma Tarixi',
      accessor: (row) => row.createdAt ? new Date(row.createdAt).toLocaleDateString('az-AZ') : 'Qeyd edilməyib',
    },
  ];

  const allColumns: Column<AdminWeeklyReport>[] = [
    {
      header: 'Admin (E-poçt)',
      accessor: (row) => (
        <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center">
          <User className="h-4 w-4 mr-2 text-slate-400" />
          {row.adminEmail || (row.adminUid ? `Admin ID: ${row.adminUid.substring(0, 8)}...` : 'Bilinməyən Admin')}
        </span>
      ),
    },
    {
      header: 'Tarix Aralığı',
      accessor: (row) => `${row.startDate} / ${row.endDate}`,
    },
    {
      header: 'Status',
      accessor: (row) => (
        <Badge variant={row.status === 'REVIEWED' ? 'success' : 'warning'}>
          {row.status === 'REVIEWED' ? 'Yoxlanılıb' : 'Göndərilib'}
        </Badge>
      ),
    },
    {
      header: 'Yaradılma Tarixi',
      accessor: (row) => row.createdAt ? new Date(row.createdAt).toLocaleDateString('az-AZ') : 'Qeyd edilməyib',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Panel */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 flex items-center">
            <FileText className="h-6 w-6 mr-2.5 text-brand-600 dark:text-brand-400" />
            Həftəlik Hesabatlar
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Adminlərin həftəlik fəaliyyət hesabatlarının idarə olunması və yoxlanılması.
          </p>
        </div>
        <Button onClick={handleOpenSubmitModal} className="flex items-center self-start sm:self-auto">
          <Plus className="h-4.5 w-4.5 mr-1.5" />
          Yeni Hesabat
        </Button>
      </div>

      {/* Tabs list if SUPER_ADMIN */}
      {isSuperAdmin && (
        <div className="border-b border-slate-250 dark:border-slate-850 flex space-x-6">
          <button
            onClick={() => setActiveTab('my')}
            className={`pb-3 text-sm font-semibold border-b-2 transition-colors focus:outline-none ${
              activeTab === 'my'
                ? 'border-brand-600 text-brand-700 dark:text-brand-400'
                : 'border-transparent text-slate-400 hover:text-slate-600 dark:hover:text-slate-350'
            }`}
          >
            Mənim Hesabatlarım
          </button>
          <button
            onClick={() => setActiveTab('all')}
            className={`pb-3 text-sm font-semibold border-b-2 transition-colors focus:outline-none ${
              activeTab === 'all'
                ? 'border-brand-600 text-brand-700 dark:text-brand-400'
                : 'border-transparent text-slate-400 hover:text-slate-600 dark:hover:text-slate-350'
            }`}
          >
            Bütün Hesabatlar (Super Admin)
          </button>
        </div>
      )}

      {/* Main content table card */}
      <Card>
        {activeTab === 'my' ? (
          <DataTable
            columns={myColumns}
            data={myReportsData?.content || []}
            isLoading={isMyLoading}
            error={myError ? (myError as any).message || 'Hesabatlar yüklənə bilmədi' : null}
            page={myPage}
            totalPages={myReportsData?.totalPages || 1}
            onPageChange={setMyPage}
            onRowClick={(row) => setSelectedReportId(row.uid)}
          />
        ) : (
          <DataTable
            columns={allColumns}
            data={allReportsData?.content || []}
            isLoading={isAllLoading}
            error={allError ? (allError as any).message || 'Hesabatlar yüklənə bilmədi' : null}
            page={allPage}
            totalPages={allReportsData?.totalPages || 1}
            onPageChange={setAllPage}
            onRowClick={(row) => setSelectedReportId(row.uid)}
          />
        )}
      </Card>

      {/* Submission Modal */}
      {isSubmitOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div onClick={() => setIsSubmitOpen(false)} className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" />
          
          <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden animate-zoom-in flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-150 dark:border-slate-800">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center">
                <Plus className="h-5 w-5 mr-2 text-brand-500" />
                Yeni Hesabat Göndər
              </h3>
              <button onClick={() => setIsSubmitOpen(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitReport} className="flex-1 overflow-y-auto p-6 space-y-4">
              {submitError && (
                <div className="p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-lg text-sm text-red-650 dark:text-red-400 flex items-start">
                  <AlertCircle className="h-5 w-5 mr-2 flex-shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}

              <Input
                label="Hesabat Başlığı"
                placeholder="Məsələn: Avqust ayı fəaliyyəti..."
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />

              <div className="grid grid-cols-2 gap-4">
                <Input
                  label="Başlanğıc Tarixi"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  required
                />
                <Input
                  label="Bitmə Tarixi"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Fəaliyyət Xülasəsi
                </label>
                <textarea
                  value={activitySummary}
                  onChange={(e) => setActivitySummary(e.target.value)}
                  rows={6}
                  placeholder="Bu həftə ərzində gördüyünüz işləri, tamamlanmış tapşırıqları və qeydlərinizi bura yazın..."
                  className="w-full px-4 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-4 focus:ring-brand-500/20 focus:border-brand-500 transition-all duration-200 resize-y"
                  required
                />
              </div>

              <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-150 dark:border-slate-800">
                <Button type="button" variant="secondary" onClick={() => setIsSubmitOpen(false)}>
                  Ləğv et
                </Button>
                <Button type="submit" isLoading={submitMutation.isPending}>
                  Göndər
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Details & Review Modal */}
      {selectedReportId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div onClick={() => setSelectedReportId(null)} className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" />

          <div className="relative w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden animate-zoom-in flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-150 dark:border-slate-800">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center">
                <FileText className="h-5 w-5 mr-2 text-brand-500" />
                Hesabat Detalları
              </h3>
              <button onClick={() => setSelectedReportId(null)} className="text-slate-400 hover:text-slate-650 dark:hover:text-slate-200">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {isDetailsLoading ? (
                <div className="space-y-4">
                  <div className="h-10 bg-slate-100 dark:bg-slate-850 rounded w-1/3 animate-pulse" />
                  <div className="h-32 bg-slate-100 dark:bg-slate-850 rounded animate-pulse" />
                </div>
              ) : reportDetails ? (
                <div className="space-y-6">
                  {/* Meta Details Card */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-100 dark:border-slate-850">
                    <div className="space-y-1">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-450">Tarix Aralığı</span>
                      <p className="text-sm font-bold text-slate-800 dark:text-slate-200 flex items-center">
                        <Calendar className="h-4 w-4 mr-1.5 text-slate-400" />
                        {reportDetails.startDate} / {reportDetails.endDate}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-450">Status</span>
                      <div>
                        <Badge variant={reportDetails.status === 'REVIEWED' ? 'success' : 'warning'}>
                          {reportDetails.status === 'REVIEWED' ? 'Yoxlanılıb' : 'Göndərilib'}
                        </Badge>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-450">Göndərən Admin</span>
                      <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 truncate" title={reportDetails.adminEmail}>
                        {reportDetails.adminEmail || reportDetails.adminUid}
                      </p>
                    </div>
                  </div>

                  {/* Activity Summary section */}
                  <div className="space-y-2">
                    <h5 className="font-bold text-sm text-slate-900 dark:text-slate-100 border-b border-slate-150 dark:border-slate-800 pb-2 uppercase tracking-wide">
                      {reportDetails.title}
                    </h5>
                    <div className="text-sm text-slate-700 dark:text-slate-300 bg-slate-50/55 dark:bg-slate-950/40 p-4 rounded-lg border border-slate-100/80 dark:border-slate-850/60 whitespace-pre-wrap leading-relaxed font-sans">
                      {reportDetails.content}
                    </div>
                  </div>

                  {/* Feedback display */}
                  {reportDetails.status === 'REVIEWED' && (
                    <div className="space-y-2 p-4 bg-emerald-50/20 dark:bg-emerald-950/10 border border-emerald-250/50 dark:border-emerald-900/40 rounded-xl">
                      <h5 className="font-bold text-sm text-emerald-800 dark:text-emerald-400 flex items-center">
                        <CheckCircle2 className="h-4.5 w-4.5 mr-2 text-emerald-500" />
                        Super Admin Rəyi
                      </h5>
                      <p className="text-sm text-slate-700 dark:text-slate-300 font-sans italic pl-6">
                        "{reportDetails.superAdminNotes}"
                      </p>
                      {(reportDetails.reviewedByFullName || reportDetails.reviewedByUid) && (
                        <p className="text-xs text-slate-400 pl-6 mt-1">
                          Yoxlayan: {reportDetails.reviewedByFullName || reportDetails.reviewedByUid} {reportDetails.reviewedAt && `(${new Date(reportDetails.reviewedAt).toLocaleDateString('az-AZ')})`}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Super admin review submission box */}
                  {isSuperAdmin && reportDetails.status === 'SUBMITTED' && (
                    <form onSubmit={handleReviewReport} className="space-y-3 p-4 border border-brand-200/50 dark:border-brand-900/40 rounded-xl bg-brand-50/10 dark:bg-brand-950/10">
                      <h5 className="font-bold text-sm text-brand-700 dark:text-brand-400 flex items-center">
                        <MessageSquare className="h-4.5 w-4.5 mr-2" />
                        Hesabata rəy yaz və yoxlanıldı olaraq işarələ
                      </h5>
                      
                      {reviewError && (
                        <div className="p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-lg text-sm text-red-650 dark:text-red-400 flex items-start">
                          <AlertCircle className="h-5 w-5 mr-2 flex-shrink-0" />
                          <span>{reviewError}</span>
                        </div>
                      )}

                      <textarea
                        value={feedback}
                        onChange={(e) => setFeedback(e.target.value)}
                        placeholder="Məsələn: Həftəlik görülən işlər qənaətbəxşdir, hesabat qəbul olundu..."
                        rows={3}
                        className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-4 focus:ring-brand-500/20 focus:border-brand-500 transition-all duration-200 resize-none"
                        required
                      />

                      <div className="flex items-center justify-end">
                        <Button type="submit" size="sm" isLoading={reviewMutation.isPending}>
                          Yoxlanıldı
                        </Button>
                      </div>
                    </form>
                  )}
                </div>
              ) : (
                <p className="text-center py-6 text-slate-400">Hesabat tapılmadı</p>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-150 dark:border-slate-800 flex items-center justify-end bg-slate-50 dark:bg-slate-950">
              <Button variant="secondary" onClick={() => setSelectedReportId(null)}>
                Bağla
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Reports;

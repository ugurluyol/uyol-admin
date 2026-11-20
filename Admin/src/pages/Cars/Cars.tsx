import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { carsApi } from '../../api/cars.api';
import { filesApi } from '../../api/files.api';
import { CarDetailsResponseDto } from '../../types/car';
import { DataTable, Column } from '../../components/table/DataTable';
import { ConfirmationModal } from '../../components/modal/ConfirmationModal';
import Card from '../../components/ui/Card';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { Plus, Trash2, Edit3, X, Car as CarIcon, Upload, ExternalLink } from 'lucide-react';

const carSchema = z.object({
  brandId: z.coerce.number().min(1, 'Brend seçilməlidir'),
  carModelId: z.coerce.number().min(1, 'Model seçilməlidir'),
  year: z.coerce.number().min(1900, 'İl 1900-dən kiçik ola bilməz').max(new Date().getFullYear() + 1, 'Yanlış il daxil edilib'),
  licenseNumber: z.string().min(1, 'Nömrə daxil edilməlidir'),
  inspectionCertificate: z.string().min(1, 'İnspeksiya sertifikatı yüklənməlidir'),
  technicalPassport: z.string().min(1, 'Texniki pasport yüklənməlidir'),
  numberOfSeats: z.coerce.number().min(1, 'Ən azı 1 yer olmalıdır').max(100, 'Maksimum 100 yer ola bilər'),
  bodyColor: z.string().min(1, 'Rəng daxil edilməlidir'),
  active: z.boolean(),
});

type CarFormValues = z.infer<typeof carSchema>;

export const Cars: React.FC = () => {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [page, setPage] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState<number | null>(null);
  const [editTarget, setEditTarget] = useState<CarDetailsResponseDto | null>(null);

  const [isUploadingInspection, setIsUploadingInspection] = useState(false);
  const [isUploadingPassport, setIsUploadingPassport] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [uploadedPhotoUrl, setUploadedPhotoUrl] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(carSchema),
    defaultValues: {
      brandId: 0,
      carModelId: 0,
      year: new Date().getFullYear(),
      licenseNumber: '',
      inspectionCertificate: '',
      technicalPassport: '',
      numberOfSeats: 4,
      bodyColor: '',
      active: true,
    },
  });

  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    field: 'inspectionCertificate' | 'technicalPassport' | 'carPhoto'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (field === 'inspectionCertificate') setIsUploadingInspection(true);
    if (field === 'technicalPassport') setIsUploadingPassport(true);
    if (field === 'carPhoto') setIsUploadingPhoto(true);

    try {
      const response = await filesApi.uploadFile(file, 'cars');
      toast('success', `${file.name} uğurla yükləndi`);
      
      if (field === 'carPhoto') {
        setUploadedPhotoUrl(response.fileUrl);
      } else {
        setValue(field, response.fileUrl, { shouldValidate: true });
      }
    } catch (err: any) {
      toast('error', err.response?.data?.message || 'Fayl yüklənərkən xəta baş verdi');
    } finally {
      if (field === 'inspectionCertificate') setIsUploadingInspection(false);
      if (field === 'technicalPassport') setIsUploadingPassport(false);
      if (field === 'carPhoto') setIsUploadingPhoto(false);
    }
  };

  // Watch brand selection to dynamically update models select
  const watchedBrandId = Number(watch('brandId') || 0);

  // Query Cars list
  const { data, isLoading, error } = useQuery({
    queryKey: ['cars', page],
    queryFn: () => carsApi.getCars({ page, size: 10 }),
    placeholderData: (prev) => prev,
    retry: 1,
  });

  // Query Brands catalog
  const { data: brands = [] } = useQuery({
    queryKey: ['car-brands'],
    queryFn: carsApi.getBrands,
  });

  // Query Models catalog for selected brand
  const { data: models = [], isLoading: isModelsLoading } = useQuery({
    queryKey: ['car-models', watchedBrandId],
    queryFn: () => carsApi.getModels(watchedBrandId),
    enabled: !!watchedBrandId && watchedBrandId > 0,
  });

  // Mutate: Create Car
  const createMutation = useMutation({
    mutationFn: (data: any) => carsApi.createCar(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cars'] });
      toast('success', 'Avtomobil kataloqa əlavə edildi');
      resetForm();
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Avtomobil əlavə edilərkən xəta baş verdi');
    },
  });

  // Mutate: Update Car
  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: any }) => carsApi.updateCar(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cars'] });
      toast('success', 'Avtomobil uğurla yeniləndi');
      resetForm();
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Avtomobil yenilənərkən xəta baş verdi');
    },
  });

  // Mutate: Delete Car
  const deleteMutation = useMutation({
    mutationFn: (id: number) => carsApi.deleteCar(id),
    onSuccess: (_, deletedId) => {
      queryClient.invalidateQueries({ queryKey: ['cars'] });
      
      // Update cache immediately to remove the deleted car
      queryClient.setQueriesData({ queryKey: ['cars'] }, (oldData: any) => {
        if (!oldData) return oldData;
        return {
          ...oldData,
          content: oldData.content?.filter((car: any) => car.id !== deletedId),
        };
      });

      toast('success', 'Avtomobil silindi');
      setDeleteTarget(null);
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Avtomobil silinərkən xəta baş verdi');
      setDeleteTarget(null);
    },
  });

  // Mutate: Toggle Active
  const toggleActiveMutation = useMutation({
    mutationFn: (id: number) => carsApi.toggleActive(id),
    onSuccess: (updatedCar) => {
      queryClient.invalidateQueries({ queryKey: ['cars'] });
      
      // Update cache immediately with the new active status
      queryClient.setQueriesData({ queryKey: ['cars'] }, (oldData: any) => {
        if (!oldData) return oldData;
        return {
          ...oldData,
          content: oldData.content?.map((car: any) =>
            car.id === updatedCar.id ? updatedCar : car
          ),
        };
      });

      toast('success', `Avtomobil statusu yeniləndi: ${updatedCar.active ? 'Aktiv' : 'Deaktiv'}`);
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Status dəyişdirilərkən xəta baş verdi');
    },
  });

  // Populate form for editing
  useEffect(() => {
    if (editTarget) {
      setValue('year', editTarget.year || 0);
      setValue('licenseNumber', editTarget.licenseNumber || '');
      setValue('inspectionCertificate', editTarget.inspectionCertificate || '');
      setValue('technicalPassport', editTarget.technicalPassport || '');
      setValue('numberOfSeats', editTarget.numberOfSeats || 0);
      setValue('bodyColor', editTarget.bodyColor || '');
      setValue('active', editTarget.active || false);
      
      // Try to match brand/model id if catalog loaded
      if (editTarget.carModelId) {
        setValue('carModelId', editTarget.carModelId);
      }

      if (editTarget.photoReferences && editTarget.photoReferences.length > 0) {
        setUploadedPhotoUrl(editTarget.photoReferences[0]);
      } else {
        setUploadedPhotoUrl(null);
      }
    }
  }, [editTarget, setValue]);

  const onSubmit = (data: any) => {
    const values = data as CarFormValues;
    const payload = {
      carModelId: values.carModelId,
      year: values.year,
      licenseNumber: values.licenseNumber,
      inspectionCertificate: values.inspectionCertificate,
      technicalPassport: values.technicalPassport,
      numberOfSeats: values.numberOfSeats,
      bodyColor: values.bodyColor,
      photoReferences: uploadedPhotoUrl ? [uploadedPhotoUrl] : [],
    };

    if (editTarget) {
      updateMutation.mutate({
        id: editTarget.id,
        data: {
          ...payload,
          active: values.active,
        },
      });
    } else {
      createMutation.mutate(payload);
    }
  };

  const resetForm = () => {
    setEditTarget(null);
    reset({
      brandId: 0,
      carModelId: 0,
      year: new Date().getFullYear(),
      licenseNumber: '',
      inspectionCertificate: '',
      technicalPassport: '',
      numberOfSeats: 4,
      bodyColor: '',
      active: true,
    });
    setUploadedPhotoUrl(null);
  };

  const columns: Column<CarDetailsResponseDto>[] = [
    {
      header: 'ID',
      accessor: 'id',
      className: 'font-mono text-xs max-w-[60px]',
    },
    {
      header: 'Avtomobil',
      accessor: (row) => (
        <div>
          <p className="font-bold text-slate-800 dark:text-slate-200">
            {row.make ? `${row.make} ${row.model || ''}` : `Model ID: ${row.carModelId}`}
          </p>
          <p className="text-xs text-slate-400">Rəng: {row.bodyColor}</p>
        </div>
      ),
    },
    {
      header: 'Nömrə',
      accessor: 'licenseNumber',
      className: 'font-semibold',
    },
    {
      header: 'İl & Yer',
      accessor: (row) => `${row.year} il / ${row.numberOfSeats} yer`,
    },
    {
      header: 'Status',
      accessor: (row) => (
        <button
          onClick={(e) => {
            e.stopPropagation();
            toggleActiveMutation.mutate(row.id);
          }}
          disabled={toggleActiveMutation.isPending}
          className="cursor-pointer focus:outline-none transition-transform active:scale-95 disabled:opacity-50"
          title="Statusu dəyişmək üçün klikləyin"
        >
          <Badge variant={row.active ? 'success' : 'slate'}>
            {row.active ? 'Aktiv' : 'Deaktiv'}
          </Badge>
        </button>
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
          Avtomobil Kataloqu (Cars Details Catalog)
        </h2>
        <p className="text-sm text-slate-400 mt-1">
          Sürücülərin istifadə edəcəyi avtomobil detallarını yaradın və tənzimləyin.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Form Card */}
        <div className="lg:col-span-1">
          <Card className="sticky top-20 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-850 pb-2">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center">
                <CarIcon className="h-5 w-5 mr-1.5 text-brand-500" />
                {editTarget ? 'Avtomobili Redaktə Et' : 'Yeni Avtomobil Əlavə Et'}
              </h3>
              {editTarget && (
                <button onClick={resetForm} className="text-slate-400 hover:text-slate-600">
                  <X className="h-5 w-5" />
                </button>
              )}
            </div>

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              {/* Brand Select */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">Brend</label>
                <select
                  className="w-full px-4 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/20 text-slate-900 dark:text-slate-150"
                  {...register('brandId')}
                >
                  <option value={0}>Brend seçin</option>
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                {errors.brandId && <p className="text-xs text-red-500">{errors.brandId.message}</p>}
              </div>

              {/* Model Select */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">Model</label>
                <select
                  disabled={!watchedBrandId || watchedBrandId === 0 || isModelsLoading}
                  className="w-full px-4 py-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg text-sm focus:outline-none focus:ring-4 focus:ring-brand-500/20 text-slate-900 dark:text-slate-150 disabled:opacity-40"
                  {...register('carModelId')}
                >
                  <option value={0}>Model seçin</option>
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                {errors.carModelId && <p className="text-xs text-red-500">{errors.carModelId.message}</p>}
              </div>

              <div className="grid grid-cols-2 gap-4">
                <Input
                  label="İl"
                  type="number"
                  placeholder="2020"
                  error={errors.year?.message}
                  {...register('year')}
                />
                <Input
                  label="Yer sayı"
                  type="number"
                  placeholder="4"
                  error={errors.numberOfSeats?.message}
                  {...register('numberOfSeats')}
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <Input
                  label="Rəng"
                  type="text"
                  placeholder="Məs. Ağ"
                  error={errors.bodyColor?.message}
                  {...register('bodyColor')}
                />
                <Input
                  label="Nömrə"
                  type="text"
                  placeholder="99-AA-000"
                  error={errors.licenseNumber?.message}
                  {...register('licenseNumber')}
                />
              </div>

              {/* Technical Passport File Upload */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">Texniki Pasport (Fayl Yüklə)</label>
                <div className="flex items-center space-x-2">
                  <label className="flex-1 flex items-center justify-center px-4 py-2 border border-dashed border-slate-350 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-950/20 rounded-lg text-sm cursor-pointer transition-colors text-slate-750 dark:text-slate-300">
                    <Upload className="h-4 w-4 mr-2 text-slate-400" />
                    <span>{isUploadingPassport ? 'Yüklənir...' : 'Fayl seçin (PDF/Şəkil)'}</span>
                    <input
                      type="file"
                      accept="application/pdf,image/*"
                      onChange={(e) => handleFileUpload(e, 'technicalPassport')}
                      disabled={isUploadingPassport}
                      className="hidden"
                    />
                  </label>
                  {watch('technicalPassport') && (
                    <a
                      href={watch('technicalPassport')}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2 border border-slate-200 dark:border-slate-800 rounded-lg text-brand-600 hover:text-brand-500 transition-colors"
                      title="Sənədə bax"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  )}
                </div>
                {watch('technicalPassport') && (
                  <p className="text-[11px] text-slate-400 truncate">
                    Yüklənib: <span className="font-mono">{watch('technicalPassport').split('/').pop()}</span>
                  </p>
                )}
                {errors.technicalPassport && <p className="text-xs text-red-500">{errors.technicalPassport.message}</p>}
              </div>

              {/* Inspection Certificate File Upload */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">Texniki Müayinə (Fayl Yüklə)</label>
                <div className="flex items-center space-x-2">
                  <label className="flex-1 flex items-center justify-center px-4 py-2 border border-dashed border-slate-350 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-950/20 rounded-lg text-sm cursor-pointer transition-colors text-slate-750 dark:text-slate-300">
                    <Upload className="h-4 w-4 mr-2 text-slate-400" />
                    <span>{isUploadingInspection ? 'Yüklənir...' : 'Fayl seçin (PDF/Şəkil)'}</span>
                    <input
                      type="file"
                      accept="application/pdf,image/*"
                      onChange={(e) => handleFileUpload(e, 'inspectionCertificate')}
                      disabled={isUploadingInspection}
                      className="hidden"
                    />
                  </label>
                  {watch('inspectionCertificate') && (
                    <a
                      href={watch('inspectionCertificate')}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2 border border-slate-200 dark:border-slate-800 rounded-lg text-brand-600 hover:text-brand-500 transition-colors"
                      title="Sənədə bax"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  )}
                </div>
                {watch('inspectionCertificate') && (
                  <p className="text-[11px] text-slate-400 truncate">
                    Yüklənib: <span className="font-mono">{watch('inspectionCertificate').split('/').pop()}</span>
                  </p>
                )}
                {errors.inspectionCertificate && <p className="text-xs text-red-500">{errors.inspectionCertificate.message}</p>}
              </div>

              {/* Car Photo File Upload (Optional) */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">Avtomobil Şəkli (Opsional)</label>
                <div className="flex items-center space-x-2">
                  <label className="flex-1 flex items-center justify-center px-4 py-2 border border-dashed border-slate-350 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-950/20 rounded-lg text-sm cursor-pointer transition-colors text-slate-750 dark:text-slate-300">
                    <Upload className="h-4 w-4 mr-2 text-slate-400" />
                    <span>{isUploadingPhoto ? 'Yüklənir...' : 'Şəkil seçin'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleFileUpload(e, 'carPhoto')}
                      disabled={isUploadingPhoto}
                      className="hidden"
                    />
                  </label>
                  {uploadedPhotoUrl && (
                    <a
                      href={uploadedPhotoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2 border border-slate-200 dark:border-slate-800 rounded-lg text-brand-600 hover:text-brand-500 transition-colors"
                      title="Şəklə bax"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  )}
                </div>
                {uploadedPhotoUrl && (
                  <div className="mt-2 relative w-20 h-20 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                    <img src={uploadedPhotoUrl} alt="Avtomobil" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setUploadedPhotoUrl(null)}
                      className="absolute top-0 right-0 p-0.5 bg-red-500 text-white rounded-bl hover:bg-red-655"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>

              {editTarget && (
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
              )}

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
              data={data?.content || []}
              isLoading={isLoading}
              error={error ? (error as any).message || 'Kataloq yüklənərkən xəta baş verdi (404)' : null}
              page={page}
              totalPages={data?.totalPages || 1}
              onPageChange={setPage}
            />
          </Card>
        </div>
      </div>

      {/* Confirmation Modal */}
      <ConfirmationModal
        isOpen={deleteTarget !== null}
        title="Avtomobili sil"
        message="Bu avtomobili kataloqdan silmək istədiyinizə əminsiniz? Sürücülər artıq bu avtomobili seçə bilməyəcək."
        onConfirm={() => deleteTarget !== null && deleteMutation.mutate(deleteTarget)}
        onCancel={() => setDeleteTarget(null)}
        isConfirming={deleteMutation.isPending}
      />
    </div>
  );
};
export default Cars;

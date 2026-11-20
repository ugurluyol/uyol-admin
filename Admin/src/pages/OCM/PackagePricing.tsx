import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Package,
  Calculator,
  Settings,
  Save,
  RefreshCw,
  ArrowLeft,
  Info,
  MapPin,
  Scale,
  DollarSign,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Navigation,
  Sparkles,
} from 'lucide-react';
import { ocmApi } from '../../api/ocm.api';
import {
  PackagePricingConfig,
  CalculatePackagePriceRequest,
  CalculatePackagePriceResponse,
  PackageSize,
} from '../../types/ocm';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';

export const PackagePricing: React.FC = () => {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  // Config Form State
  const [formData, setFormData] = useState<Omit<PackagePricingConfig, 'uid' | 'updatedAt'>>({
    bakuFee: 5.0,
    regionFee: 2.0,
    pricePerKm: 0.08,
    minPrice: 5.0,
    smallMultiplier: 1.0,
    mediumMultiplier: 1.25,
    largeMultiplier: 1.5,
  });

  // Simulator Form State
  const [simDeparture, setSimDeparture] = useState('Bakı, Nərimanov');
  const [simDestination, setSimDestination] = useState('Quba şəhəri');
  const [simSize, setSimSize] = useState<PackageSize>('MEDIUM');
  const [simDistance, setSimDistance] = useState<string>('170');

  // Calculation Result
  const [calcResult, setCalcResult] = useState<CalculatePackagePriceResponse | null>(null);

  // 1. Fetch Current Pricing Config
  const { data: config, isLoading: isLoadingConfig, refetch: refetchConfig } = useQuery({
    queryKey: ['package-pricing-config'],
    queryFn: ocmApi.getPackagePricing,
  });

  useEffect(() => {
    if (config) {
      setFormData({
        bakuFee: config.bakuFee ?? 5.0,
        regionFee: config.regionFee ?? 2.0,
        pricePerKm: config.pricePerKm ?? 0.08,
        minPrice: config.minPrice ?? 5.0,
        smallMultiplier: config.smallMultiplier ?? 1.0,
        mediumMultiplier: config.mediumMultiplier ?? 1.25,
        largeMultiplier: config.largeMultiplier ?? 1.5,
      });
    }
  }, [config]);

  // 2. Update Pricing Mutation
  const updateMutation = useMutation({
    mutationFn: (newConfig: Omit<PackagePricingConfig, 'uid' | 'updatedAt'>) =>
      ocmApi.updatePackagePricing(newConfig),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['package-pricing-config'] });
      toast('success', 'Bağlama qiymət parametrləri uğurla yeniləndi!');
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Yenilənərkən xəta baş verdi');
    },
  });

  // 3. Calculate Simulation Mutation
  const calculateMutation = useMutation({
    mutationFn: (request: CalculatePackagePriceRequest) =>
      ocmApi.calculatePackagePrice(request),
    onSuccess: (res) => {
      setCalcResult(res);
      toast('success', 'Qiymət uğurla hesablandı');
    },
    onError: (err: any) => {
      toast('error', err.response?.data?.message || 'Hesablanarkən xəta baş verdi');
    },
  });

  const handleConfigSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateMutation.mutate(formData);
  };

  const handleCalculateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!simDeparture.trim() || !simDestination.trim()) {
      toast('info', 'Zəhmət olmasa çıxış və təyinat ünvanlarını daxil edin');
      return;
    }

    calculateMutation.mutate({
      departureAddress: simDeparture.trim(),
      destinationAddress: simDestination.trim(),
      packageSize: simSize,
      manualDistanceKm: simDistance ? parseFloat(simDistance) : undefined,
    });
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 mb-1">
            <Link
              to="/ocm/packages"
              className="flex items-center gap-1 hover:text-purple-600 dark:hover:text-purple-450 transition"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Bağlamalara Qayıt
            </Link>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
            <Calculator className="h-7 w-7 text-purple-600 dark:text-purple-450" />
            Bağlama Çatdırılma Qiyməti və Alqoritmi
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Baza haqları, km tarifləri, ölçü əmsalları və canlı qiymət hesablama simulyatoru
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => refetchConfig()}
            className="flex items-center gap-1.5"
          >
            <RefreshCw className="h-4 w-4" />
            Yenilə
          </Button>
        </div>
      </div>

      {/* Formula & Logic Card */}
      <Card className="p-5 border border-purple-200/70 dark:border-purple-900/40 bg-gradient-to-r from-purple-50/50 via-slate-50 to-indigo-50/50 dark:from-purple-950/20 dark:via-slate-900 dark:to-indigo-950/20">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-purple-700 dark:text-purple-450">
              <Sparkles className="h-4 w-4" />
              Hesablama Düsturu (Pricing Formula)
            </div>
            <div className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100 bg-white/80 dark:bg-slate-950/60 px-3.5 py-2 rounded-xl border border-purple-200/50 dark:border-purple-800/40 inline-block shadow-sm">
              Yekun Qiymət = (Çıxış Baza Haqqı + Təyinat Baza Haqqı + Məsafə × Km Tarifi) × Ölçü Əmsalı
            </div>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            <div className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-slate-400">Bakı Baza:</span>{' '}
              <span className="font-bold text-slate-900 dark:text-slate-100">
                {formData.bakuFee.toFixed(2)} ₼
              </span>
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-slate-400">Region Baza:</span>{' '}
              <span className="font-bold text-slate-900 dark:text-slate-100">
                {formData.regionFee.toFixed(2)} ₼
              </span>
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-slate-400">Tarif/km:</span>{' '}
              <span className="font-bold text-purple-600 dark:text-purple-450 font-mono">
                {Number(formData.pricePerKm).toFixed(4)} ₼
              </span>
            </div>
          </div>
        </div>
      </Card>

      {/* Main Grid: Config Form & Simulation Calculator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Config Settings Form */}
        <div className="lg:col-span-6 space-y-6">
          <Card className="p-6 border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm">
            <div className="flex items-center justify-between pb-4 border-b border-slate-150 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-purple-50 text-purple-600 dark:bg-purple-950/60 dark:text-purple-400">
                  <Settings className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Qiymət Parametrləri
                  </h2>
                  <p className="text-xs text-slate-400">Baza haqları və əmsalların tənzimlənməsi</p>
                </div>
              </div>
              {config?.updatedAt && (
                <span className="text-[11px] text-slate-400">
                  Son yenilənmə: {new Date(config.updatedAt).toLocaleDateString('az-AZ')}
                </span>
              )}
            </div>

            <form onSubmit={handleConfigSubmit} className="mt-5 space-y-4">
              {/* Baku & Region Fee */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Bakı Baza Haqqı (AZN)
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      required
                      value={formData.bakuFee}
                      onChange={(e) =>
                        setFormData({ ...formData, bakuFee: parseFloat(e.target.value) || 0 })
                      }
                      className="w-full pl-3 pr-8 py-2.5 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                    />
                    <span className="absolute right-3 top-2.5 text-xs text-slate-400 font-bold">
                      ₼
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">Bakı daxili çıxış və ya təyinat üçün</p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Region Baza Haqqı (AZN)
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      required
                      value={formData.regionFee}
                      onChange={(e) =>
                        setFormData({ ...formData, regionFee: parseFloat(e.target.value) || 0 })
                      }
                      className="w-full pl-3 pr-8 py-2.5 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                    />
                    <span className="absolute right-3 top-2.5 text-xs text-slate-400 font-bold">
                      ₼
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">Regionlar üçün baza haqqı</p>
                </div>
              </div>

              {/* Price Per Km & Minimum Price */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    1 KM üçün Qiymət (AZN/km)
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      required
                      value={formData.pricePerKm}
                      onChange={(e) =>
                        setFormData({ ...formData, pricePerKm: parseFloat(e.target.value) || 0 })
                      }
                      className="w-full pl-3 pr-14 py-2.5 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl text-sm font-semibold font-mono text-purple-600 dark:text-purple-450 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                    />
                    <span className="absolute right-3 top-2.5 text-xs text-slate-400 font-bold">
                      ₼/km
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">Məs: 0.0800 AZN hər kilometr üçün</p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Minimum Çatdırılma Qiyməti (AZN)
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      required
                      value={formData.minPrice}
                      onChange={(e) =>
                        setFormData({ ...formData, minPrice: parseFloat(e.target.value) || 0 })
                      }
                      className="w-full pl-3 pr-8 py-2.5 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                    />
                    <span className="absolute right-3 top-2.5 text-xs text-slate-400 font-bold">
                      ₼
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">Bundan aşağı qiymət tətbiq edilmir</p>
                </div>
              </div>

              {/* Package Size Multipliers */}
              <div className="pt-4 border-t border-slate-150 dark:border-slate-800 space-y-3">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                  Ölçü Əmsalları (Package Multipliers)
                </label>

                <div className="grid grid-cols-3 gap-3">
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 space-y-1">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      SMALL (Kiçik)
                    </span>
                    <input
                      type="number"
                      step="0.05"
                      min="0.1"
                      required
                      value={formData.smallMultiplier}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          smallMultiplier: parseFloat(e.target.value) || 1.0,
                        })
                      }
                      className="w-full p-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg text-xs font-bold text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 space-y-1">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      MEDIUM (Orta)
                    </span>
                    <input
                      type="number"
                      step="0.05"
                      min="0.1"
                      required
                      value={formData.mediumMultiplier}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          mediumMultiplier: parseFloat(e.target.value) || 1.25,
                        })
                      }
                      className="w-full p-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg text-xs font-bold text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 space-y-1">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      LARGE (Böyük)
                    </span>
                    <input
                      type="number"
                      step="0.05"
                      min="0.1"
                      required
                      value={formData.largeMultiplier}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          largeMultiplier: parseFloat(e.target.value) || 1.5,
                        })
                      }
                      className="w-full p-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg text-xs font-bold text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              </div>

              {/* Submit Button */}
              <div className="pt-4 flex justify-end">
                <Button
                  type="submit"
                  disabled={updateMutation.isPending}
                  className="flex items-center gap-2 bg-purple-600 hover:bg-purple-700 text-white"
                >
                  <Save className="h-4 w-4" />
                  {updateMutation.isPending ? 'Yadda saxlanılır...' : 'Parametrləri Yadda Saxla'}
                </Button>
              </div>
            </form>
          </Card>
        </div>

        {/* Right Column: Interactive Price Simulator */}
        <div className="lg:col-span-6 space-y-6">
          <Card className="p-6 border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm">
            <div className="flex items-center gap-2.5 pb-4 border-b border-slate-150 dark:border-slate-800">
              <div className="p-2 rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                <Calculator className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Qiymət Simulyatoru (Test)
                </h2>
                <p className="text-xs text-slate-400">
                  Ünvan və məsafə əsasında real qiymət hesablaması
                </p>
              </div>
            </div>

            <form onSubmit={handleCalculateSubmit} className="mt-5 space-y-4">
              {/* Departure & Destination */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Çıxış Ünvanı (Departure)
                </label>
                <div className="relative">
                  <MapPin className="absolute left-3 top-3 h-4 w-4 text-emerald-500" />
                  <input
                    type="text"
                    required
                    placeholder="Məs: Bakı, Nərimanov"
                    value={simDeparture}
                    onChange={(e) => setSimDeparture(e.target.value)}
                    className="w-full pl-9 pr-4 py-2.5 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Təyinat Ünvanı (Destination)
                </label>
                <div className="relative">
                  <MapPin className="absolute left-3 top-3 h-4 w-4 text-red-500" />
                  <input
                    type="text"
                    required
                    placeholder="Məs: Quba şəhəri"
                    value={simDestination}
                    onChange={(e) => setSimDestination(e.target.value)}
                    className="w-full pl-9 pr-4 py-2.5 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
              </div>

              {/* Package Size & Manual Distance */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Bağlama Ölçüsü
                  </label>
                  <select
                    value={simSize}
                    onChange={(e) => setSimSize(e.target.value as PackageSize)}
                    className="w-full px-3 py-2.5 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  >
                    <option value="SMALL">SMALL (Kiçik - 1.0x)</option>
                    <option value="MEDIUM">MEDIUM (Orta - 1.25x)</option>
                    <option value="LARGE">LARGE (Böyük - 1.5x)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Məsafə (KM - Əl ilə / Opsional)
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.1"
                      min="1"
                      placeholder="Məs: 170"
                      value={simDistance}
                      onChange={(e) => setSimDistance(e.target.value)}
                      className="w-full pl-3 pr-10 py-2.5 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                    <span className="absolute right-3 top-2.5 text-xs text-slate-400 font-bold">
                      km
                    </span>
                  </div>
                </div>
              </div>

              {/* Calculate Button */}
              <div className="pt-2">
                <Button
                  type="submit"
                  disabled={calculateMutation.isPending}
                  className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white"
                >
                  <Calculator className="h-4 w-4" />
                  {calculateMutation.isPending ? 'Hesablanır...' : 'Çatdırılma Qiymətini Hesabla'}
                </Button>
              </div>
            </form>

            {/* Simulation Result Box */}
            {calcResult && (
              <div className="mt-6 p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 space-y-4 animate-in zoom-in-95 duration-150">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Hesablanmış Yekun Qiymət:
                  </span>
                  <div className="flex items-center gap-2">
                    {calcResult.minPriceApplied && (
                      <Badge variant="warning">Min Qiymət Tətbiq Olundu</Badge>
                    )}
                    <span className="text-2xl font-black text-purple-600 dark:text-purple-450">
                      {calcResult.totalPrice.toFixed(2)} ₼
                    </span>
                  </div>
                </div>

                {/* Details Breakdown */}
                <div className="space-y-2 text-xs border-t border-slate-200/60 dark:border-slate-800 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Çıxış Baza Haqqı:</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {calcResult.departureFee.toFixed(2)} ₼{' '}
                      <span className="text-[10px] text-slate-400">
                        ({calcResult.isDepartureBaku ? 'Bakı' : 'Region'})
                      </span>
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Təyinat Baza Haqqı:</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {calcResult.destinationFee.toFixed(2)} ₼{' '}
                      <span className="text-[10px] text-slate-400">
                        ({calcResult.isDestinationBaku ? 'Bakı' : 'Region'})
                      </span>
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Məsafə və Haqqı:</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {calcResult.distanceKm} km × tarif = {calcResult.distanceFee.toFixed(2)} ₼
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Ölçü Əmsalı:</span>
                    <span className="font-bold text-purple-600 dark:text-purple-450">
                      {calcResult.packageSize} ({calcResult.sizeMultiplier}x)
                    </span>
                  </div>
                </div>

                {/* Breakdown Formula String */}
                {calcResult.breakdownFormula && (
                  <div className="p-2.5 rounded-xl bg-purple-50/50 dark:bg-purple-950/40 border border-purple-200/50 dark:border-purple-800/40 text-[11px] font-mono text-purple-900 dark:text-purple-300">
                    {calcResult.breakdownFormula}
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
};

export default PackagePricing;

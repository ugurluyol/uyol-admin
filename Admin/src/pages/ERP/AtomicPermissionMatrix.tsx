import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Filter,
  Info,
  Lock,
  Search,
  Square,
  X,
} from 'lucide-react';
import Badge from '../../components/ui/Badge';
import type {
  ErpAtomicPermission,
  ErpPermissionCategory,
} from '../../types/erpGlobalRoles';
import { getPermissionSensitivity } from '../../types/erpGlobalRoles';

interface AtomicPermissionMatrixProps {
  categories: ErpPermissionCategory[];
  permissions: ErpAtomicPermission[];
  selectedKeys: string[];
  onChange: (nextKeys: string[]) => void;
  readOnly?: boolean;
  searchPlaceholder?: string;
  compact?: boolean;
}

/** Azerbaijani-tolerant lowercase normalization so "maas" matches "maaş", "muqavile" matches "müqavilə" */
function normalizeAz(value: string): string {
  return (value || '')
    .toLowerCase()
    .replace(/ə/g, 'e')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'i')
    .replace(/ş/g, 's')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .trim();
}

export const AtomicPermissionMatrix: React.FC<AtomicPermissionMatrixProps> = ({
  categories,
  permissions,
  selectedKeys,
  onChange,
  readOnly = false,
  searchPlaceholder = 'İcazə axtar... (məs: maaş, balans, müqavilə, vakansiya, TIR)',
  compact = false,
}) => {
  const [search, setSearch] = useState('');
  const [onlySelected, setOnlySelected] = useState(false);
  const [collapsedMap, setCollapsedMap] = useState<Record<string, boolean>>({});

  const selectedSet = useMemo(() => new Set(selectedKeys), [selectedKeys]);
  const normalizedQuery = useMemo(() => normalizeAz(search), [search]);

  // Build grouped categories dynamically from API catalog (+ fallback group for any uncatalogued keys)
  const grouped = useMemo(() => {
    const knownKeys = new Set(permissions.map((p) => p.key));
    const catMap = new Map<string, { category: ErpPermissionCategory; items: ErpAtomicPermission[] }>();

    for (const cat of categories) {
      catMap.set(cat.id, { category: cat, items: [] });
    }

    for (const perm of permissions) {
      const catId = perm.category || 'other';
      if (!catMap.has(catId)) {
        catMap.set(catId, {
          category: { id: catId, label: catId },
          items: [],
        });
      }
      catMap.get(catId)!.items.push(perm);
    }

    // Preserve any unknown/legacy keys that might exist on a role
    const extraKeys = selectedKeys.filter((k) => !knownKeys.has(k));
    if (extraKeys.length > 0) {
      catMap.set('__uncatalogued__', {
        category: { id: '__uncatalogued__', label: 'Əlavə / Digər İcazələr' },
        items: extraKeys.map((k) => ({
          key: k,
          category: '__uncatalogued__',
          service: k.split('.')[0] || 'other',
          label: k,
          description: 'Kataloqda qeydiyyatsız və ya xüsusi icazə açarı',
        })),
      });
    }

    return Array.from(catMap.values()).filter((g) => g.items.length > 0);
  }, [categories, permissions, selectedKeys]);

  const filteredGroups = useMemo(() => {
    return grouped
      .map((group) => {
        const catMatches =
          normalizedQuery.length > 0 &&
          normalizeAz(group.category.label).includes(normalizedQuery);

        const matchedItems = group.items.filter((item) => {
          if (onlySelected && !selectedSet.has(item.key)) return false;
          if (!normalizedQuery) return true;
          if (catMatches) return true;
          const haystack = normalizeAz(
            `${item.label} ${item.description} ${item.key} ${item.service} ${group.category.label}`,
          );
          return haystack.includes(normalizedQuery);
        });

        const selectedInGroup = group.items.reduce(
          (acc, item) => acc + (selectedSet.has(item.key) ? 1 : 0),
          0,
        );

        return {
          ...group,
          matchedItems,
          totalInGroup: group.items.length,
          selectedInGroup,
        };
      })
      .filter((g) => g.matchedItems.length > 0);
  }, [grouped, normalizedQuery, onlySelected, selectedSet]);

  const allCollapsed = useMemo(() => {
    if (filteredGroups.length === 0) return false;
    return filteredGroups.every((g) => collapsedMap[g.category.id] === true);
  }, [filteredGroups, collapsedMap]);

  const toggleAllAccordions = () => {
    const nextState: Record<string, boolean> = {};
    const targetCollapsed = !allCollapsed;
    for (const g of grouped) {
      nextState[g.category.id] = targetCollapsed;
    }
    setCollapsedMap(nextState);
  };

  const toggleCategory = (catId: string) => {
    setCollapsedMap((prev) => ({ ...prev, [catId]: !prev[catId] }));
  };

  const togglePermission = (key: string) => {
    if (readOnly) return;
    if (selectedSet.has(key)) {
      onChange(selectedKeys.filter((k) => k !== key));
    } else {
      onChange([...selectedKeys, key]);
    }
  };

  const selectAllInCategory = (items: ErpAtomicPermission[], e: React.MouseEvent) => {
    e.stopPropagation();
    if (readOnly) return;
    const next = new Set(selectedKeys);
    for (const item of items) next.add(item.key);
    onChange(Array.from(next));
  };

  const clearAllInCategory = (items: ErpAtomicPermission[], e: React.MouseEvent) => {
    e.stopPropagation();
    if (readOnly) return;
    const toRemove = new Set(items.map((i) => i.key));
    onChange(selectedKeys.filter((k) => !toRemove.has(k)));
  };

  const selectAllGlobal = () => {
    if (readOnly) return;
    const next = new Set(selectedKeys);
    for (const p of permissions) next.add(p.key);
    onChange(Array.from(next));
  };

  const clearAllGlobal = () => {
    if (readOnly) return;
    onChange([]);
  };

  const totalCatalogCount = permissions.length;
  const totalSelectedCount = selectedKeys.length;

  return (
    <div className="space-y-3">
      {/* Search & Controls Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-[#8C8C8C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={searchPlaceholder}
            className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm rounded-[10px] bg-[#FCFCFC] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#3A3A3A] text-[#1E1E1E] dark:text-[#F2F2F2] placeholder:text-[#8C8C8C] focus:outline-none focus:ring-2 focus:ring-[#DDF32C]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Axtarışı təmizlə"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8C8C8C] hover:text-[#1E1E1E] dark:hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setOnlySelected((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-[10px] text-xs font-medium border transition-colors ${
              onlySelected
                ? 'bg-[#1E1E1E] text-[#DDF32C] border-[#1E1E1E]'
                : 'bg-[#FCFCFC] dark:bg-[#262626] text-[#3A3A3A] dark:text-[#CCCCCC] border-[#E6E6E6] dark:border-[#3A3A3A] hover:bg-[#F2F2F2] dark:hover:bg-[#333333]'
            }`}
          >
            <Filter className="h-3.5 w-3.5" />
            Seçililər ({totalSelectedCount}/{totalCatalogCount})
          </button>

          <button
            type="button"
            onClick={toggleAllAccordions}
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-[10px] text-xs font-medium bg-[#FCFCFC] dark:bg-[#262626] text-[#3A3A3A] dark:text-[#CCCCCC] border border-[#E6E6E6] dark:border-[#3A3A3A] hover:bg-[#F2F2F2] dark:hover:bg-[#333333] transition-colors"
            title={allCollapsed ? 'Bütün kateqoriyaları aç' : 'Bütün kateqoriyaları bağla'}
          >
            {allCollapsed ? (
              <>
                <ChevronsUpDown className="h-3.5 w-3.5" />
                Hamısını aç
              </>
            ) : (
              <>
                <ChevronsDownUp className="h-3.5 w-3.5" />
                Hamısını bağla
              </>
            )}
          </button>

          {!readOnly && (
            <>
              <button
                type="button"
                onClick={selectAllGlobal}
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-[10px] text-xs font-medium bg-[#FCFCFC] dark:bg-[#262626] text-[#3A3A3A] dark:text-[#CCCCCC] border border-[#E6E6E6] dark:border-[#3A3A3A] hover:bg-[#DDF32C]/25 transition-colors"
              >
                <CheckSquare className="h-3.5 w-3.5" />
                Hamısı
              </button>
              <button
                type="button"
                onClick={clearAllGlobal}
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-[10px] text-xs font-medium bg-[#FCFCFC] dark:bg-[#262626] text-[#3A3A3A] dark:text-[#CCCCCC] border border-[#E6E6E6] dark:border-[#3A3A3A] hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400 transition-colors"
              >
                <Square className="h-3.5 w-3.5" />
                Sıfırla
              </button>
            </>
          )}
        </div>
      </div>

      {/* Auto-included email permission hint */}
      <div className="flex items-center gap-2 px-3 py-2 rounded-[10px] bg-[#F2F2F7] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] text-[11px] text-[#666666] dark:text-[#A3A3A3]">
        <Info className="h-3.5 w-3.5 shrink-0 text-[#333333] dark:text-[#DDF32C]" />
        <span>
          <code className="font-mono text-[#1E1E1E] dark:text-[#F2F2F2]">email.inbox.use</code>{' '}
          icazəsi və <code className="font-mono text-[#1E1E1E] dark:text-[#F2F2F2]">allowed_services</code>{' '}
          siyahısı backend tərəfindən avtomatik hesablanır.{' '}
          <span className="inline-flex items-center gap-0.5 text-amber-700 dark:text-amber-300 font-medium">
            <AlertTriangle className="h-3 w-3 inline" /> Həssas
          </span>{' '}
          (maliyyə/balans/maaş) və{' '}
          <span className="inline-flex items-center gap-0.5 text-red-700 dark:text-red-300 font-medium">
            <AlertTriangle className="h-3 w-3 inline" /> Kritik / Silmə
          </span>{' '}
          (DB sütunu və data silmə) nişanlı icazələri diqqətlə təyin edin.
        </span>
      </div>

      {/* Category Accordions */}
      {filteredGroups.length === 0 ? (
        <div className="py-10 px-4 text-center rounded-[12px] border border-dashed border-[#E6E6E6] dark:border-[#3A3A3A] bg-[#FCFCFC] dark:bg-[#1E1E1E]">
          <p className="text-sm font-medium text-[#333333] dark:text-[#F2F2F2]">
            Uyğun atomar icazə tapılmadı
          </p>
          <p className="text-xs text-[#666666] dark:text-[#8C8C8C] mt-1">
            Axtarış sözünü və ya «Seçililər» filtrini dəyişin.
          </p>
          {(search || onlySelected) && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setOnlySelected(false);
              }}
              className="mt-3 px-3 py-1.5 rounded-[8px] text-xs font-semibold bg-[#DDF32C] text-[#1E1E1E]"
            >
              Filtrləri sıfırla
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredGroups.map((group) => {
            const isSearching = normalizedQuery.length > 0;
            const isCollapsed = !isSearching && collapsedMap[group.category.id] === true;
            const allSelectedInCat =
              group.selectedInGroup === group.totalInGroup && group.totalInGroup > 0;

            return (
              <div
                key={group.category.id}
                className="rounded-[12px] border border-[#E6E6E6] dark:border-[#333333] bg-[#FCFCFC] dark:bg-[#222222] overflow-hidden"
              >
                {/* Accordion Header */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => toggleCategory(group.category.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleCategory(group.category.id);
                    }
                  }}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-[#F7F7FA] dark:bg-[#262626] hover:bg-[#EFEFF4] dark:hover:bg-[#2E2E2E] cursor-pointer select-none transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {isCollapsed ? (
                      <ChevronRight className="h-4 w-4 text-[#666666] dark:text-[#A3A3A3] shrink-0" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-[#666666] dark:text-[#A3A3A3] shrink-0" />
                    )}
                    <span className="text-xs sm:text-sm font-semibold text-[#1E1E1E] dark:text-[#F2F2F2] truncate">
                      {group.category.label}
                    </span>
                    <Badge
                      variant={
                        allSelectedInCat
                          ? 'brand'
                          : group.selectedInGroup > 0
                          ? 'success'
                          : 'slate'
                      }
                      className="text-[11px] shrink-0"
                    >
                      {group.selectedInGroup} / {group.totalInGroup}
                    </Badge>
                  </div>

                  {!readOnly && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => selectAllInCategory(group.items, e)}
                        className="px-2 py-1 rounded-[7px] text-[11px] font-semibold bg-[#FCFCFC] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#3A3A3A] text-[#1E1E1E] dark:text-[#F2F2F2] hover:bg-[#DDF32C] hover:text-[#1E1E1E] hover:border-[#DDF32C] transition-colors"
                      >
                        Hamısı
                      </button>
                      <button
                        type="button"
                        onClick={(e) => clearAllInCategory(group.items, e)}
                        className="px-2 py-1 rounded-[7px] text-[11px] font-medium bg-[#FCFCFC] dark:bg-[#1E1E1E] border border-[#E6E6E6] dark:border-[#3A3A3A] text-[#666666] dark:text-[#B5B5B5] hover:text-red-600 dark:hover:text-red-400 hover:border-red-300 transition-colors"
                      >
                        Sıfırla
                      </button>
                    </div>
                  )}
                </div>

                {/* Permission Cards Grid */}
                {!isCollapsed && (
                  <div
                    className={`p-3 grid grid-cols-1 ${
                      compact ? 'md:grid-cols-2' : 'xl:grid-cols-2'
                    } gap-2`}
                  >
                    {group.matchedItems.map((perm) => {
                      const checked = selectedSet.has(perm.key);
                      const sensitivity = getPermissionSensitivity(perm.key);
                      const isCriticalDelete = sensitivity?.level === 'critical_delete';
                      const isSensitive = sensitivity?.level === 'sensitive';
                      const isAutoEmail = perm.key === 'email.inbox.use';

                      return (
                        <label
                          key={perm.key}
                          className={`group flex items-start gap-2.5 p-2.5 rounded-[10px] border transition-all ${
                            readOnly ? 'cursor-default' : 'cursor-pointer'
                          } ${
                            checked
                              ? isCriticalDelete
                                ? 'bg-red-500/8 dark:bg-red-500/14 border-red-500/70 dark:border-red-500/60'
                                : isSensitive
                                ? 'bg-amber-500/8 dark:bg-amber-500/12 border-amber-400/70 dark:border-amber-500/50'
                                : 'bg-[#DDF32C]/14 dark:bg-[#DDF32C]/10 border-[#1E1E1E]/35 dark:border-[#DDF32C]/60'
                              : isCriticalDelete
                              ? 'bg-[#FCFCFC] dark:bg-[#1E1E1E] border-red-300/70 dark:border-red-500/30 hover:border-red-400'
                              : isSensitive
                              ? 'bg-[#FCFCFC] dark:bg-[#1E1E1E] border-amber-300/60 dark:border-amber-500/25 hover:border-amber-400'
                              : 'bg-[#FCFCFC] dark:bg-[#1E1E1E] border-[#E6E6E6] dark:border-[#333333] hover:border-[#CCCCCC] dark:hover:border-[#4A4A4A]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={readOnly}
                            onChange={() => togglePermission(perm.key)}
                            className="mt-0.5 h-4 w-4 rounded accent-[#1E1E1E] dark:accent-[#DDF32C] shrink-0 cursor-pointer disabled:cursor-not-allowed"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-semibold text-[#1E1E1E] dark:text-[#F2F2F2] leading-snug">
                                {perm.label}
                              </span>
                              {sensitivity && (
                                <span
                                  className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-semibold ${
                                    isCriticalDelete
                                      ? 'bg-red-500/15 text-red-700 dark:bg-red-500/20 dark:text-red-300'
                                      : 'bg-amber-500/15 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                                  }`}
                                  title={sensitivity.tooltip}
                                >
                                  <AlertTriangle className="h-2.5 w-2.5" />
                                  {sensitivity.label}
                                </span>
                              )}
                              {isAutoEmail && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-[#E6E6E6] dark:bg-[#333333] text-[#3A3A3A] dark:text-[#CCCCCC]">
                                  Avtomatik
                                </span>
                              )}
                              {readOnly && checked && (
                                <Lock className="h-3 w-3 text-[#8C8C8C] ml-auto shrink-0" />
                              )}
                            </div>

                            {perm.description && (
                              <p className="text-[11px] text-[#666666] dark:text-[#A3A3A3] mt-0.5 leading-relaxed">
                                {perm.description}
                              </p>
                            )}

                            <div className="mt-1.5 flex items-center gap-1.5">
                              <code
                                title={perm.key}
                                className="px-1.5 py-0.5 rounded bg-[#F2F2F7] dark:bg-[#2A2A2A] text-[10px] font-mono text-[#525252] dark:text-[#B5B5B5] break-all"
                              >
                                {perm.key}
                              </code>
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default AtomicPermissionMatrix;

import React from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  Building2,
  Globe,
  Users,
  Mail,
  Activity,
  LayoutDashboard,
  ArrowLeft,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { usePanelMode } from '../../context/PanelModeContext';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';

type ErpSectionKey = 'overview' | 'tenants' | 'users' | 'email' | 'audit';

const SECTIONS: {
  key: ErpSectionKey;
  path: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    key: 'overview',
    path: '/erp/overview',
    title: 'Ümumi baxış',
    description: 'ERP platformasının ümumi göstəriciləri, sistem sağlamlığı və aktiv tenant xülasəsi.',
    icon: LayoutDashboard,
  },
  {
    key: 'tenants',
    path: '/erp/tenants',
    title: 'Tenantlar və DNS',
    description: 'Şirkət hesablarının, domen qeydlərinin və DNS statuslarının idarəedilməsi.',
    icon: Globe,
  },
  {
    key: 'users',
    path: '/erp/users',
    title: 'İstifadəçilər',
    description: 'ERP istifadəçi hesabları, rollar və giriş icazələri.',
    icon: Users,
  },
  {
    key: 'email',
    path: '/erp/email',
    title: 'E-poçt',
    description: 'ERP sistem poçt konfiqurasiyası və göndəriş jurnalı.',
    icon: Mail,
  },
  {
    key: 'audit',
    path: '/erp/audit',
    title: 'Audit və Dəstək',
    description: 'Sistem əməliyyat jurnalları, təhlükəsizlik qeydləri və dəstək alətləri.',
    icon: Activity,
  },
];

export const ErpWorkspace: React.FC = () => {
  const { isSuperAdmin } = useAuth();
  const { setPanelMode } = usePanelMode();
  const location = useLocation();
  const navigate = useNavigate();

  if (!isSuperAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  const activeSection =
    SECTIONS.find((s) => location.pathname.startsWith(s.path)) || SECTIONS[0];
  const ActiveIcon = activeSection.icon;

  return (
    <div className="space-y-6">
      {/* Brand Book Dark Header Panel for ERP Admin */}
      <div className="uyol-dark-panel px-6 py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-[#DDF32C] mb-1">
            <Building2 className="h-3.5 w-3.5" />
            ERP Admin Panel · Super Admin
          </div>
          <h2 className="text-2xl font-semibold text-white tracking-tight flex items-center gap-2.5">
            <ActiveIcon className="h-6 w-6 text-[#DDF32C]" />
            {activeSection.title}
          </h2>
          <p className="text-xs sm:text-sm text-[#CCCCCC] mt-1">{activeSection.description}</p>
        </div>

        <Button
          variant="primary"
          size="sm"
          onClick={() => {
            setPanelMode('uyol');
            navigate('/dashboard');
          }}
        >
          <ArrowLeft className="h-4 w-4 mr-1.5" />
          UYOL Panelinə qayıdın
        </Button>
      </div>

      {/* Section quick switcher */}
      <div className="flex flex-wrap gap-2">
        {SECTIONS.map((sec) => {
          const isActive = sec.key === activeSection.key;
          return (
            <button
              key={sec.key}
              type="button"
              onClick={() => navigate(sec.path)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-[10px] text-xs font-semibold transition-colors ${
                isActive
                  ? 'bg-[#DDF32C] text-[#1E1E1E]'
                  : 'bg-[#FCFCFC] dark:bg-[#262626] border border-[#E6E6E6] dark:border-[#333333] text-[#3A3A3A] dark:text-[#CCCCCC] hover:bg-[#F2F2F2] dark:hover:bg-[#333333]'
              }`}
            >
              <sec.icon className="h-4 w-4" />
              {sec.title}
            </button>
          );
        })}
      </div>

      {/* ERP Module Bridge Notice until AWS ERP API/Tab files are synced into repo */}
      <Card className="p-6 space-y-4">
        <div className="flex items-start gap-3.5">
          <div className="h-11 w-11 rounded-[10px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center shrink-0">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-[#333333] dark:text-[#F2F2F2]">
              {activeSection.title} — ERP Modulu Hazırdır
            </h3>
            <p className="text-sm text-[#666666] dark:text-[#B5B5B5] leading-relaxed">
              ERP Admin Panel strukturu və sol menyusu U YOL Brand Book dizaynına uyğun quruldu.
              AWS serverdəki backup arxivində olan mövcud ERP API və tab faylları (
              <code className="px-1.5 py-0.5 rounded bg-[#F2F2F2] dark:bg-[#1E1E1E] text-xs">
                erp.api.ts
              </code>
              ,{' '}
              <code className="px-1.5 py-0.5 rounded bg-[#F2F2F2] dark:bg-[#1E1E1E] text-xs">
                Erp*Tab.tsx
              </code>
              ) GitHub repozitoriyasına daxil edildikdə bu bölmədə canlı ERP məlumatları birbaşa göstəriləcək.
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
};

export default ErpWorkspace;

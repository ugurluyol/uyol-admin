# UYOL Admin Panel

React + Vite + TypeScript + Tailwind CSS layihəsi üzərindən qurulmuş tam funksional **UYOL Admin Paneli**.

## Texnologiyalar

* **React (v19)**
* **Vite (v8)**
* **TypeScript**
* **Tailwind CSS (v4)**
* **Axios** (Central Axios configuration, Interceptors, 401 token refresh logic)
* **TanStack Query** (React Query v5)
* **React Hook Form** + **Zod**
* **Lucide Icons**
* **Recharts**

---

## Əsas Qaydalar (STRICT RULES)

1. **HEÇ BİR MOCK DATA İSTİFADƏ EDİLMƏMİŞDİR**: Admin paneldə göstərilən hər bir data real backend API-dən gəlir. Məlumat tapılmadıqda və ya endpoint 404 qaytardıqda uyğun empty/error state göstərilir.
2. **Central Axios Interceptor**: Bütün sorğulara avtomatik olaraq JWT Access Token əlavə olunur. Əgər token vaxtı bitsə, avtomatik olaraq `/api/v1/auth/refresh-token` çağırılaraq token yenilənir. Uğursuz olarsa istifadəçi `/login` səhifəsinə yönləndirilir.
3. **CORS Workaround (Vite Proxy)**: Local development zamanı CORS xətalarının qarşısını almaq üçün Vite dev server `/api` sorğularını backend hostuna (`http://207.180.233.253:8081`) proxy edir.

---

## Başlama qaydaları

### 1. Layihənin quraşdırılması
Paketləri yükləmək üçün aşağıdakı əmri yerinə yetirin:

```bash
npm install
```

### 2. Environment Variables (.env)
Kök qovluqda `.env` faylı yaradın və ya mövcud `.env` faylını tənzimləyin:

```env
# Local development-də proxy istifadəsi üçün boş saxlanılmalıdır.
# Production mühitində real backend base URL-i daxil edin.
VITE_API_BASE_URL=
```

### 3. Local Development rejimində başlatmaq
Development serverini işə salmaq üçün:

```bash
npm run dev
```

Server standard olaraq `http://localhost:5173` ünvanında açılacaqdır.

### 4. Production Build
Kodu derləmək və yoxlamaq üçün:

```bash
npm run build
```

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { accountsApi, extractAccountsError, formatDeliveryFeedback } from '../../api/accounts.api';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import BrandLogo from '../../components/ui/BrandLogo';
import { Mail, Eye, EyeOff, ShieldCheck, KeyRound, ArrowLeft, CheckCircle2, RefreshCw } from 'lucide-react';

const loginSchema = z.object({
  emailOrPhone: z.string().min(1, 'E-poçt, istifadəçi adı və ya telefon daxil edilməlidir'),
  password: z.string().min(6, 'Şifrə ən azı 6 simvol olmalıdır'),
});

type LoginFormValues = z.infer<typeof loginSchema>;
type AuthView = 'login' | 'mfa' | 'forgot' | 'reset' | 'verify-otp';

export const Login: React.FC = () => {
  const { login, completeMfaLogin } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [view, setView] = useState<AuthView>('login');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // MFA challenge state
  const [mfaChallengeToken, setMfaChallengeToken] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [pendingCreds, setPendingCreds] = useState<LoginFormValues | null>(null);

  // Forgot / Reset password via accounts.uyol.app (6-digit OTP to primaryEmail)
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [resetEmail, setResetEmail] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');

  // Registration OTP verification (for ERP_ADMIN / UYOL_ADMIN / ERP_BUSINESS_ADMIN / ERP_USER)
  const [otpEmail, setOtpEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [resendingOtp, setResendingOtp] = useState(false);
  const [pendingOtpPrompt, setPendingOtpPrompt] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      emailOrPhone: '',
      password: '',
    },
  });

  const onSubmit = async (values: LoginFormValues) => {
    setIsSubmitting(true);
    setPendingOtpPrompt(null);
    try {
      const result = await login(values);
      if (result.mfaRequired && result.mfaChallengeToken) {
        setMfaChallengeToken(result.mfaChallengeToken);
        setPendingCreds(values);
        setMfaCode('');
        setView('mfa');
        toast('info', 'İki mərhələli doğrulama (2FA) kodu tələb olunur');
        return;
      }
      toast('success', 'Uğurla daxil oldunuz');
      navigate('/dashboard');
    } catch (error: any) {
      const apiMessage =
        error.response?.data?.message ||
        error.response?.data?.detail ||
        'Giriş uğursuz oldu. Məlumatları yoxlayın.';
      const lower = String(apiMessage).toLowerCase();
      if (
        error.response?.status === 403 &&
        (lower.includes('otp') || lower.includes('təsdiqlənməyib') || lower.includes('not verified'))
      ) {
        const candidateEmail = values.emailOrPhone.includes('@') ? values.emailOrPhone.trim().toLowerCase() : '';
        if (candidateEmail) setOtpEmail(candidateEmail);
        setPendingOtpPrompt(apiMessage);
      }
      toast('error', apiMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaCode.trim()) {
      toast('error', '6 rəqəmli TOTP və ya ehtiyat kodu daxil edin');
      return;
    }
    setIsSubmitting(true);
    try {
      await completeMfaLogin({
        mfaChallengeToken,
        code: mfaCode.trim(),
        identifier: pendingCreds?.emailOrPhone,
        password: pendingCreds?.password,
      });
      toast('success', '2FA doğrulandı, uğurla daxil oldunuz');
      navigate('/dashboard');
    } catch (error: any) {
      toast('error', extractAccountsError(error, 'Doğrulama kodu yanlışdır'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotIdentifier.trim()) {
      toast('error', 'E-poçt, istifadəçi adı və ya telefon nömrəsini daxil edin');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await accountsApi.forgotPassword(forgotIdentifier.trim());
      if (res.delivery && !res.delivery.sent) {
        const fb = formatDeliveryFeedback(res.delivery, res.targetEmail, 'Şifrə bərpa OTP kodu göndərildi');
        toast('error', fb.message);
      } else {
        toast(
          'success',
          res.targetEmail
            ? `6 rəqəmli şifrə bərpa OTP kodu ${res.targetEmail} ünvanına göndərildi`
            : res.message || 'Şifrə bərpa OTP kodu əsas e-poçt ünvanına göndərildi',
        );
      }
      if (res.targetEmail) {
        setResetEmail(res.targetEmail);
      } else if (forgotIdentifier.includes('@')) {
        setResetEmail(forgotIdentifier.trim().toLowerCase());
      }
      const devCode = res.devOtp || res.devResetToken || res.devToken;
      if (devCode) {
        setResetOtp(devCode);
      }
      setView('reset');
    } catch (error) {
      toast('error', extractAccountsError(error, 'Sorğu göndərilmədi'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetOtp.trim() || resetNewPassword.length < 8) {
      toast('error', '6 rəqəmli OTP kodu və minimum 8 simvollu yeni şifrə daxil edin');
      return;
    }
    setIsSubmitting(true);
    try {
      await accountsApi.resetPasswordConfirm({
        email: resetEmail.trim().toLowerCase() || undefined,
        otp: resetOtp.trim(),
        newPassword: resetNewPassword,
      });
      toast('success', 'Şifrəniz yeniləndi! Yeni şifrə ilə daxil ola bilərsiniz.');
      setResetOtp('');
      setResetNewPassword('');
      setView('login');
    } catch (error) {
      toast('error', extractAccountsError(error, 'Şifrə yenilənmədi'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyRegistrationOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpEmail.trim() || !otpCode.trim()) {
      toast('error', 'Əsas e-poçt ünvanını və 6 rəqəmli OTP kodunu daxil edin');
      return;
    }
    setIsSubmitting(true);
    try {
      await accountsApi.verifyRegistrationOtp(otpEmail.trim().toLowerCase(), otpCode.trim());
      toast('success', 'Hesabınız OTP ilə aktivləşdirildi! İndi daxil ola bilərsiniz.');
      setOtpCode('');
      setPendingOtpPrompt(null);
      setView('login');
    } catch (error) {
      toast('error', extractAccountsError(error, 'OTP kodu yanlışdır və ya vaxtı bitib'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendRegistrationOtp = async () => {
    if (!otpEmail.trim()) {
      toast('error', 'OTP yenidən göndərmək üçün əsas e-poçt (primaryEmail) daxil edin');
      return;
    }
    setResendingOtp(true);
    try {
      const res = await accountsApi.resendRegistrationOtp(otpEmail.trim().toLowerCase());
      if (res.devOtp) setOtpCode(res.devOtp);
      const fb = formatDeliveryFeedback(
        res.delivery,
        res.targetEmail,
        'Yeni 6 rəqəmli qeydiyyat OTP kodu göndərildi',
      );
      toast(fb.ok ? 'success' : 'error', fb.message);
    } catch (error) {
      toast('error', extractAccountsError(error, 'OTP yenidən göndərilmədi'));
    } finally {
      setResendingOtp(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F2F2F7] dark:bg-[#1E1E1E] px-4 py-10 transition-colors duration-200">
      <div className="w-full max-w-md space-y-4">
        {/* Brand Book Dark Splash Header Panel */}
        <div className="bg-[#1E1E1E] border border-[#333333] rounded-2xl p-7 text-left">
          <div className="flex items-center justify-between gap-2">
            <BrandLogo variant="dark" size="lg" showBadge={false} />
            <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-[#DDF32C] text-[#1E1E1E]">
              accounts.uyol.app
            </span>
          </div>
          <div className="h-[3px] w-12 rounded-full bg-[#DDF32C] mt-4 mb-5" />
          <h1 className="text-[28px] leading-[34px] font-normal tracking-tight text-white">
            {view === 'mfa'
              ? '2FA Doğrulama'
              : view === 'verify-otp'
                ? 'Hesabın OTP Təsdiqi'
                : view === 'forgot' || view === 'reset'
                  ? 'Şifrənin Bərpası'
                  : 'Xoş gəldiniz!'}
          </h1>
          <p className="text-sm text-[#B5B5B5] mt-1.5">
            {view === 'mfa'
              ? 'Authenticator tətbiqindəki 6 rəqəmli kodu və ya ehtiyat kodu daxil edin'
              : view === 'verify-otp'
                ? 'Əsas e-poçt (primaryEmail) ünvanına göndərilən 6 rəqəmli OTP kodu ilə hesabınızı aktivləşdirin'
                : 'Vahid U-Yol Hesab Sistemi (accounts.uyol.app) · Admin Panel'}
          </p>
        </div>

        <Card className="p-7">
          {view === 'login' && (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div className="relative">
                <Input
                  label="E-poçt, istifadəçi adı və ya telefon"
                  type="text"
                  placeholder="admin@uyol.app"
                  error={errors.emailOrPhone?.message}
                  {...register('emailOrPhone')}
                  id="emailOrPhone"
                  className="pr-10"
                />
                <span className="pointer-events-none absolute right-3.5 top-[34px] text-[#8C8C8C]">
                  <Mail className="h-4 w-4" />
                </span>
              </div>

              <div className="relative">
                <Input
                  label="Şifrə"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="••••••••"
                  error={errors.password?.message}
                  {...register('password')}
                  id="password"
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Şifrəni gizlədin' : 'Şifrəni göstərin'}
                  className="absolute right-3.5 top-[34px] text-[#8C8C8C] hover:text-[#333333] dark:hover:text-[#F2F2F2] focus:outline-none"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>

              {pendingOtpPrompt && (
                <div className="p-3 rounded-[10px] bg-amber-500/10 border border-amber-500/30 text-xs space-y-2">
                  <p className="text-amber-700 dark:text-amber-300 font-medium">{pendingOtpPrompt}</p>
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    className="w-full"
                    onClick={() => setView('verify-otp')}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                    6 rəqəmli OTP ilə aktivləşdir
                  </Button>
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setView('verify-otp')}
                  className="text-xs font-medium text-[#666666] hover:text-[#333333] dark:text-[#B5B5B5] dark:hover:text-[#DDF32C]"
                >
                  Yeni hesabın OTP təsdiqi
                </button>
                <button
                  type="button"
                  onClick={() => setView('forgot')}
                  className="text-xs font-medium text-[#666666] hover:text-[#333333] dark:text-[#B5B5B5] dark:hover:text-[#DDF32C]"
                >
                  Şifrəni unutmusunuz?
                </button>
              </div>

              <Button type="submit" size="lg" className="w-full" isLoading={isSubmitting}>
                Daxil olun
              </Button>
            </form>
          )}

          {view === 'mfa' && (
            <form onSubmit={handleMfaSubmit} className="space-y-4">
              <div className="flex items-center gap-2.5 p-3 rounded-[10px] bg-[#F2F2F7] dark:bg-[#1E1E1E] text-xs text-[#3A3A3A] dark:text-[#CCCCCC]">
                <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>Hesabınız 2FA ilə qorunur. Təsdiq kodunu daxil edərək girişi tamamlayın.</span>
              </div>

              <Input
                label="6 rəqəmli TOTP və ya Ehtiyat kod"
                placeholder="123456"
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                autoFocus
                required
              />

              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  className="flex-1"
                  onClick={() => {
                    setView('login');
                    setMfaChallengeToken('');
                  }}
                >
                  <ArrowLeft className="h-4 w-4 mr-1" />
                  Geri
                </Button>
                <Button type="submit" variant="primary" className="flex-1" isLoading={isSubmitting}>
                  Təsdiqlə
                </Button>
              </div>
            </form>
          )}

          {view === 'forgot' && (
            <form onSubmit={handleForgotSubmit} className="space-y-4">
              <p className="text-xs text-[#666666] dark:text-[#B5B5B5] leading-relaxed">
                Hesabın <strong>əsas e-poçt (`primaryEmail`)</strong> ünvanına 6 rəqəmli şifrə bərpa OTP kodu göndəriləcək.
              </p>
              <Input
                label="E-poçt, istifadəçi adı və ya telefon"
                placeholder="admin@uyol.app"
                value={forgotIdentifier}
                onChange={(e) => setForgotIdentifier(e.target.value)}
                required
              />
              <div className="flex gap-2">
                <Button type="button" variant="secondary" className="flex-1" onClick={() => setView('login')}>
                  <ArrowLeft className="h-4 w-4 mr-1" />
                  Girişə qayıt
                </Button>
                <Button type="submit" variant="primary" className="flex-1" isLoading={isSubmitting}>
                  <KeyRound className="h-4 w-4 mr-1" />
                  OTP Göndər
                </Button>
              </div>
              <button
                type="button"
                onClick={() => setView('reset')}
                className="w-full text-center text-xs text-[#666666] hover:underline"
              >
                Artıq 6 rəqəmli OTP kodunuz var? Şifrəni yeniləyin
              </button>
            </form>
          )}

          {view === 'reset' && (
            <form onSubmit={handleResetSubmit} className="space-y-4">
              <Input
                label="Əsas e-poçt (primaryEmail — istəyə bağlı)"
                type="email"
                placeholder="primary@uyol.app"
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
              />
              <Input
                label="6 rəqəmli OTP kodu"
                placeholder="654321"
                value={resetOtp}
                onChange={(e) => setResetOtp(e.target.value)}
                required
              />
              <Input
                label="Yeni şifrə (min. 8 simvol, böyük/kiçik hərf + rəqəm)"
                type="password"
                placeholder="••••••••"
                value={resetNewPassword}
                onChange={(e) => setResetNewPassword(e.target.value)}
                required
              />
              <div className="flex gap-2">
                <Button type="button" variant="secondary" className="flex-1" onClick={() => setView('login')}>
                  <ArrowLeft className="h-4 w-4 mr-1" />
                  Geri
                </Button>
                <Button type="submit" variant="primary" className="flex-1" isLoading={isSubmitting}>
                  Şifrəni Yenilə
                </Button>
              </div>
            </form>
          )}

          {view === 'verify-otp' && (
            <form onSubmit={handleVerifyRegistrationOtp} className="space-y-4">
              <div className="p-3 rounded-[10px] bg-[#F2F2F7] dark:bg-[#1E1E1E] text-xs text-[#3A3A3A] dark:text-[#CCCCCC] leading-relaxed">
                <code>UYOL_ADMIN</code>, <code>ERP_ADMIN</code>, <code>ERP_BUSINESS_ADMIN</code> və <code>ERP_USER</code> hesabları yaradıldıqdan sonra əsas e-poçta göndərilən 6 rəqəmli OTP ilə aktivləşdirilir.
              </div>
              <Input
                label="Əsas e-poçt (primaryEmail) *"
                type="email"
                placeholder="primary@uyol.app"
                value={otpEmail}
                onChange={(e) => setOtpEmail(e.target.value)}
                required
              />
              <Input
                label="6 rəqəmli Qeydiyyat OTP kodu *"
                placeholder="482910"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                required
              />
              <div className="flex gap-2">
                <Button type="button" variant="secondary" className="flex-1" onClick={() => setView('login')}>
                  <ArrowLeft className="h-4 w-4 mr-1" />
                  Girişə qayıt
                </Button>
                <Button type="submit" variant="primary" className="flex-1" isLoading={isSubmitting}>
                  <CheckCircle2 className="h-4 w-4 mr-1" />
                  Aktivləşdir
                </Button>
              </div>
              <button
                type="button"
                disabled={resendingOtp}
                onClick={handleResendRegistrationOtp}
                className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-medium text-[#666666] hover:text-[#333333] dark:text-[#B5B5B5] dark:hover:text-[#DDF32C]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${resendingOtp ? 'animate-spin' : ''}`} />
                OTP kodunu yenidən göndər
              </button>
            </form>
          )}
        </Card>

        <p className="text-center text-xs text-[#666666] dark:text-[#8C8C8C]">
          U-Yol · U-Send · Mərkəzi Hesab İdarəetməsi (accounts.uyol.app)
        </p>
      </div>
    </div>
  );
};

export default Login;

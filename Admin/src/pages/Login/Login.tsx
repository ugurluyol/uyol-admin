import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import BrandLogo from '../../components/ui/BrandLogo';
import { Mail, Eye, EyeOff } from 'lucide-react';

const loginSchema = z.object({
  emailOrPhone: z.string().min(1, 'E-poçt və ya telefon nömrəsi daxil edilməlidir'),
  password: z.string().min(6, 'Şifrə ən azı 6 simvol olmalıdır'),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export const Login: React.FC = () => {
  const { login } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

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
    try {
      await login(values);
      toast('success', 'Uğurla daxil oldunuz');
      navigate('/dashboard');
    } catch (error: any) {
      console.error('Login error details:', error);
      const apiMessage =
        error.response?.data?.message ||
        error.response?.data?.detail ||
        'Giriş uğursuz oldu. Məlumatları yoxlayın.';
      toast('error', apiMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F2F2F7] dark:bg-[#1E1E1E] px-4 py-10 transition-colors duration-200">
      <div className="w-full max-w-md space-y-4">
        {/* Brand Book Dark Splash Header Panel (#1E1E1E + Lime «U» / White «YOL» + Lime accent bar) */}
        <div className="bg-[#1E1E1E] border border-[#333333] rounded-2xl p-7 text-left">
          <BrandLogo variant="dark" size="lg" showBadge={false} />
          <div className="h-[3px] w-12 rounded-full bg-[#DDF32C] mt-4 mb-5" />
          <h1 className="text-[28px] leading-[34px] font-normal tracking-tight text-white">
            Xoş gəldiniz!
          </h1>
          <p className="text-sm text-[#B5B5B5] mt-1.5">
            Şəhərlərarası sərnişin və bağlama daşıma platforması · Admin Panel
          </p>
        </div>

        {/* Brand Book Card (#FCFCFC / #262626, #E6E6E6 border) */}
        <Card className="p-7">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="relative">
              <Input
                label="E-poçt (@uyol.app) və ya telefon"
                type="text"
                placeholder="admin@uyol.app və ya +994XXXXXXXXX"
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
                placeholder="••••••"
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

            <Button
              type="submit"
              size="lg"
              className="w-full mt-2"
              isLoading={isSubmitting}
            >
              Daxil olun
            </Button>
          </form>
        </Card>

        <p className="text-center text-xs text-[#666666] dark:text-[#8C8C8C]">
          U-Yol · U-Send · İdarəetmə sistemi
        </p>
      </div>
    </div>
  );
};

export default Login;

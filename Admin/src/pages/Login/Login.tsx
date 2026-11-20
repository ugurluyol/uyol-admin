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
import { Lock, Mail, Eye, EyeOff } from 'lucide-react';

const loginSchema = z.object({
  emailOrPhone: z.string().min(1, 'Email və ya telefon nömrəsi daxil edilməlidir'),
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
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-4 transition-colors duration-250 relative overflow-hidden">
      {/* Decorative gradient glowing circles */}
      <div className="absolute top-[-20%] left-[-20%] w-[60%] h-[60%] rounded-full bg-brand-500/10 blur-[120px] dark:bg-brand-500/5 pointer-events-none" />
      <div className="absolute bottom-[-20%] right-[-20%] w-[60%] h-[60%] rounded-full bg-brand-650/10 blur-[120px] dark:bg-brand-600/5 pointer-events-none" />

      <div className="w-full max-w-md relative z-10">
        {/* Brand Header */}
        <div className="text-center mb-8">
          <img src="/favicon.svg" alt="UYOL Logo" className="h-16 w-16 mx-auto object-contain rounded-2xl mb-4 shadow-lg shadow-brand-500/10" />
          <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50">
            UYOL Admin
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            UYOL layihəsinin idarəetmə panelinə daxil olun
          </p>
        </div>

        {/* Card containing login form */}
        <Card className="p-8 border shadow-lg border-slate-200/50 dark:border-slate-800/80">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            <div className="relative">
              <Input
                label="E-poçt (@uyol.app) və ya Telefon"
                type="text"
                placeholder="admin@uyol.app və ya +994XXXXXXXXX"
                error={errors.emailOrPhone?.message}
                {...register('emailOrPhone')}
                id="emailOrPhone"
              />
              <span className="absolute right-3.5 top-[38px] text-slate-400">
                <Mail className="h-4.5 w-4.5" />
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
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3.5 top-[38px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-250 focus:outline-none"
              >
                {showPassword ? <EyeOff className="h-4.5 w-4.5" /> : <Eye className="h-4.5 w-4.5" />}
              </button>
            </div>

            <Button
              type="submit"
              className="w-full mt-4"
              isLoading={isSubmitting}
            >
              Daxil ol
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
};
export default Login;

import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, KeyRound, ArrowLeft } from 'lucide-react';
import { accountsApi, extractAccountsError } from '../../api/accounts.api';
import { useToast } from '../../components/ui/Toast';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import BrandLogo from '../../components/ui/BrandLogo';

export const AcceptInvite: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [token, setToken] = useState(() => searchParams.get('token') || '');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [username, setUsername] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token.trim() || password.length < 8) {
      toast('error', 'Dəvət tokeni və minimum 8 simvollu güclü şifrə daxil edin');
      return;
    }
    setSubmitting(true);
    try {
      await accountsApi.acceptInvite({
        token: token.trim(),
        password,
        username: username.trim() || undefined,
        firstName: firstName.trim() || undefined,
        lastName: lastName.trim() || undefined,
        phoneNumber: phoneNumber.trim() || undefined,
      });
      setCompleted(true);
      toast('success', 'Hesabınız aktivləşdirildi! İndi daxil ola bilərsiniz.');
    } catch (err) {
      toast('error', extractAccountsError(err, 'Dəvət qəbul edilmədi'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F2F2F7] dark:bg-[#1E1E1E] px-4 py-10">
      <div className="w-full max-w-md space-y-4">
        <div className="bg-[#1E1E1E] border border-[#333333] rounded-2xl p-7 text-left">
          <div className="flex items-center justify-between gap-2">
            <BrandLogo variant="dark" size="lg" showBadge={false} />
            <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-[#DDF32C] text-[#1E1E1E]">
              accounts.uyol.app
            </span>
          </div>
          <div className="h-[3px] w-12 rounded-full bg-[#DDF32C] mt-4 mb-4" />
          <h1 className="text-2xl font-medium text-white">Hesab Dəvətini Qəbul Et</h1>
          <p className="text-xs sm:text-sm text-[#B5B5B5] mt-1">
            Şifrənizi təyin edərək vahid U-Yol hesabınızı aktivləşdirin.
          </p>
        </div>

        <Card className="p-7">
          {completed ? (
            <div className="text-center space-y-4 py-4">
              <CheckCircle2 className="h-12 w-12 text-emerald-600 mx-auto" />
              <h2 className="text-lg font-semibold text-[#333333] dark:text-[#F2F2F2]">
                Hesabınız Hazırdır!
              </h2>
              <p className="text-sm text-[#666666] dark:text-[#B5B5B5]">
                Yeni şifrənizlə UYOL Admin Panelə daxil ola bilərsiniz.
              </p>
              <Button variant="primary" className="w-full" onClick={() => navigate('/login')}>
                Giriş Səhifəsinə Keç
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <Input
                label="Dəvət Tokeni *"
                placeholder="uyinv_..."
                value={token}
                onChange={(e) => setToken(e.target.value)}
                required
              />
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Ad"
                  placeholder="Adınız"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                />
                <Input
                  label="Soyad"
                  placeholder="Soyadınız"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                />
              </div>
              <Input
                label="İstifadəçi adı (istəyə bağlı)"
                placeholder="məs: kamran.aliyev"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
              <Input
                label="Telefon (istəyə bağlı)"
                placeholder="+994501234567"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
              />
              <Input
                label="Yeni Şifrə * (min. 8 simvol, böyük/kiçik hərf + rəqəm)"
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <div className="flex gap-2 pt-2">
                <Button type="button" variant="secondary" className="flex-1" onClick={() => navigate('/login')}>
                  <ArrowLeft className="h-4 w-4 mr-1" />
                  Giriş
                </Button>
                <Button type="submit" variant="primary" className="flex-1" isLoading={submitting}>
                  <KeyRound className="h-4 w-4 mr-1" />
                  Aktivləşdir
                </Button>
              </div>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
};

export default AcceptInvite;

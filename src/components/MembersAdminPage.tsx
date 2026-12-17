import React, { useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Mail,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserX,
  XCircle,
} from 'lucide-react';
import type { AccessRequest, Apartment, MemberRecord } from '../types/app';

interface MembersAdminPageProps {
  apartments: Apartment[];
  requests: AccessRequest[];
  members: MemberRecord[];
  hasAdminPassword: boolean;
  onSaveAdminPassword: (password: string) => Promise<void>;
  onDisableAdminPassword: () => Promise<void>;
  onApproveRequest: (req: AccessRequest) => Promise<void>;
  onRejectRequest: (req: AccessRequest) => Promise<void>;
  onDeleteRequest: (req: AccessRequest) => Promise<void>;
  onUpdateMember: (
    member: MemberRecord,
    updates: Partial<Pick<MemberRecord, 'apartmentId' | 'status'>>
  ) => Promise<void>;
}

export const MembersAdminPage: React.FC<MembersAdminPageProps> = ({
  apartments,
  requests,
  members,
  hasAdminPassword,
  onSaveAdminPassword,
  onDisableAdminPassword,
  onApproveRequest,
  onRejectRequest,
  onDeleteRequest,
  onUpdateMember,
}) => {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwMessage, setPwMessage] = useState<string | null>(null);
  const [pwSaving, setPwSaving] = useState(false);

  const pending = requests.filter((r) => r.status === 'pending');
  const history = requests.filter((r) => r.status !== 'pending');

  const getAptName = (id: string) =>
    apartments.find((a) => a.id === id)?.name || id;

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMessage(null);
    if (newPassword.trim().length < 4) {
      setPwMessage('Parola en az 4 karakter olmalıdır.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwMessage('Girilen parolalar eşleşmiyor.');
      return;
    }
    setPwSaving(true);
    try {
      await onSaveAdminPassword(newPassword);
      setNewPassword('');
      setConfirmPassword('');
      setPwMessage('Admin parolanız başarıyla kaydedildi.');
    } finally {
      setPwSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
        <p className="text-xs text-slate-500">Yönetici Paneli</p>
        <h1 className="text-lg font-bold text-slate-900">
          Üye Giriş Talepleri, Onay ve Admin Güvenliği
        </h1>
        <p className="text-xs text-slate-600 mt-1">
          Yeni üye başvuruları burada anlık görünür. Onayladığınız üyeler tüm Nebenkosten tablolarını ve çöp takvimini görüntüleyip yazdırabilir (Drucken), ancak verileri değiştiremez.
        </p>
      </div>

      {/* Admin Password Configuration */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-slate-700" />
            <h2 className="text-sm font-bold text-slate-900">
              Admin Özel Parola Kilidi (Sadece Admin İçin)
            </h2>
          </div>
          <span className="text-xs text-slate-600">
            {hasAdminPassword ? 'Parola Kilidi Aktif' : 'Henüz Ayarlanmadı'}
          </span>
        </div>

        <form
          onSubmit={handlePasswordSubmit}
          className="p-5 flex flex-wrap items-end gap-3"
        >
          <label className="space-y-1 text-xs flex-1 min-w-[180px]">
            <span className="font-medium text-slate-600">
              {hasAdminPassword ? 'Yeni Admin Parolası' : 'Admin Parolası Belirle'}
            </span>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="En az 4 karakter"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </label>

          <label className="space-y-1 text-xs flex-1 min-w-[180px]">
            <span className="font-medium text-slate-600">Parolayı Doğrula</span>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Tekrar girin"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </label>

          <button
            type="submit"
            disabled={pwSaving}
            className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
          >
            {pwSaving ? 'Kaydediliyor...' : 'Parolayı Kaydet'}
          </button>

          {hasAdminPassword && (
            <button
              type="button"
              onClick={onDisableAdminPassword}
              className="px-3 py-2 text-xs font-medium text-rose-700 border border-rose-200 rounded-lg hover:bg-rose-50"
            >
              Parolayı Kaldır
            </button>
          )}
        </form>
        {pwMessage && (
          <div className="px-5 pb-4 text-xs font-medium text-emerald-700">
            {pwMessage}
          </div>
        )}
      </section>

      {/* Pending Requests */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-amber-600" />
            <h2 className="text-sm font-bold text-slate-900">
              Bekleyen Giriş Talepleri ({pending.length})
            </h2>
          </div>
        </div>

        {pending.length === 0 ? (
          <div className="p-6 text-sm text-slate-500">
            Şu anda bekleyen yeni üyelik talebi bulunmuyor.
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {pending.map((req) => (
              <div
                key={req.uid}
                className="p-5 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="text-sm font-bold text-slate-900">
                    {req.displayName} ·{' '}
                    <span className="font-normal text-slate-600">{req.email}</span>
                  </div>
                  <div className="text-xs text-slate-600">
                    Talep Edilen Daire: <strong>{getAptName(req.apartmentId)}</strong>
                  </div>
                  {req.note && (
                    <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 mt-1">
                      Mesaj: &ldquo;{req.note}&rdquo;
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onDeleteRequest(req)}
                    className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                    title="Talebi Sil"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRejectRequest(req)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-rose-300 text-rose-700 rounded-lg hover:bg-rose-50"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Reddet
                  </button>
                  <button
                    type="button"
                    onClick={() => onApproveRequest(req)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-emerald-600 text-white rounded-lg hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Onayla ve Erişim Ver
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Approved Members */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-emerald-600" />
          <h2 className="text-sm font-bold text-slate-900">
            Kayıtlı Üyeler ({members.length})
          </h2>
        </div>

        {members.length === 0 ? (
          <div className="p-6 text-sm text-slate-500">
            Henüz onaylanmış üye yok.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
                  <th className="text-left font-semibold px-4 py-2.5">Ad Soyad</th>
                  <th className="text-left font-semibold px-4 py-2.5">E-Posta</th>
                  <th className="text-left font-semibold px-4 py-2.5">Daire</th>
                  <th className="text-left font-semibold px-4 py-2.5">Durum</th>
                  <th className="text-right font-semibold px-4 py-2.5">İşlem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {members.map((m) => (
                  <tr key={m.uid}>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {m.displayName}
                    </td>
                    <td className="px-4 py-3 text-slate-600 text-xs">{m.email}</td>
                    <td className="px-4 py-3">
                      <select
                        value={m.apartmentId}
                        onChange={(e) =>
                          onUpdateMember(m, { apartmentId: e.target.value })
                        }
                        className="px-2.5 py-1 text-xs border border-slate-300 rounded bg-white"
                      >
                        {apartments.map((apt) => (
                          <option key={apt.id} value={apt.id}>
                            {apt.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {m.status === 'approved' ? (
                        <span className="text-emerald-700 font-semibold">
                          Onaylı (Görüntüleme + Drucken)
                        </span>
                      ) : (
                        <span className="text-rose-700 font-semibold">
                          Erişim Askıda
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {m.status === 'approved' ? (
                        <button
                          type="button"
                          onClick={() => onUpdateMember(m, { status: 'revoked' })}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-rose-700 border border-rose-200 rounded-lg hover:bg-rose-50"
                        >
                          <UserX className="w-3.5 h-3.5" />
                          Erişimi Kaldır
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onUpdateMember(m, { status: 'approved' })}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-emerald-700 border border-emerald-200 rounded-lg hover:bg-emerald-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Yeniden Onayla
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Request History */}
      {history.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-slate-500" />
            <h2 className="text-xs font-semibold text-slate-700">
              İşlem Geçmişi ({history.length})
            </h2>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {history.map((h) => (
              <div
                key={h.uid}
                className="px-5 py-2.5 flex items-center justify-between text-slate-600"
              >
                <span>
                  {h.displayName} ({h.email}) · {getAptName(h.apartmentId)}
                </span>
                <div className="flex items-center gap-3">
                  <span
                    className={
                      h.status === 'approved'
                        ? 'text-emerald-700 font-medium'
                        : 'text-rose-700 font-medium'
                    }
                  >
                    {h.status === 'approved' ? 'Onaylandı' : 'Reddedildi'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onDeleteRequest(h)}
                    className="text-slate-400 hover:text-rose-600"
                    title="Kaydı Sil"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import PageHeader from '../components/PageHeader';
import { authApi, userApi } from '../services/api';
import { phase2ExpenseApi } from './api';
import { isMock } from './mode';
import type { Room, Expense, Balances, SplitStrategy, CreateExpense, Settlement, SettlementRequest } from './types';

const money = (n: number) => Number(n).toLocaleString('vi-VN') + ' đ';
const names: Record<SplitStrategy, string> = { EQUAL: 'Chia đều', CUSTOM: 'Chọn thành viên', METERED: 'Theo chỉ số điện/nước' };
const emptyForm = { title: '', amount: '', category: 'LIVING', payerId: 0, strategy: 'EQUAL' as SplitStrategy, participantIds: [] as number[], oldReading: '', newReading: '', unitPrice: '' };

function isSafeQrSrc(src?: string | null): string {
  if (!src) return '';
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(src)) return src;
  try {
    if (new URL(src).protocol === 'https:') return src;
  } catch { /* invalid URL */ }
  return '';
}

function QRModal({
  transaction: t,
  close,
  onConfirmTransferred,
  busy,
  alreadyPending,
}: {
  transaction: Settlement;
  close: () => void;
  onConfirmTransferred: (t: Settlement) => Promise<void>;
  busy: boolean;
  alreadyPending: boolean;
}) {
  const vietQr = isSafeQrSrc(t.vietQrUrl);
  const customQr = isSafeQrSrc(t.customQrUrl);
  const [mode, setMode] = useState<'vietqr' | 'custom'>(vietQr ? 'vietqr' : 'custom');
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setMode(vietQr ? 'vietqr' : 'custom');
    setBroken(false);
  }, [vietQr, customQr]);

  useEffect(() => {
    const listener = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [close]);

  const activeSrc = mode === 'vietqr' ? vietQr : customQr;

  return (
    <div className="p2-overlay" onClick={close}>
      <section className="card p2-dialog" role="dialog" aria-modal="true" aria-labelledby="qr-title" onClick={e => e.stopPropagation()}>
        <div className="p2-request">
          <h3 id="qr-title">Thanh toán chuyển khoản</h3>
          <button autoFocus type="button" className="btn btn-outline" onClick={close}>Đóng</button>
        </div>
        <p>Người nhận: <strong>{t.toName}</strong>{t.bankAccount ? ` · STK: ${t.bankAccount}` : ''}</p>
        <h2>{money(t.amount)}</h2>
        {!isMock && vietQr && customQr && (
          <div className="p2-actions" style={{ marginBottom: '10px', justifyContent: 'center' }}>
            <button
              type="button"
              className={`btn ${mode === 'vietqr' ? 'btn-primary' : 'btn-outline'}`}
              style={{ fontSize: '12px', padding: '4px 10px' }}
              onClick={() => { setMode('vietqr'); setBroken(false); }}
            >
              VietQR động (tự điền tiền)
            </button>
            <button
              type="button"
              className={`btn ${mode === 'custom' ? 'btn-primary' : 'btn-outline'}`}
              style={{ fontSize: '12px', padding: '4px 10px' }}
              onClick={() => { setMode('custom'); setBroken(false); }}
            >
              Ảnh QR cá nhân
            </button>
          </div>
        )}
        {isMock ? (
          <>
            <img className="p2-qr" src="/phase2-demo-qr.svg" alt="Mã QR demo không dùng để thanh toán" />
            <div className="p2-banner">QR DEMO — chỉ chứa văn bản, không chuyển tiền.</div>
          </>
        ) : activeSrc && !broken ? (
          <img
            className="p2-qr"
            src={activeSrc}
            alt={mode === 'vietqr' ? 'VietQR do Backend cung cấp' : 'Ảnh QR cá nhân người nhận tải lên'}
            onError={() => setBroken(true)}
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="alert error">
            Người nhận ({t.toName}) chưa cập nhật tài khoản ngân hàng hoặc ảnh QR trong Hồ sơ cá nhân (hoặc ảnh không tải được).
          </div>
        )}
        <p className="muted">Quét mã và chuyển khoản trên ứng dụng ngân hàng, sau đó bấm xác nhận bên dưới để gửi thông báo cho người nhận đối soát.</p>
        {!isMock && (
          <div className="p2-actions" style={{ marginTop: '12px' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || alreadyPending}
              onClick={() => void onConfirmTransferred(t)}
            >
              {alreadyPending ? '⏳ Đang chờ người nhận xác nhận' : busy ? 'Đang gửi...' : '✅ Tôi đã chuyển khoản'}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

export default function Phase2ExpensesPage() {
  const current = authApi.getUser();
  const currentId = current?.id;
  const [room, setRoom] = useState<Room | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [balances, setBalances] = useState<Balances | null>(null);
  const [settlements, setSettlements] = useState<SettlementRequest[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [qr, setQr] = useState<Settlement | null>(null);
  const [hasPaymentQr, setHasPaymentQr] = useState<boolean | null>(null);

  async function refresh(r: Room) {
    const [e, b, s] = await Promise.all([
      phase2ExpenseApi.list(r),
      phase2ExpenseApi.balances(r),
      phase2ExpenseApi.settlements(r).catch(() => [] as SettlementRequest[]),
    ]);
    setExpenses(e);
    setBalances(b);
    setSettlements(s);
  }

  async function load() {
    setLoading(true);
    setError('');
    setBalances(null);
    setExpenses([]);
    setSettlements([]);
    try {
      const [r, meRes] = await Promise.all([
        phase2ExpenseApi.room(),
        isMock ? Promise.resolve(null) : userApi.getMe().catch(() => null),
      ]);
      if (meRes?.success && meRes.data?.payment) {
        const pay = meRes.data.payment;
        setHasPaymentQr(Boolean((pay.bankBin && pay.bankAccount) || pay.qrImageUrl));
      }
      setRoom(r);
      if (r) {
        setForm({
          ...emptyForm,
          payerId: r.members.find(m => m.userId === currentId)?.userId ?? r.members[0]?.userId ?? 0,
          participantIds: r.members.map(m => m.userId),
        });
        await refresh(r);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  const meter = { oldReading: Number(form.oldReading), newReading: Number(form.newReading), unitPrice: Number(form.unitPrice) };
  const meterValid = [form.oldReading, form.newReading, form.unitPrice].every(x => x.trim() !== '') && Object.values(meter).every(Number.isFinite) && meter.oldReading >= 0 && meter.newReading > meter.oldReading && meter.unitPrice > 0;
  const amt = form.strategy === 'METERED' ? Math.round((meter.newReading - meter.oldReading) * meter.unitPrice) : Number(form.amount);
  const ready = isMock || Array.isArray(balances?.settlementTransactions);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!room || saving || !ready) return;
    setError('');
    setMessage('');
    if (!form.title.trim() || !Number.isSafeInteger(amt) || amt <= 0 || !room.members.some(m => m.userId === form.payerId) || (form.strategy === 'CUSTOM' && !form.participantIds.length) || (form.strategy === 'METERED' && (!meterValid || !['ELECTRICITY', 'WATER'].includes(form.category)))) {
      setError('Kiểm tra tên, số tiền nguyên dương, người trả, thành viên hoặc chỉ số/loại điện nước.');
      return;
    }
    const payload: CreateExpense = {
      title: form.title.trim(),
      amount: amt,
      category: form.category,
      payerId: form.payerId,
      splitStrategy: form.strategy,
      ...(form.strategy === 'CUSTOM' ? { participantIds: form.participantIds } : {}),
      ...(form.strategy === 'METERED' ? { meterDetails: meter } : {}),
    };
    setSaving(true);
    try {
      await phase2ExpenseApi.create(room, payload);
      setMessage(isMock ? 'Đã lưu hóa đơn demo.' : 'Đã tạo hóa đơn.');
      setForm(f => ({ ...f, title: '', amount: '', oldReading: '', newReading: '', unitPrice: '' }));
      try {
        await refresh(room);
      } catch (err) {
        setError('Đã tạo hóa đơn nhưng chưa tải lại được công nợ. Không gửi lại hóa đơn; hãy tải lại trang. ' + String(err));
        setBalances(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteExpense(exp: Expense) {
    if (!room || saving || isMock) return;
    if (!window.confirm(`Bạn có chắc muốn xóa khoản chi "${exp.title}" (${money(exp.amount)}) không?`)) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await phase2ExpenseApi.remove(room, exp.id);
      setMessage(`Đã xóa khoản chi "${exp.title}".`);
      await refresh(room);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleRequestSettlement(t: Settlement) {
    if (!room || saving) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await phase2ExpenseApi.requestSettlement(room, { toUserId: t.toUserId, amount: t.amount });
      setQr(null);
      setMessage(`Đã báo chuyển khoản ${money(t.amount)} tới ${t.toName}. Đang chờ ${t.toName} xác nhận đã nhận tiền.`);
      await refresh(room);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleRespondSettlement(s: SettlementRequest, action: 'CONFIRM' | 'REJECT') {
    if (!room || saving) return;
    let note: string | undefined;
    if (action === 'REJECT') {
      const reason = window.prompt(`Nhập ghi chú báo chưa nhận tiền cho ${s.fromName} (có thể bỏ trống):`, 'Chưa thấy tiền vào tài khoản, bạn kiểm tra và chuyển lại giúp mình nhé.');
      if (reason === null) return;
      note = reason.trim() || undefined;
    } else {
      if (!window.confirm(`Xác nhận bạn đã nhận đủ ${money(s.amount)} từ ${s.fromName}? Công nợ sẽ được quyết toán ngay.`)) return;
    }
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await phase2ExpenseApi.respondSettlement(room, s.id, action, note);
      setMessage(
        action === 'CONFIRM'
          ? `Đã xác nhận nhận được ${money(s.amount)} từ ${s.fromName}. Công nợ đã được quyết toán!`
          : `Đã báo chưa nhận được tiền và gửi thông báo yêu cầu ${s.fromName} thanh toán lại.`
      );
      await refresh(room);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  const tx = balances?.settlementTransactions;
  const debts = tx?.filter(t => t.fromUserId === currentId) ?? [];
  const credits = tx?.filter(t => t.toUserId === currentId) ?? [];
  const hasPendingTo = (toUserId: number) => settlements.some(s => s.status === 'PENDING' && s.fromUserId === currentId && s.toUserId === toUserId);
  const memberIds = new Set(room?.members.map(m => m.userId) ?? []);
  const visibleSettlements = settlements.filter(s => {
    if (!memberIds.has(s.fromUserId) || !memberIds.has(s.toUserId)) return false;
    if (s.status === 'REJECTED') {
      return Boolean(tx?.some(t => t.fromUserId === s.fromUserId && t.toUserId === s.toUserId && Math.abs(t.amount - s.amount) <= 1));
    }
    return true;
  });

  if (loading) return <div className="card" role="status">Đang tải chi phí...</div>;

  return (
    <>
      <PageHeader title={room ? `Chi phí phòng: ${room.name}` : 'Chi phí phòng'} description="Quản lý hóa đơn, chia tiền, xác nhận thanh toán và công nợ cá nhân." />
      {isMock && <div className="p2-banner">PHASE 2 MOCK — phòng và hóa đơn minh họa; không lưu vào DB, tải lại trang sẽ đặt lại.</div>}
      {error && <div className="alert error" role="alert">{error} <button type="button" className="btn btn-outline" disabled={saving} onClick={() => void load()}>Tải lại</button></div>}
      {message && <div className="alert success" role="status">{message}</div>}

      {!room ? (
        <div className="card">
          <p>{error ? 'Không thể tải thông tin phòng.' : 'Bạn chưa tham gia phòng.'}</p>
          <Link to="/room" className="btn btn-primary">Phòng của tôi</Link>
        </div>
      ) : (
        <>
          <section className="p2-wallet" aria-label="Ví cá nhân">
            <div className="card p2-debt">
              <span>↗ Tôi đang nợ</span>
              <h2>{tx ? money(debts.reduce((s, t) => s + t.amount, 0)) : 'Chưa có dữ liệu'}</h2>
              {debts.map((t, i) => {
                const pending = hasPendingTo(t.toUserId);
                return (
                  <div className="p2-wallet-row" key={i}>
                    <div>
                      <strong>{t.toName}</strong>
                      <p>{money(t.amount)}</p>
                    </div>
                    <button type="button" className="btn btn-outline" onClick={() => setQr(t)}>
                      {pending ? '⏳ Đang chờ xác nhận' : 'Trả nợ qua VietQR'}
                    </button>
                  </div>
                );
              })}
              {tx && !debts.length && <p>Không có khoản cần trả.</p>}
            </div>

            <div className="card p2-credit">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span>↙ Tôi được nhận lại</span>
                {!isMock && (
                  <Link to="/profile#payment-qr" style={{ fontSize: '12px', textDecoration: 'underline' }}>
                    {hasPaymentQr ? '⚙️ Đổi mã QR nhận tiền' : '⚠️ Cài đặt mã QR nhận tiền'}
                  </Link>
                )}
              </div>
              <h2>{tx ? money(credits.reduce((s, t) => s + t.amount, 0)) : 'Chưa có dữ liệu'}</h2>
              {!isMock && hasPaymentQr === false && (
                <p className="muted" style={{ fontSize: '12px', marginTop: 0 }}>
                  Bạn chưa cập nhật STK hoặc ảnh QR cá nhân. Hãy cài đặt trong <Link to="/profile#payment-qr">Hồ sơ</Link> để bạn cùng phòng quét mã trả tiền.
                </p>
              )}
              {credits.map((t, i) => (
                <div className="p2-wallet-row" key={i}>
                  <strong>{t.fromName}</strong>
                  <span>{money(t.amount)}</span>
                </div>
              ))}
              {tx && !credits.length && <p>Không có khoản cần nhận.</p>}
            </div>
          </section>

          {!isMock && visibleSettlements.length > 0 && (
            <section className="card p2-stack" style={{ marginBottom: '16px' }}>
              <h3>Xác nhận thanh toán công nợ ({visibleSettlements.filter(s => s.status === 'PENDING').length} đang chờ)</h3>
              {visibleSettlements.map(s => (
                <div className="p2-wallet-row" key={s.id} style={{ borderTop: '1px solid #e2e8f0', paddingTop: '10px' }}>
                  <div>
                    <strong>{s.fromName} → {s.toName}: {money(s.amount)}</strong>
                    <p className="muted" style={{ margin: '4px 0 0' }}>
                      {s.status === 'PENDING' && '⏳ Đang chờ người nhận xác nhận đã nhận tiền'}
                      {s.status === 'CONFIRMED' && '✅ Người nhận đã xác nhận — Đã quyết toán công nợ'}
                      {s.status === 'REJECTED' && '❌ Người nhận báo chưa nhận được tiền — Yêu cầu thanh toán lại'}
                      {s.note ? ` · Ghi chú: ${s.note}` : ''}
                    </p>
                  </div>
                  {s.status === 'PENDING' && s.toUserId === currentId && (
                    <div className="p2-actions">
                      <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void handleRespondSettlement(s, 'CONFIRM')}>
                        Đã nhận tiền
                      </button>
                      <button type="button" className="btn btn-outline p2-danger" disabled={saving} onClick={() => void handleRespondSettlement(s, 'REJECT')}>
                        Chưa nhận (Yêu cầu trả lại)
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </section>
          )}

          {!ready && <div className="alert error">Backend chưa cung cấp settlementTransactions. Tạm khóa tạo hóa đơn Phase 2 để tránh chia sai tiền trên API Phase 1.</div>}

          <div className="expense-layout p2-expense-layout">
            <form className="card p2-expense-form" onSubmit={submit}>
              <h3>Thêm hóa đơn</h3>
              <label>Tên khoản chi<input required value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="Tiền điện, nước, Internet..." /></label>
              <div className="p2-two">
                <label>Phân loại
                  <select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>
                    {(form.strategy === 'METERED' ? [['ELECTRICITY', 'Tiền điện'], ['WATER', 'Tiền nước']] : [['RENT', 'Tiền thuê phòng'], ['ELECTRICITY', 'Tiền điện'], ['WATER', 'Tiền nước'], ['INTERNET', 'Internet / Wifi'], ['LIVING', 'Sinh hoạt chung']]).map(([v, n]) => <option key={v} value={v}>{n}</option>)}
                  </select>
                </label>
                <label>Người trả trước
                  <select value={form.payerId} onChange={e => setForm({ ...form, payerId: Number(e.target.value) })}>
                    {room.members.map(m => <option key={m.userId} value={m.userId}>{m.fullName}</option>)}
                  </select>
                </label>
              </div>
              <fieldset>
                <legend>Phương thức chia tiền</legend>
                <div className="p2-strategies">
                  {(Object.keys(names) as SplitStrategy[]).map(s => (
                    <label className="check" key={s}>
                      <input type="radio" name="strategy" checked={form.strategy === s} onChange={() => setForm({ ...form, strategy: s, category: s === 'METERED' && !['ELECTRICITY', 'WATER'].includes(form.category) ? 'ELECTRICITY' : form.category })} />
                      {names[s]}
                    </label>
                  ))}
                </div>
              </fieldset>
              {form.strategy === 'METERED' ? (
                <>
                  <div className="p2-two">
                    <label>Chỉ số cũ<input required type="number" min="0" step="any" value={form.oldReading} onChange={e => setForm({ ...form, oldReading: e.target.value })} /></label>
                    <label>Chỉ số mới<input required type="number" min="0" step="any" value={form.newReading} onChange={e => setForm({ ...form, newReading: e.target.value })} /></label>
                  </div>
                  <label>Đơn giá (đ/đơn vị)<input required type="number" min="0.01" step="any" value={form.unitPrice} onChange={e => setForm({ ...form, unitPrice: e.target.value })} /></label>
                  <p className="p2-contact">{meterValid ? `Tiêu thụ: ${meter.newReading - meter.oldReading} · Dự tính: ${money(amt)}` : 'Nhập chỉ số mới lớn hơn chỉ số cũ và đơn giá dương.'}</p>
                </>
              ) : (
                <label>Số tiền (VNĐ)<input required type="number" min="1" step="1" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} /></label>
              )}
              {form.strategy === 'CUSTOM' && (
                <fieldset>
                  <legend>Thành viên chịu khoản chi</legend>
                  {room.members.map(m => (
                    <label className="check" key={m.userId}>
                      <input type="checkbox" checked={form.participantIds.includes(m.userId)} onChange={e => setForm({ ...form, participantIds: e.target.checked ? [...form.participantIds, m.userId] : form.participantIds.filter(id => id !== m.userId) })} />
                      {m.fullName}
                    </label>
                  ))}
                </fieldset>
              )}
              <p className="muted">Kết quả chia tiền chính thức do Backend xử lý.</p>
              <button className="btn btn-primary" disabled={saving || !ready || !room.members.length}>{saving ? 'Đang lưu...' : 'Lưu hóa đơn & tự động chia'}</button>
            </form>

            <section className="card p2-stack">
              <span className="eyebrow">TỔNG CHI PHÍ PHÒNG</span>
              <h2>{balances ? money(balances.totalRoomExpense) : 'Chưa có dữ liệu'}</h2>
              <p className="muted">{room.members.length} thành viên</p>
              <h3>Số dư từng người</h3>
              {balances?.memberBalances.map(b => {
                const paidOwn = Math.max(0, Math.min(b.totalPaid, b.totalOwed));
                return (
                  <div key={b.userId} className="p2-wallet-row">
                    <div>
                      <strong>{b.fullName}</strong>
                      {b.netBalance < 0 ? (
                        paidOwn > 0 ? (
                          <p className="muted">
                            Đã trả {money(paidOwn)} · <span className="p2-danger">-{money(Math.abs(b.netBalance))}</span>
                          </p>
                        ) : (
                          <p className="p2-danger">-{money(Math.abs(b.netBalance))}</p>
                        )
                      ) : (
                        <p className="muted">Đã trả {money(paidOwn)}</p>
                      )}
                    </div>
                    <strong className={b.netBalance < 0 ? 'p2-danger' : 'p2-positive'}>
                      {b.netBalance < 0 ? `-${money(Math.abs(b.netBalance))}` : b.netBalance > 0 ? `Dư ${money(b.netBalance)}` : money(0)}
                    </strong>
                  </div>
                );
              })}
            </section>
          </div>

          <section className="card p2-stack">
            <h3>Khoản chi đã ghi nhận ({expenses.length})</h3>
            {expenses.map(e => (
              <div className="p2-wallet-row" key={e.id}>
                <div>
                  <strong>{e.title}</strong>
                  <p className="muted">
                    {e.payer?.fullName || 'Thành viên'} · {new Date(e.createdAt).toLocaleDateString('vi-VN')} · {e.category === 'SETTLEMENT' ? 'Quyết toán công nợ' : e.category} · {e.splitStrategy ? names[e.splitStrategy] : 'Chưa rõ cách chia'}
                  </p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <strong>{money(e.amount)}</strong>
                  {!isMock && (
                    <button
                      type="button"
                      className="btn btn-outline p2-danger"
                      style={{ padding: '4px 10px', fontSize: '12px' }}
                      disabled={saving}
                      onClick={() => void handleDeleteExpense(e)}
                    >
                      Xóa
                    </button>
                  )}
                </div>
              </div>
            ))}
            {!expenses.length && <p>Chưa có hóa đơn.</p>}
          </section>
        </>
      )}

      {qr && (
        <QRModal
          transaction={qr}
          close={() => setQr(null)}
          onConfirmTransferred={handleRequestSettlement}
          busy={saving}
          alreadyPending={hasPendingTo(qr.toUserId)}
        />
      )}
    </>
  );
}

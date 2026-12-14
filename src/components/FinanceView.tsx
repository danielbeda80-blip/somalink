import React, { useEffect, useState } from 'react';
import { Banknote, FileSpreadsheet, Printer, Receipt } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { FORM_CLASSES, type User } from '../types';

interface FinanceViewProps {
  user: User;
}

interface FinanceSummaryPayload {
  totals: {
    totalCollected: number;
    totalExpenditure: number;
    netBalance: number;
    totalOutstanding: number;
  };
  structures: Array<{
    id: number;
    form_class: string;
    term: string;
    academic_year: number;
    tuition_fee: number;
    lab_fee: number;
    activity_fee: number;
    total_fee: number;
  }>;
  payments: Array<{
    id: number;
    receipt_number: string;
    student_id: number;
    student_name: string;
    admission_no: string;
    form_class: string;
    term: string;
    academic_year: number;
    amount_paid: number;
    payment_method: string;
    reference_code: string;
    payment_date: string;
    notes: string;
  }>;
  expenditures: Array<{
    id: number;
    category: string;
    description: string;
    amount: number;
    expense_date: string;
    voucher_no: string;
    recorded_by_name?: string;
  }>;
  balances: Array<{
    id: number;
    full_name: string;
    admission_no: string;
    form_class: string;
    stream: string;
    expected_fee: number;
    paid_amount: number;
    balance: number;
  }>;
}

export const FinanceView: React.FC<FinanceViewProps> = ({ user }) => {
  const [tab, setTab] = useState<'payments' | 'balances' | 'structures' | 'expenditures'>('payments');
  const [data, setData] = useState<FinanceSummaryPayload | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<FinanceSummaryPayload['payments'][0] | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Payment form
  const [payStudentId, setPayStudentId] = useState('');
  const [payTerm, setPayTerm] = useState('Term 1');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('M-Pesa Paybill');
  const [payRef, setPayRef] = useState('');
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));

  // Fee Structure form
  const [strClass, setStrClass] = useState('Form 2');
  const [strTerm, setStrTerm] = useState('Term 1');
  const [strTuition, setStrTuition] = useState('18000');
  const [strLab, setStrLab] = useState('3500');
  const [strActivity, setStrActivity] = useState('3000');

  // Expenditure form
  const [expCategory, setExpCategory] = useState('Laboratory & Learning Supplies');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expDate, setExpDate] = useState(new Date().toISOString().slice(0, 10));
  const [expVoucher, setExpVoucher] = useState('');

  const loadFinance = async () => {
    setError('');
    try {
      const res = await apiFetch<FinanceSummaryPayload>('/api/finance/summary');
      setData(res);
      if (!payStudentId && res.balances[0]) {
        setPayStudentId(String(res.balances[0].id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load school finance records.');
    }
  };

  useEffect(() => {
    loadFinance();
  }, [user.role]);

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ payment: FinanceSummaryPayload['payments'][0] }>('/api/finance/payments', {
        method: 'POST',
        body: JSON.stringify({
          student_id: Number(payStudentId),
          term: payTerm,
          academic_year: 2027,
          amount_paid: Number(payAmount),
          payment_method: payMethod,
          reference_code: payRef,
          payment_date: payDate,
        }),
      });
      setPayAmount('');
      setPayRef('');
      setNotice(`Payment recorded. Receipt ${res.payment.receipt_number} generated.`);
      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record payment.');
    }
  };

  const handleSaveStructure = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiFetch('/api/finance/structures', {
        method: 'POST',
        body: JSON.stringify({
          form_class: strClass,
          term: strTerm,
          academic_year: 2027,
          tuition_fee: Number(strTuition),
          lab_fee: Number(strLab),
          activity_fee: Number(strActivity),
        }),
      });
      setNotice(`Updated fee structure for ${strClass} (${strTerm}).`);
      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update fee structure.');
    }
  };

  const handleRecordExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiFetch('/api/finance/expenditures', {
        method: 'POST',
        body: JSON.stringify({
          category: expCategory,
          description: expDesc,
          amount: Number(expAmount),
          expense_date: expDate,
          voucher_no: expVoucher,
        }),
      });
      setExpDesc('');
      setExpAmount('');
      setExpVoucher('');
      setNotice('School expenditure logged to accounts ledger.');
      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record expenditure.');
    }
  };

  const kes = (n: number) => `KES ${Number(n || 0).toLocaleString('en-KE')}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            School Finance & Accounts
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Fee structures, student receipts, fee balances, and approved school expenditures. Restricted to Bursar, Principal & Admin.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800">
          {[
            { id: 'payments', label: 'Payments & Receipts', icon: Receipt },
            { id: 'balances', label: 'Student Balances', icon: FileSpreadsheet },
            { id: 'structures', label: 'Fee Structures', icon: Banknote },
            { id: 'expenditures', label: 'Expenditures', icon: Banknote },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as typeof tab)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 ${
                  tab === item.id ? 'bg-white dark:bg-slate-900 text-blue-950 dark:text-white shadow-sm' : ''
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-300">
          {notice}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
            <p className="text-xs text-slate-500">Total Fees Collected</p>
            <p className="font-mono text-xl font-bold text-emerald-700 dark:text-emerald-400 mt-1.5 tabular-nums">
              {kes(data.totals.totalCollected)}
            </p>
          </div>
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
            <p className="text-xs text-slate-500">Total Expenditure</p>
            <p className="font-mono text-xl font-bold text-slate-900 dark:text-white mt-1.5 tabular-nums">
              {kes(data.totals.totalExpenditure)}
            </p>
          </div>
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
            <p className="text-xs text-slate-500">Net Cash Position</p>
            <p className="font-mono text-xl font-bold text-blue-900 dark:text-blue-400 mt-1.5 tabular-nums">
              {kes(data.totals.netBalance)}
            </p>
          </div>
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
            <p className="text-xs text-slate-500">Outstanding Fee Balances</p>
            <p className="font-mono text-xl font-bold text-amber-700 dark:text-amber-400 mt-1.5 tabular-nums">
              {kes(data.totals.totalOutstanding)}
            </p>
          </div>
        </div>
      )}

      {selectedReceipt && (
        <div className="rounded-xl bg-white dark:bg-slate-900 border-2 border-blue-900 p-6 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <p className="text-xs font-semibold text-blue-900 dark:text-blue-400">
                BRIGHTSTAR INTEGRATED SECONDARY SCHOOL — OFFICIAL RECEIPT
              </p>
              <h3 className="font-mono text-lg font-bold">{selectedReceipt.receipt_number}</h3>
            </div>
            <div className="flex items-center gap-2 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-1.5 rounded-lg bg-blue-900 text-white text-xs font-medium flex items-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Receipt</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
              >
                Close
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <p className="text-slate-500">Student</p>
              <p className="font-semibold">{selectedReceipt.student_name}</p>
            </div>
            <div>
              <p className="text-slate-500">Admission / Class</p>
              <p className="font-mono">{selectedReceipt.admission_no} · {selectedReceipt.form_class}</p>
            </div>
            <div>
              <p className="text-slate-500">Amount Paid</p>
              <p className="font-mono font-bold text-emerald-700 dark:text-emerald-400">{kes(selectedReceipt.amount_paid)}</p>
            </div>
            <div>
              <p className="text-slate-500">Method & Date</p>
              <p>{selectedReceipt.payment_method} · {selectedReceipt.payment_date}</p>
            </div>
          </div>
        </div>
      )}

      {tab === 'payments' && data && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleRecordPayment}
            className="lg:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3.5 h-fit"
          >
            <h2 className="font-display text-base font-semibold">Record Fee Payment</h2>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Student</label>
              <select
                value={payStudentId}
                onChange={(e) => setPayStudentId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {data.balances.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.full_name} ({b.admission_no} · Bal: {kes(b.balance)})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Amount (KES)</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Term</label>
                <select
                  value={payTerm}
                  onChange={(e) => setPayTerm(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="Term 1">Term 1</option>
                  <option value="Term 2">Term 2</option>
                  <option value="Term 3">Term 3</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Method</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="M-Pesa Paybill">M-Pesa Paybill</option>
                  <option value="Bank Deposit">Bank Deposit</option>
                  <option value="Bursary / Cheque">Bursary / Cheque</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Bank / M-Pesa Reference</label>
              <input
                type="text"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="e.g. MPESA-T19X88"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </div>
            <button
              type="submit"
              className="w-full px-4 py-2 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium"
            >
              Record Payment & Generate Receipt
            </button>
          </form>

          <div className="lg:col-span-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 overflow-x-auto">
            <h2 className="font-display text-base font-semibold mb-3">Recent Fee Payments & Receipts</h2>
            <table className="w-full text-xs text-left">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2 px-2">Receipt No</th>
                  <th className="py-2 px-2">Student</th>
                  <th className="py-2 px-2">Term & Method</th>
                  <th className="py-2 px-2">Date</th>
                  <th className="py-2 px-2 text-right">Amount</th>
                  <th className="py-2 px-2 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2 px-2 font-mono font-semibold">{p.receipt_number}</td>
                    <td className="py-2 px-2">
                      <p className="font-medium text-slate-900 dark:text-white">{p.student_name}</p>
                      <p className="font-mono text-slate-500">{p.admission_no}</p>
                    </td>
                    <td className="py-2 px-2">{p.term} · {p.payment_method}</td>
                    <td className="py-2 px-2 font-mono tabular-nums">{p.payment_date}</td>
                    <td className="py-2 px-2 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {kes(p.amount_paid)}
                    </td>
                    <td className="py-2 px-2 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedReceipt(p)}
                        className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-medium"
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'balances' && data && (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 overflow-x-auto">
          <h2 className="font-display text-base font-semibold mb-3">Student Fee Balances</h2>
          <table className="w-full text-xs text-left">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="py-2 px-2">Student</th>
                <th className="py-2 px-2">Admission No</th>
                <th className="py-2 px-2">Class</th>
                <th className="py-2 px-2 text-right">Expected Fee</th>
                <th className="py-2 px-2 text-right">Paid</th>
                <th className="py-2 px-2 text-right">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.balances.map((b) => (
                <tr key={b.id}>
                  <td className="py-2 px-2 font-medium text-slate-900 dark:text-white">{b.full_name}</td>
                  <td className="py-2 px-2 font-mono">{b.admission_no}</td>
                  <td className="py-2 px-2">{b.form_class} {b.stream}</td>
                  <td className="py-2 px-2 text-right font-mono tabular-nums">{kes(b.expected_fee)}</td>
                  <td className="py-2 px-2 text-right font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">{kes(b.paid_amount)}</td>
                  <td className="py-2 px-2 text-right font-mono font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                    {kes(b.balance)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'structures' && data && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveStructure}
            className="lg:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3.5 h-fit"
          >
            <h2 className="font-display text-base font-semibold">Set Class Fee Structure</h2>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={strClass}
                onChange={(e) => setStrClass(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {FORM_CLASSES.map((fc) => (
                  <option key={fc} value={fc}>{fc}</option>
                ))}
              </select>
              <select
                value={strTerm}
                onChange={(e) => setStrTerm(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="Term 1">Term 1</option>
                <option value="Term 2">Term 2</option>
                <option value="Term 3">Term 3</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Tuition Fee (KES)</label>
              <input
                type="number"
                required
                value={strTuition}
                onChange={(e) => setStrTuition(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Lab Fee</label>
                <input
                  type="number"
                  required
                  value={strLab}
                  onChange={(e) => setStrLab(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Activity Fee</label>
                <input
                  type="number"
                  required
                  value={strActivity}
                  onChange={(e) => setStrActivity(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full px-4 py-2 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium"
            >
              Save Fee Structure
            </button>
          </form>

          <div className="lg:col-span-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 overflow-x-auto">
            <h2 className="font-display text-base font-semibold mb-3">Approved Termly Fee Structures</h2>
            <table className="w-full text-xs text-left">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2 px-2">Class & Term</th>
                  <th className="py-2 px-2 text-right">Tuition</th>
                  <th className="py-2 px-2 text-right">Lab Fee</th>
                  <th className="py-2 px-2 text-right">Activities</th>
                  <th className="py-2 px-2 text-right">Total Fee</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.structures.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2 px-2 font-medium">{s.form_class} · {s.term} {s.academic_year}</td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums">{kes(s.tuition_fee)}</td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums">{kes(s.lab_fee)}</td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums">{kes(s.activity_fee)}</td>
                    <td className="py-2 px-2 text-right font-mono font-bold text-blue-900 dark:text-blue-400 tabular-nums">
                      {kes(s.total_fee)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'expenditures' && data && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleRecordExpense}
            className="lg:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3.5 h-fit"
          >
            <h2 className="font-display text-base font-semibold">Record School Expenditure</h2>
            <input
              type="text"
              required
              placeholder="Expense category"
              value={expCategory}
              onChange={(e) => setExpCategory(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
            <input
              type="text"
              required
              placeholder="Description / payee"
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                min={1}
                required
                placeholder="Amount (KES)"
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
              />
              <input
                type="date"
                required
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <input
              type="text"
              placeholder="Voucher No (optional)"
              value={expVoucher}
              onChange={(e) => setExpVoucher(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
            />
            <button
              type="submit"
              className="w-full px-4 py-2 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium"
            >
              Log Expenditure
            </button>
          </form>

          <div className="lg:col-span-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 overflow-x-auto">
            <h2 className="font-display text-base font-semibold mb-3">Expenditure Ledger</h2>
            <table className="w-full text-xs text-left">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2 px-2">Date</th>
                  <th className="py-2 px-2">Voucher</th>
                  <th className="py-2 px-2">Category & Description</th>
                  <th className="py-2 px-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.expenditures.map((e) => (
                  <tr key={e.id}>
                    <td className="py-2 px-2 font-mono tabular-nums">{e.expense_date}</td>
                    <td className="py-2 px-2 font-mono">{e.voucher_no || '—'}</td>
                    <td className="py-2 px-2">
                      <p className="font-medium text-slate-900 dark:text-white">{e.category}</p>
                      <p className="text-slate-500">{e.description}</p>
                    </td>
                    <td className="py-2 px-2 text-right font-mono font-semibold tabular-nums">{kes(e.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

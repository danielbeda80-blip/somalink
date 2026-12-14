import React, { useEffect, useState } from 'react';
import { Beaker, Cpu, Dna, Package, Zap } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { enqueueOfflineOperation } from '../lib/offlineSync';
import type { LabInventoryItem, LabSession, User } from '../types';
import { FORM_CLASSES } from '../types';

interface LaboratoryViewProps {
  user: User;
  offlineMode: boolean;
}

const DISCIPLINES = ['Physics', 'Chemistry', 'Biology', 'Computer Science'] as const;

export const LaboratoryView: React.FC<LaboratoryViewProps> = ({ user, offlineMode }) => {
  const isStaff = user.role !== 'student';
  const canViewInventory = ['admin', 'principal', 'deputy_principal', 'academic_dept', 'lab_teacher', 'teacher'].includes(user.role);
  const canManageInventory = ['admin', 'principal', 'deputy_principal', 'academic_dept', 'lab_teacher'].includes(user.role);
  const [discipline, setDiscipline] = useState<(typeof DISCIPLINES)[number]>('Physics');
  const [sessions, setSessions] = useState<LabSession[]>([]);
  const [selectedSession, setSelectedSession] = useState<LabSession | null>(null);
  const [records, setRecords] = useState<any[]>([]);
  const [inventory, setInventory] = useState<LabInventoryItem[]>([]);
  const [obsText, setObsText] = useState('');
  const [reportText, setReportText] = useState('');
  const [notice, setNotice] = useState('');

  // Simulation Controls
  // Physics: Ohm's Law
  const [voltage, setVoltage] = useState(6.0);
  const [resistance, setResistance] = useState(4.0);
  // Chemistry: Titration (25 mL of 0.1M HCl + NaOH added)
  const [naohVol, setNaohVol] = useState(15.0);
  // Biology: Photosynthesis
  const [lampDist, setLampDist] = useState(20);
  const [co2Level, setCo2Level] = useState(4);
  // Computer Science: Logic Gates
  const [gateType, setGateType] = useState<'AND' | 'OR' | 'NAND' | 'XOR'>('AND');
  const [inputA, setInputA] = useState<0 | 1>(1);
  const [inputB, setInputB] = useState<0 | 1>(0);

  // Staff Create Lab Session
  const [newTitle, setNewTitle] = useState('');
  const [newForm, setNewForm] = useState('Form 2');
  const [newGroup, setNewGroup] = useState('Group A');
  const [newApparatus, setNewApparatus] = useState('');
  const [newProc, setNewProc] = useState('');
  const [newSafety, setNewSafety] = useState('');
  const [newVideoUrl, setNewVideoUrl] = useState('');

  // Staff grading inputs keyed by lab record id
  const [labGrades, setLabGrades] = useState<Record<number, { marks: string; attendance_status: string }>>({});

  // Apparatus inventory form & inline updates
  const [invName, setInvName] = useState('');
  const [invQty, setInvQty] = useState('10');
  const [invUnit, setInvUnit] = useState('pcs');
  const [invMin, setInvMin] = useState('5');
  const [invLoc, setInvLoc] = useState('Main Lab Store');
  const [invUpdates, setInvUpdates] = useState<Record<number, { quantity: string; condition: string }>>({});

  const loadSessions = async () => {
    try {
      const res = await apiFetch<{ sessions: LabSession[] }>(
        `/api/laboratory/sessions?discipline=${encodeURIComponent(discipline)}`
      );
      setSessions(res.sessions);
      if (res.sessions.length) {
        setSelectedSession(res.sessions[0]);
      } else {
        setSelectedSession(null);
      }
      if (canViewInventory && !offlineMode) {
        const invRes = await apiFetch<{ items: LabInventoryItem[] }>(
          `/api/laboratory/inventory?discipline=${encodeURIComponent(discipline)}`
        );
        setInventory(invRes.items);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadSessions();
  }, [discipline, offlineMode]);

  useEffect(() => {
    if (!selectedSession) return;
    apiFetch<{ records: any[] }>(`/api/laboratory/sessions/${selectedSession.id}/records`)
      .then((d) => setRecords(d.records))
      .catch(() => setRecords([]));
  }, [selectedSession?.id]);

  const handleSaveObservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSession) return;
    if (offlineMode) {
      enqueueOfflineOperation({
        entity_type: 'lab_observation',
        action: 'save',
        payload: { session_id: selectedSession.id, observations: obsText, report_text: reportText },
        label: `Lab report: ${selectedSession.title}`,
      });
      setNotice('Lab observations queued for sync.');
      return;
    }
    await apiFetch(`/api/laboratory/sessions/${selectedSession.id}/records`, {
      method: 'POST',
      body: JSON.stringify({ observations: obsText, report_text: reportText }),
    });
    setNotice('Practical observation and report saved.');
    const d = await apiFetch<{ records: any[] }>(`/api/laboratory/sessions/${selectedSession.id}/records`);
    setRecords(d.records);
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch<{ session: LabSession }>('/api/laboratory/sessions', {
      method: 'POST',
      body: JSON.stringify({
        discipline,
        title: newTitle,
        form_class: newForm,
        group_name: newGroup,
        apparatus: newApparatus,
        procedure_text: newProc,
        safety_guidance: newSafety,
        video_url: newVideoUrl,
      }),
    });
    setSessions((prev) => [res.session, ...prev]);
    setSelectedSession(res.session);
    setNewTitle('');
    setNewApparatus('');
    setNewProc('');
    setNewSafety('');
    setNewVideoUrl('');
    setNotice('Laboratory practical session scheduled.');
  };

  const handleGradeLabRecord = async (record: any) => {
    if (!selectedSession) return;
    const entry = labGrades[record.id];
    const marks = entry?.marks ?? (record.marks !== null && record.marks !== undefined ? String(record.marks) : '');
    const attendanceStatus = entry?.attendance_status ?? record.attendance_status ?? 'present';
    await apiFetch(`/api/laboratory/sessions/${selectedSession.id}/records`, {
      method: 'POST',
      body: JSON.stringify({
        student_id: record.student_id,
        attendance_status: attendanceStatus,
        marks: marks === '' ? undefined : Number(marks),
      }),
    });
    const d = await apiFetch<{ records: any[] }>(`/api/laboratory/sessions/${selectedSession.id}/records`);
    setRecords(d.records);
    setNotice(`Updated practical grade and attendance for ${record.student_name || 'student'}.`);
  };

  const handleAddInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch<{ item: LabInventoryItem }>('/api/laboratory/inventory', {
      method: 'POST',
      body: JSON.stringify({
        discipline,
        item_name: invName,
        quantity: Number(invQty),
        unit: invUnit,
        min_threshold: Number(invMin),
        location: invLoc,
      }),
    });
    setInventory((prev) => [res.item, ...prev]);
    setInvName('');
    setNotice(`Added ${res.item.item_name} to ${discipline} inventory.`);
  };

  const handleUpdateInventory = async (item: LabInventoryItem) => {
    const u = invUpdates[item.id];
    const quantity = u?.quantity !== undefined ? Number(u.quantity) : item.quantity;
    const condition = u?.condition || item.condition;
    const res = await apiFetch<{ item: LabInventoryItem }>(`/api/laboratory/inventory/${item.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity, condition }),
    });
    setInventory((prev) => prev.map((it) => (it.id === item.id ? res.item : it)));
    setNotice(`Updated inventory record for ${item.item_name}.`);
  };

  // Simulation Computations
  const currentAmps = Number((voltage / resistance).toFixed(2));
  const powerWatts = Number((voltage * currentAmps).toFixed(2));

  // Titration pH curve calculation for 25 mL 0.1M HCl + V_b mL 0.1M NaOH
  const computeTitrationPh = (vb: number) => {
    const va = 25;
    const total = va + vb;
    if (Math.abs(vb - va) < 0.05) return 7.0;
    if (vb < va) {
      const concH = (0.1 * (va - vb)) / total;
      return Number((-Math.log10(concH)).toFixed(2));
    }
    const concOH = (0.1 * (vb - va)) / total;
    const poh = -Math.log10(concOH);
    return Number((14 - poh).toFixed(2));
  };
  const livePh = computeTitrationPh(naohVol);
  const indicatorPink = livePh >= 8.2;

  // Photosynthesis bubble rate per min
  const distFactor = Math.pow(20 / lampDist, 2);
  const bubblesPerMin = Math.min(85, Math.max(2, Math.round(12 * distFactor * (co2Level / 3))));

  // Logic gate output
  const gateOutput =
    gateType === 'AND'
      ? inputA & inputB
      : gateType === 'OR'
      ? inputA | inputB
      : gateType === 'NAND'
      ? Number(!(inputA & inputB))
      : inputA ^ inputB;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Science & Computing Laboratories
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Practical sessions, apparatus, safety guidance, interactive simulations, and observation grading.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
          {[
            { id: 'Physics', icon: Zap },
            { id: 'Chemistry', icon: Beaker },
            { id: 'Biology', icon: Dna },
            { id: 'Computer Science', icon: Cpu },
          ].map((d) => {
            const Icon = d.icon;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => setDiscipline(d.id as any)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg flex items-center gap-1.5 whitespace-nowrap ${
                  discipline === d.id
                    ? 'bg-blue-900 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{d.id}</span>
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

      {/* Interactive Virtual Simulation Stage (Two-Zone Sandbox) */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3 mb-5">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Interactive Virtual Lab: {discipline}
            </h2>
            <p className="text-xs text-slate-500">
              Adjust parameters on the right to observe real-time mathematical and physical behaviour.
            </p>
          </div>
        </div>

        {discipline === 'Physics' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-7 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
              <svg viewBox="0 0 420 200" className="w-full h-48">
                {/* Axis & V-I Graph */}
                <line x1="40" y1="170" x2="390" y2="170" stroke="currentColor" className="text-slate-300 dark:text-slate-700" strokeWidth="1.5" />
                <line x1="40" y1="20" x2="40" y2="170" stroke="currentColor" className="text-slate-300 dark:text-slate-700" strokeWidth="1.5" />
                <text x="200" y="192" className="fill-slate-500 text-[10px]">Voltage V (0 – 12 V)</text>
                <text x="8" y="95" className="fill-slate-500 text-[10px]" transform="rotate(-90 12 95)">Current I (A)</text>
                <line
                  x1="40"
                  y1="170"
                  x2={40 + (12 / 12) * 330}
                  y2={170 - Math.min(140, (12 / resistance / 6) * 140)}
                  stroke="#1E3A8A"
                  strokeWidth="2.5"
                  strokeDasharray="4 2"
                />
                <circle
                  cx={40 + (voltage / 12) * 330}
                  cy={170 - Math.min(140, (currentAmps / 6) * 140)}
                  r="6"
                  fill="#0284C7"
                />
              </svg>
              <div className="grid grid-cols-3 gap-3 mt-3 text-center">
                <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <p className="text-[11px] text-slate-500">Voltage (V)</p>
                  <p className="font-mono text-base font-bold tabular-nums">{voltage.toFixed(1)} V</p>
                </div>
                <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <p className="text-[11px] text-slate-500">Current (I = V/R)</p>
                  <p className="font-mono text-base font-bold text-blue-900 dark:text-blue-400 tabular-nums">{currentAmps} A</p>
                </div>
                <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <p className="text-[11px] text-slate-500">Power (P = VI)</p>
                  <p className="font-mono text-base font-bold tabular-nums">{powerWatts} W</p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-4">
              <div>
                <div className="flex justify-between text-xs font-medium mb-1">
                  <span>Supply Voltage (V)</span>
                  <span className="font-mono tabular-nums">{voltage.toFixed(1)} V</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={12}
                  step={0.5}
                  value={voltage}
                  onChange={(e) => setVoltage(Number(e.target.value))}
                  className="w-full accent-blue-900"
                />
              </div>
              <div>
                <div className="flex justify-between text-xs font-medium mb-1">
                  <span>Nichrome Wire Resistance (R)</span>
                  <span className="font-mono tabular-nums">{resistance.toFixed(1)} Ω</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={20}
                  step={0.5}
                  value={resistance}
                  onChange={(e) => setResistance(Number(e.target.value))}
                  className="w-full accent-blue-900"
                />
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Observation: Keeping resistance constant at {resistance} Ω produces a linear V-I curve passing through the origin, confirming Ohm’s Law.
              </p>
            </div>
          </div>
        )}

        {discipline === 'Chemistry' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-7 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row items-center gap-6">
              <div className="w-36 h-40 rounded-b-3xl border-2 border-slate-400 dark:border-slate-600 relative overflow-hidden flex items-end justify-center shrink-0 bg-white dark:bg-slate-900">
                <div
                  className={`w-full transition-colors duration-200 ${
                    indicatorPink ? 'bg-pink-400/70' : 'bg-sky-100/70 dark:bg-sky-900/30'
                  }`}
                  style={{ height: `${Math.min(90, 35 + naohVol)}%` }}
                />
                <span className="absolute top-2 font-mono text-xs font-bold text-slate-700 dark:text-slate-200">
                  pH {livePh}
                </span>
              </div>
              <div className="space-y-2 text-xs">
                <p className="font-semibold text-sm text-slate-900 dark:text-white">
                  25.0 mL of 0.1M HCl + {naohVol.toFixed(1)} mL of 0.1M NaOH
                </p>
                <p className="text-slate-600 dark:text-slate-300">
                  Phenolphthalein Colour:{' '}
                  <strong className={indicatorPink ? 'text-pink-600' : 'text-slate-700 dark:text-slate-200'}>
                    {indicatorPink ? 'Pink (Alkaline Endpoint Reached)' : 'Colourless (Acidic / Neutral)'}
                  </strong>
                </p>
                <p className="font-mono text-slate-500">HCl(aq) + NaOH(aq) -&gt; NaCl(aq) + H2O(l)</p>
              </div>
            </div>
            <div className="lg:col-span-5 space-y-4">
              <div>
                <div className="flex justify-between text-xs font-medium mb-1">
                  <span>0.1M NaOH Added from Burette</span>
                  <span className="font-mono tabular-nums">{naohVol.toFixed(1)} mL</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={45}
                  step={0.5}
                  value={naohVol}
                  onChange={(e) => setNaohVol(Number(e.target.value))}
                  className="w-full accent-blue-900"
                />
              </div>
              <button
                type="button"
                onClick={() => setNaohVol(25.0)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
              >
                Jump to Equivalence Point (25.0 mL)
              </button>
            </div>
          </div>
        )}

        {discipline === 'Biology' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-7 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 p-5 flex items-center justify-between gap-6">
              <div>
                <p className="text-xs text-slate-500">Oxygen Evolution Rate (Elodea)</p>
                <p className="font-mono text-3xl font-bold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
                  {bubblesPerMin} bubbles/min
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-2">
                  Light intensity follows inverse-square law (1 / d^2). Closer lamp increases photolysis rate until CO2 becomes limiting.
                </p>
              </div>
            </div>
            <div className="lg:col-span-5 space-y-4">
              <div>
                <div className="flex justify-between text-xs font-medium mb-1">
                  <span>Lamp Distance (d)</span>
                  <span className="font-mono tabular-nums">{lampDist} cm</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={50}
                  step={5}
                  value={lampDist}
                  onChange={(e) => setLampDist(Number(e.target.value))}
                  className="w-full accent-blue-900"
                />
              </div>
              <div>
                <div className="flex justify-between text-xs font-medium mb-1">
                  <span>NaHCO3 (CO2 Supply Level)</span>
                  <span className="font-mono tabular-nums">{co2Level}x</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={6}
                  step={1}
                  value={co2Level}
                  onChange={(e) => setCo2Level(Number(e.target.value))}
                  className="w-full accent-blue-900"
                />
              </div>
            </div>
          </div>
        )}

        {discipline === 'Computer Science' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-7 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => setInputA(inputA === 1 ? 0 : 1)}
                  className={`px-4 py-2 rounded-lg font-mono text-sm font-bold ${
                    inputA ? 'bg-blue-900 text-white' : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700'
                  }`}
                >
                  A = {inputA}
                </button>
                <button
                  type="button"
                  onClick={() => setInputB(inputB === 1 ? 0 : 1)}
                  className={`px-4 py-2 rounded-lg font-mono text-sm font-bold ${
                    inputB ? 'bg-blue-900 text-white' : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700'
                  }`}
                >
                  B = {inputB}
                </button>
              </div>
              <div className="text-center">
                <p className="text-xs text-slate-500">{gateType} Gate Output</p>
                <p className={`font-mono text-2xl font-bold mt-1 ${gateOutput ? 'text-emerald-600' : 'text-slate-500'}`}>
                  Q = {gateOutput} ({gateOutput ? 'HIGH / TRUE' : 'LOW / FALSE'})
                </p>
              </div>
            </div>
            <div className="lg:col-span-5 flex flex-wrap gap-2">
              {(['AND', 'OR', 'NAND', 'XOR'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGateType(g)}
                  className={`px-4 py-2 rounded-lg text-xs font-mono font-semibold border ${
                    gateType === g
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Practical Sessions & Student Observation Records */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {sessions.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedSession(s)}
                className={`w-full text-left p-4 ${
                  selectedSession?.id === s.id ? 'bg-blue-50 dark:bg-blue-950/40' : ''
                }`}
              >
                <p className="text-xs text-slate-500">
                  {s.form_class} · {s.group_name} · {s.session_date}
                </p>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">{s.title}</h3>
              </button>
            ))}
          </div>

          {isStaff && !offlineMode && (
            <form
              onSubmit={handleCreateSession}
              className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3"
            >
              <h3 className="font-display text-sm font-semibold">Schedule {discipline} Practical</h3>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Experiment title"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <select value={newForm} onChange={(e) => setNewForm(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                  {FORM_CLASSES.map((fc) => <option key={fc} value={fc}>{fc}</option>)}
                </select>
                <input type="text" value={newGroup} onChange={(e) => setNewGroup(e.target.value)} placeholder="Group" className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
              </div>
              <textarea required rows={2} value={newApparatus} onChange={(e) => setNewApparatus(e.target.value)} placeholder="Apparatus list" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
              <textarea required rows={2} value={newProc} onChange={(e) => setNewProc(e.target.value)} placeholder="Step-by-step procedure" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
              <input type="text" required value={newSafety} onChange={(e) => setNewSafety(e.target.value)} placeholder="Safety guidance" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
              <input type="url" value={newVideoUrl} onChange={(e) => setNewVideoUrl(e.target.value)} placeholder="Demonstration video URL (optional)" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
              <button type="submit" className="w-full px-4 py-2 rounded-lg bg-blue-900 text-white text-xs font-medium">
                Create Lab Session
              </button>
            </form>
          )}
        </div>

        <div className="lg:col-span-7 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
          {!selectedSession ? (
            <p className="text-sm text-slate-500">Select a practical session.</p>
          ) : (
            <>
              <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
                <p className="text-xs text-slate-500">
                  {selectedSession.discipline} · {selectedSession.form_class} · {selectedSession.group_name}
                </p>
                <h2 className="font-display text-lg font-bold mt-0.5">{selectedSession.title}</h2>
              </div>

              <div className="space-y-3 text-sm">
                <div>
                  <h3 className="text-xs font-semibold text-blue-900 dark:text-blue-400">Apparatus</h3>
                  <p className="text-slate-700 dark:text-slate-300 mt-0.5">{selectedSession.apparatus}</p>
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-blue-900 dark:text-blue-400">Procedure</h3>
                  <p className="whitespace-pre-line text-slate-700 dark:text-slate-300 mt-0.5">{selectedSession.procedure_text}</p>
                </div>
                <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900">
                  <h3 className="text-xs font-semibold text-amber-800 dark:text-amber-300">Safety Guidance</h3>
                  <p className="text-xs text-amber-900 dark:text-amber-200 mt-0.5">{selectedSession.safety_guidance}</p>
                </div>
                {selectedSession.video_url && (
                  <a
                    href={selectedSession.video_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block text-xs font-semibold text-blue-800 dark:text-blue-400 hover:underline"
                  >
                    Open Practical Demonstration Video
                  </a>
                )}
              </div>

              <form onSubmit={handleSaveObservation} className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <h3 className="font-display text-sm font-semibold">Practical Observations & Report</h3>
                <input
                  type="text"
                  required
                  value={obsText}
                  onChange={(e) => setObsText(e.target.value)}
                  placeholder="Observations & measurements recorded..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
                <textarea
                  rows={2}
                  value={reportText}
                  onChange={(e) => setReportText(e.target.value)}
                  placeholder="Conclusion / discussion..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
                <button type="submit" className="px-4 py-2 rounded-lg bg-blue-900 text-white text-xs font-medium">
                  Save Practical Record
                </button>
              </form>

              {records.length > 0 && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <h3 className="text-xs font-semibold text-slate-500">Submitted Practical Records</h3>
                  {records.map((r) => (
                    <div key={r.id} className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 text-xs flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <p className="font-semibold">
                          {r.student_name || user.full_name} · {r.attendance_status}
                          {r.marks !== null && r.marks !== undefined ? ` · Marks: ${r.marks}/20` : ''}
                        </p>
                        <p className="text-slate-600 dark:text-slate-300">{r.observations}</p>
                        {r.report_text && <p className="text-slate-500">{r.report_text}</p>}
                      </div>
                      {isStaff && !offlineMode && (
                        <div className="flex items-center gap-1.5">
                          <select
                            value={labGrades[r.id]?.attendance_status ?? r.attendance_status ?? 'present'}
                            onChange={(e) =>
                              setLabGrades((p) => ({
                                ...p,
                                [r.id]: {
                                  attendance_status: e.target.value,
                                  marks: p[r.id]?.marks ?? (r.marks !== null && r.marks !== undefined ? String(r.marks) : ''),
                                },
                              }))
                            }
                            className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                          >
                            <option value="present">present</option>
                            <option value="late">late</option>
                            <option value="absent">absent</option>
                          </select>
                          <input
                            type="number"
                            min={0}
                            max={20}
                            placeholder="0–20"
                            value={labGrades[r.id]?.marks ?? (r.marks !== null && r.marks !== undefined ? String(r.marks) : '')}
                            onChange={(e) =>
                              setLabGrades((p) => ({
                                ...p,
                                [r.id]: {
                                  attendance_status: p[r.id]?.attendance_status ?? r.attendance_status ?? 'present',
                                  marks: e.target.value,
                                },
                              }))
                            }
                            className="w-16 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                          />
                          <button
                            type="button"
                            onClick={() => handleGradeLabRecord(r)}
                            className="px-2.5 py-1 rounded bg-blue-900 text-white font-medium"
                          >
                            Save Grade
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {canViewInventory && !offlineMode && (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold flex items-center gap-2">
                <Package className="w-4 h-4 text-blue-900 dark:text-blue-400" />
                <span>{discipline} Lab Apparatus & Chemical Inventory</span>
              </h2>
              <p className="text-xs text-slate-500">
                Stock levels, storage locations, and low-stock or maintenance alerts
              </p>
            </div>
            <span className="font-mono text-xs text-amber-700 dark:text-amber-400 tabular-nums">
              {inventory.filter((i) => i.condition === 'Low Stock' || i.condition === 'Needs Repair' || i.quantity <= i.min_threshold).length} item(s) flagged
            </span>
          </div>

          {canManageInventory && (
            <form onSubmit={handleAddInventory} className="grid grid-cols-1 sm:grid-cols-6 gap-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
              <input
                type="text"
                required
                value={invName}
                onChange={(e) => setInvName(e.target.value)}
                placeholder="Apparatus or chemical name"
                className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
              <input
                type="number"
                min={0}
                required
                value={invQty}
                onChange={(e) => setInvQty(e.target.value)}
                placeholder="Qty"
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
              />
              <input
                type="text"
                value={invUnit}
                onChange={(e) => setInvUnit(e.target.value)}
                placeholder="Unit (pcs, mL)"
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
              <input
                type="text"
                value={invLoc}
                onChange={(e) => setInvLoc(e.target.value)}
                placeholder="Shelf / Store"
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
              <button type="submit" className="px-3 py-1.5 rounded-lg bg-blue-900 text-white text-xs font-medium">
                Add Item
              </button>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2 px-2">Item</th>
                  <th className="py-2 px-2">Location</th>
                  <th className="py-2 px-2 text-right">Stock</th>
                  <th className="py-2 px-2">Condition</th>
                  {canManageInventory && <th className="py-2 px-2 text-right">Update</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {inventory.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-4 text-center text-slate-500">No inventory items recorded for {discipline}.</td>
                  </tr>
                ) : (
                  inventory.map((it) => {
                    const needsAttention = it.condition === 'Low Stock' || it.condition === 'Needs Repair' || it.condition === 'Damaged' || it.quantity <= it.min_threshold;
                    return (
                      <tr key={it.id}>
                        <td className="py-2 px-2 font-medium text-slate-900 dark:text-white">{it.item_name}</td>
                        <td className="py-2 px-2 text-slate-500">{it.location}</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">
                          {it.quantity} {it.unit} <span className="text-slate-400">(min {it.min_threshold})</span>
                        </td>
                        <td className={`py-2 px-2 font-semibold ${needsAttention ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                          {it.condition}
                        </td>
                        {canManageInventory && (
                          <td className="py-2 px-2 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <input
                                type="number"
                                min={0}
                                value={invUpdates[it.id]?.quantity ?? String(it.quantity)}
                                onChange={(e) =>
                                  setInvUpdates((p) => ({
                                    ...p,
                                    [it.id]: { quantity: e.target.value, condition: p[it.id]?.condition ?? it.condition },
                                  }))
                                }
                                className="w-16 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-right"
                              />
                              <select
                                value={invUpdates[it.id]?.condition ?? it.condition}
                                onChange={(e) =>
                                  setInvUpdates((p) => ({
                                    ...p,
                                    [it.id]: { quantity: p[it.id]?.quantity ?? String(it.quantity), condition: e.target.value },
                                  }))
                                }
                                className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                              >
                                <option value="Good">Good</option>
                                <option value="Low Stock">Low Stock</option>
                                <option value="Needs Repair">Needs Repair</option>
                                <option value="Damaged">Damaged</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => handleUpdateInventory(it)}
                                className="px-2.5 py-1 rounded bg-blue-900 text-white font-medium"
                              >
                                Save
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Plus, Search, Download, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { studentServiceAPI, formatApiError } from '../../utils/api';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { Card } from '../../components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { cn } from '../../lib/utils';

const STATUS_LABELS = { requested: 'Requested', assigned: 'Assigned', arranged: 'Arranged', moved_in: 'Moved in', completed: 'Completed' };

const PARTS = [
  {
    key: 'pickup',
    label: 'Airport pickup',
    statuses: ['requested', 'assigned', 'completed'],
    fields: [['driverName', 'Driver / staff name'], ['driverPhone', 'Driver phone'], ['notes', 'Notes']],
  },
  {
    key: 'accommodation',
    label: 'Accommodation',
    statuses: ['requested', 'arranged', 'moved_in'],
    fields: [['place', 'Place name'], ['address', 'Address'], ['moveInDate', 'Move-in date', 'date'], ['notes', 'Notes']],
  },
  {
    key: 'transport',
    label: 'Transport',
    statuses: ['requested', 'arranged', 'completed'],
    fields: [['date', 'Date', 'date'], ['from', 'From'], ['to', 'To'], ['notes', 'Notes']],
  },
];

const TABS = [{ key: 'arrivals', label: 'Arrivals' }, ...PARTS.map(({ key, label }) => ({ key, label }))];
const SELECT_CLASS = 'h-9 w-full rounded-md border border-input bg-white px-2 text-sm';

const statusClass = (status) => {
  if (status === 'requested') return 'bg-[#FAEEDA] text-[#633806]';
  if (status === 'completed' || status === 'moved_in') return 'bg-[#EAF3DE] text-[#27500A]';
  return 'bg-[#E6F1FB] text-[#0C447C]';
};

const formatDate = (value) => (value
  ? new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
  : 'No date yet');

const PartBadge = ({ part, label }) => {
  if (!part.needed) return null;
  return (
    <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold', statusClass(part.status))}>
      {label ? `${label}: ` : ''}{STATUS_LABELS[part.status]}
    </span>
  );
};

// What the current tab says about a student, besides who they are and when they land
const Detail = ({ row, tab }) => {
  if (tab === 'arrivals') {
    const needed = PARTS.filter((p) => row[p.key].needed);
    return (
      <div className="flex flex-wrap gap-1.5">
        {needed.length === 0 && <span className="text-xs text-slate-400">No services requested</span>}
        {needed.map((p) => <PartBadge key={p.key} part={row[p.key]} label={p.label} />)}
      </div>
    );
  }
  const part = row[tab];
  const info = PARTS.find((p) => p.key === tab).fields
    .filter(([field]) => part[field])
    .map(([field, label, type]) => `${label}: ${type === 'date' ? formatDate(part[field]) : part[field]}`);
  return (
    <div className="space-y-1">
      <PartBadge part={part} />
      {info.map((line) => <p key={line} className="text-xs text-slate-600">{line}</p>)}
    </div>
  );
};

// Choose which student to add
const StudentPicker = ({ open, onOpenChange, onPick }) => {
  const [search, setSearch] = useState('');
  const [debounced] = useDebouncedValue(search, 300);
  const [results, setResults] = useState([]);

  useEffect(() => {
    if (!open) return;
    studentServiceAPI.searchStudents(debounced)
      .then((res) => setResults(res.data))
      .catch((error) => toast.error('Could not load students', { description: formatApiError(error) }));
  }, [open, debounced]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-['Outfit']">Choose a student</DialogTitle>
          <DialogDescription>Search by name or email.</DialogDescription>
        </DialogHeader>
        <Input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search students..." aria-label="Search students" />
        <ul className="divide-y">
          {results.length === 0 && <li className="py-4 text-center text-sm text-slate-400">No students found</li>}
          {results.map((s) => (
            <li key={s.studentId}>
              <button type="button" onClick={() => onPick(s)} className="w-full text-left py-2 px-1 hover:bg-slate-50 rounded">
                <p className="text-sm font-medium text-slate-900">{s.name}</p>
                <p className="text-xs text-slate-500">{[s.email, s.ownerName].filter(Boolean).join(' · ')}</p>
              </button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
};

const blankPart = { needed: false, status: 'requested' };
const toForm = (row) => ({
  arrivalDate: row.arrivalDate || '',
  arrivalTime: row.arrivalTime || '',
  flightNumber: row.flightNumber || '',
  airport: row.airport || '',
  requestNotes: row.requestNotes || '',
  pickup: { ...blankPart, ...row.pickup },
  accommodation: { ...blankPart, ...row.accommodation },
  transport: { ...blankPart, ...row.transport },
});

const Field = ({ id, label, children }) => (
  <div className="space-y-1">
    <Label htmlFor={id} className="text-xs">{label}</Label>
    {children}
  </div>
);

// Agents give arrival details and tick what is needed; the team also records the arrangements
const ServiceDialog = ({ row, canManage, onClose, onSaved }) => {
  const [form, setForm] = useState(() => toForm(row));
  const [saving, setSaving] = useState(false);

  const set = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }));
  const setPart = (part, key, value) => setForm((prev) => ({ ...prev, [part]: { ...prev[part], [key]: value } }));

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await studentServiceAPI.save(row.studentId, form);
      toast.success('Saved', { description: row.name });
      onSaved();
    } catch (error) {
      toast.error('Could not save', { description: formatApiError(error) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-['Outfit']">{row.name}</DialogTitle>
          <DialogDescription>{[row.phone, row.email, row.ownerName].filter(Boolean).join(' · ')}</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field id="arrivalDate" label="Arrival date"><Input id="arrivalDate" type="date" value={form.arrivalDate} onChange={set('arrivalDate')} /></Field>
            <Field id="arrivalTime" label="Arrival time"><Input id="arrivalTime" type="time" value={form.arrivalTime} onChange={set('arrivalTime')} /></Field>
            <Field id="flightNumber" label="Flight number"><Input id="flightNumber" value={form.flightNumber} onChange={set('flightNumber')} maxLength={40} /></Field>
            <Field id="airport" label="Airport"><Input id="airport" value={form.airport} onChange={set('airport')} maxLength={120} placeholder="KLIA" /></Field>
          </div>
          <Field id="requestNotes" label="Request notes">
            <Textarea id="requestNotes" value={form.requestNotes} onChange={set('requestNotes')} maxLength={1000} rows={2} />
          </Field>

          {PARTS.map((p) => {
            const part = form[p.key];
            return (
              <div key={p.key} className="rounded-lg border border-slate-200 p-3 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <input type="checkbox" checked={part.needed} onChange={(e) => setPart(p.key, 'needed', e.target.checked)} />
                    {p.label} needed
                  </label>
                  {!canManage && <PartBadge part={part} />}
                </div>
                {part.needed && canManage && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field id={`${p.key}-status`} label="Status">
                      <select id={`${p.key}-status`} className={SELECT_CLASS} value={part.status} onChange={(e) => setPart(p.key, 'status', e.target.value)}>
                        {p.statuses.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
                      </select>
                    </Field>
                    {p.fields.map(([field, label, type]) => (
                      <Field key={field} id={`${p.key}-${field}`} label={label}>
                        <Input id={`${p.key}-${field}`} type={type || 'text'} value={part[field] || ''} onChange={(e) => setPart(p.key, field, e.target.value)} />
                      </Field>
                    ))}
                  </div>
                )}
                {part.needed && !canManage && p.fields.filter(([field]) => part[field]).map(([field, label, type]) => (
                  <p key={field} className="text-xs text-slate-600">{label}: {type === 'date' ? formatDate(part[field]) : part[field]}</p>
                ))}
              </div>
            );
          })}

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button type="submit" disabled={saving} className="bg-[#042C53] hover:bg-[#0C447C] text-white">
              {saving ? 'Saving...' : 'Save'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

// Arrivals, airport pickup, accommodation and transport. Shared by the Student Service team and agents.
const StudentServicePage = () => {
  const [rows, setRows] = useState([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('arrivals');
  const [search, setSearch] = useState('');
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState(null);

  const load = useCallback(async () => {
    try {
      const { data } = await studentServiceAPI.getAll();
      setRows(data.rows);
      setCanManage(data.canManage);
    } catch (error) {
      toast.error('Could not load student service', { description: formatApiError(error) });
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const inTab = useCallback((row, key) => key === 'arrivals' || row[key].needed, []);
  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter((row) => inTab(row, tab) && (!term
      || [row.name, row.ownerName, row.flightNumber, row.airport].some((v) => (v || '').toLowerCase().includes(term))));
  }, [rows, tab, search, inTab]);

  const pick = (student) => {
    setPicking(false);
    setEditing(rows.find((r) => r.studentId === student.studentId) || { ...student, pickup: {}, accommodation: {}, transport: {} });
  };

  const downloadTicket = async (row) => {
    try {
      const res = await studentServiceAPI.downloadTicket(row.studentId);
      const url = URL.createObjectURL(res.data);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `ticket-${row.name || 'student'}`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Could not download the ticket');
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-5" data-testid="student-service-page">
      <div className="page-banner flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#111827] font-['Outfit'] tracking-tight">Student Service</h1>
          <p className="text-sm text-[#6B7280] mt-1">Arrivals, airport pickup, accommodation and transport.</p>
        </div>
        <Button onClick={() => setPicking(true)} className="gap-2 bg-[#042C53] hover:bg-[#0C447C] text-white">
          <Plus size={14} /> {canManage ? 'Add student' : 'Request service'}
        </Button>
      </div>

      <div className="flex gap-1 border-b border-slate-200 overflow-x-auto">
        {TABS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={cn(
              'px-4 py-2 text-sm font-semibold whitespace-nowrap border-b-2 -mb-px',
              tab === key ? 'border-[#042C53] text-[#042C53]' : 'border-transparent text-slate-500 hover:text-slate-800'
            )}
          >
            {label} ({rows.filter((row) => inTab(row, key)).length})
          </button>
        ))}
      </div>

      <div className="relative max-w-sm">
        <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
        <Input className="pl-9 bg-white" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search student, agent, flight..." />
      </div>

      {loading && <p className="text-sm text-slate-500 py-8 text-center">Loading...</p>}
      {!loading && visible.length === 0 && (
        <Card className="p-8 text-center text-sm text-slate-500 border-[#E5E7EB] shadow-none">Nothing here yet.</Card>
      )}

      <div className="space-y-3">
        {visible.map((row) => (
          <Card key={row.studentId} className="p-4 border-[#E5E7EB] shadow-none bg-white">
            <div className="grid gap-3 md:grid-cols-[1.2fr_1fr_1.6fr_auto] md:items-center">
              <div className="min-w-0">
                <p className="font-semibold text-[#111827] truncate">{row.name}</p>
                <p className="text-xs text-slate-500 truncate">{[row.phone, row.ownerName].filter(Boolean).join(' · ')}</p>
              </div>
              <div>
                <p className="text-sm font-medium text-slate-800">{formatDate(row.arrivalDate)} {row.arrivalTime}</p>
                <p className="text-xs text-slate-500">{[row.flightNumber, row.airport].filter(Boolean).join(' · ')}</p>
              </div>
              <Detail row={row} tab={tab} />
              <div className="flex gap-2 md:justify-end">
                {row.hasTicket && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => downloadTicket(row)} className="gap-1.5">
                    <Download size={14} /> Ticket
                  </Button>
                )}
                <Button type="button" variant="outline" size="sm" onClick={() => setEditing(row)} className="gap-1.5">
                  <Pencil size={14} /> Open
                </Button>
              </div>
            </div>
          </Card>
        ))}
      </div>

      <StudentPicker open={picking} onOpenChange={setPicking} onPick={pick} />
      {editing && (
        <ServiceDialog
          key={editing.studentId}
          row={editing}
          canManage={canManage}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }}
        />
      )}
    </div>
  );
};

export default StudentServicePage;

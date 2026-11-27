import React, { useState, useEffect, useCallback } from 'react';
import { Navigate } from 'react-router-dom';
import { Download } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../context/AuthContext';
import { reportAPI, formatApiError } from '../../utils/api';
import { hasStaffRole } from '../../utils/staffRoles';
import { downloadCsv } from '../../utils/csv';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table';

const TABLES = [
  { key: 'byStaff', title: 'By staff member', columns: [['name', 'Staff member'], ['directStudents', 'Direct students'], ['agentStudents', 'Students via agents'], ['applications', 'Applications']] },
  { key: 'byAgent', title: 'By agent', columns: [['name', 'Agent'], ['students', 'Students'], ['applications', 'Applications']] },
  { key: 'byUniversity', title: 'By university', columns: [['name', 'University'], ['students', 'Students'], ['applications', 'Applications']] },
  { key: 'byStage', title: 'By visa stage', columns: [['name', 'Stage'], ['applications', 'Applications']] },
];

const DETAIL_COLUMNS = [
  ['registered', 'Registered on'], ['student', 'Student'], ['email', 'Email'], ['phone', 'Phone'], ['source', 'Source'],
  ['agent', 'Agent'], ['staff', 'Staff member'], ['university', 'University'], ['course', 'Course'], ['stage', 'Visa stage'],
];

// Local calendar date as YYYY-MM-DD
const toDay = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const PRESETS = [
  { label: 'All time', range: () => ({ from: '', to: '' }) },
  { label: 'This month', range: () => { const now = new Date(); return { from: toDay(new Date(now.getFullYear(), now.getMonth(), 1)), to: toDay(now) }; } },
  { label: 'This year', range: () => { const now = new Date(); return { from: toDay(new Date(now.getFullYear(), 0, 1)), to: toDay(now) }; } },
];

const ReportTable = ({ title, columns, rows, onExport }) => (
  <Card className="border-[#E5E7EB] shadow-none bg-white overflow-hidden">
    <div className="flex items-center justify-between gap-3 border-b border-[#E5E7EB] px-4 py-3">
      <h2 className="text-sm font-semibold text-[#111827]">{title}</h2>
      <Button type="button" variant="ghost" size="sm" onClick={onExport} disabled={rows.length === 0} className="gap-1.5 text-xs">
        <Download size={14} /> CSV
      </Button>
    </div>
    <div className="max-h-96 overflow-auto">
      <Table>
        <TableHeader>
          <TableRow className="bg-[#F9FAFB] hover:bg-[#F9FAFB]">
            {columns.map(([key, heading], i) => (
              <TableHead key={key} className={`text-xs font-semibold text-[#6B7280] ${i ? 'text-right' : ''}`}>{heading}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && (
            <TableRow><TableCell colSpan={columns.length} className="text-center text-sm text-[#6B7280] py-8">Nothing in this period</TableCell></TableRow>
          )}
          {rows.map((row) => (
            <TableRow key={row.name}>
              {columns.map(([key], i) => (
                <TableCell key={key} className={i ? 'text-right tabular-nums' : 'font-medium text-[#111827]'}>{row[key]}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  </Card>
);

const ReportsPage = () => {
  const { user } = useAuth();
  const [range, setRange] = useState({ from: '', to: '' });
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const allowed = hasStaffRole(user, 'head_admission', 'account_manager');

  const load = useCallback(async () => {
    if (!allowed) return;
    setLoading(true);
    try {
      const params = {};
      if (range.from) params.from = range.from;
      if (range.to) params.to = range.to;
      setReport((await reportAPI.get(params)).data);
    } catch (error) {
      setReport(null);
      toast.error('Could not load the report', { description: formatApiError(error) });
    } finally {
      setLoading(false);
    }
  }, [range, allowed]);
  useEffect(() => { load(); }, [load]);

  if (!allowed) return <Navigate to="/admin/dashboard" replace />;

  const suffix = range.from || range.to ? `${range.from || 'start'}_to_${range.to || 'today'}` : 'all-time';
  const exportDetails = () => downloadCsv(
    `students-${suffix}.csv`,
    DETAIL_COLUMNS,
    report.details.map((d) => ({ ...d, registered: toDay(new Date(d.registered)) }))
  );

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-5" data-testid="reports-page">
      <div className="page-banner flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#111827] font-['Outfit'] tracking-tight">Reports</h1>
          <p className="text-sm text-[#6B7280] mt-1">
            {user?.staffRole === 'account_manager' ? 'Your agents and your direct students.' : 'Students and applications across the portal.'}
          </p>
        </div>
        <Button onClick={exportDetails} disabled={!report || report.details.length === 0} className="gap-2 bg-[#042C53] hover:bg-[#0C447C] text-white">
          <Download size={14} /> Export student list
        </Button>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="from" className="text-xs">From</Label>
          <Input id="from" type="date" value={range.from} max={range.to || undefined} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} className="bg-white" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="to" className="text-xs">To</Label>
          <Input id="to" type="date" value={range.to} min={range.from || undefined} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} className="bg-white" />
        </div>
        {PRESETS.map((p) => (
          <Button key={p.label} type="button" variant="outline" onClick={() => setRange(p.range())}>{p.label}</Button>
        ))}
      </div>

      {loading && <p className="text-sm text-slate-500 py-8 text-center">Loading...</p>}

      {!loading && report && (
        <>
          <div className="grid grid-cols-2 gap-3 max-w-md">
            {[['Students registered', report.totals.students], ['Applications', report.totals.applications]].map(([label, value]) => (
              <Card key={label} className="p-4 border-[#E5E7EB] shadow-none bg-white">
                <p className="text-xs font-semibold text-[#6B7280]">{label}</p>
                <p className="text-3xl font-bold text-[#111827] mt-1">{value}</p>
              </Card>
            ))}
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            {TABLES.map((t) => (
              <ReportTable
                key={t.key}
                title={t.title}
                columns={t.columns}
                rows={report[t.key]}
                onExport={() => downloadCsv(`${t.key}-${suffix}.csv`, t.columns, report[t.key])}
              />
            ))}
          </div>
          <p className="text-xs text-slate-500">
            Students and applications are each counted by the date they were created. Draft, rejected and withdrawn applications are not counted.
          </p>
        </>
      )}
    </div>
  );
};

export default ReportsPage;

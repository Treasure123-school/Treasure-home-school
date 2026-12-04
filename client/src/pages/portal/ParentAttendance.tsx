import { useState, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth';
import { apiRequest } from '@/lib/queryClient';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import { StatCard, StatCardGrid } from '@/components/ui/stat-card';
import {
  Calendar, CheckCircle2, XCircle, Clock, AlertCircle, GraduationCap,
  Users, ChevronLeft, ChevronRight, TrendingUp, Download, BookOpen,
} from 'lucide-react';
import {
  STATUS_CONFIG, pctColor, pctBarColor, pctRatingLabel, formatDateShort,
  type AttendanceStatus,
} from '@/lib/attendance-utils';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

interface Child {
  id: string;
  firstName: string;
  lastName: string;
  admissionNumber: string;
  className: string | null;
}

interface AttendanceRecord {
  id: number;
  date: string;
  status: 'Present' | 'Absent' | 'Late' | 'Excused';
  notes: string | null;
}

interface AttendanceData {
  records: AttendanceRecord[];
  summary: {
    total: number;
    present: number;
    absent: number;
    late: number;
    excused: number;
    rate: number;
  };
}

export default function ParentAttendance() {
  const { user } = useAuth();
  const [selectedChild, setSelectedChild] = useState('');
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth());
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());

  const { data: children = [], isLoading: loadingChildren } = useQuery<Child[]>({
    queryKey: ['/api/parent/children'],
    enabled: !!user,
  });

  useEffect(() => {
    if (children.length > 0 && !selectedChild) setSelectedChild(children[0].id);
  }, [children, selectedChild]);

  const { data: attendanceData, isLoading: loadingAttendance } = useQuery<AttendanceData>({
    queryKey: ['/api/parent/attendance', selectedChild],
    queryFn: async () => {
      const res = await apiRequest('GET', `/api/parent/attendance/${selectedChild}`);
      if (!res.ok) throw new Error('Failed to fetch attendance');
      return res.json();
    },
    enabled: !!selectedChild,
  });

  const child = children.find(c => c.id === selectedChild);

  const filteredRecords = useMemo(() => {
    if (!attendanceData?.records) return [];
    return attendanceData.records.filter(r => {
      const d = new Date(r.date);
      return d.getMonth() === selectedMonth && d.getFullYear() === selectedYear;
    }).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [attendanceData, selectedMonth, selectedYear]);

  const calendarDays = useMemo(() => {
    const firstDay = new Date(selectedYear, selectedMonth, 1).getDay();
    const daysInMonth = new Date(selectedYear, selectedMonth + 1, 0).getDate();
    const today = new Date();
    const cells: { day: number | null; record?: AttendanceRecord; isToday?: boolean; isFuture?: boolean }[] = [];
    for (let i = 0; i < firstDay; i++) cells.push({ day: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(selectedYear, selectedMonth, d);
      const dateStr = date.toISOString().split('T')[0];
      const record = filteredRecords.find(r => String(r.date).slice(0, 10) === dateStr);
      cells.push({ day: d, record, isToday: date.toDateString() === today.toDateString(), isFuture: date > today });
    }
    return cells;
  }, [selectedYear, selectedMonth, filteredRecords]);

  const prevMonth = () => {
    if (selectedMonth === 0) { setSelectedMonth(11); setSelectedYear(y => y - 1); }
    else setSelectedMonth(m => m - 1);
  };
  const nextMonth = () => {
    if (selectedMonth === 11) { setSelectedMonth(0); setSelectedYear(y => y + 1); }
    else setSelectedMonth(m => m + 1);
  };

  const summary = attendanceData?.summary ?? {
    total: 0, present: 0, absent: 0, late: 0, excused: 0, rate: 0,
  };
  const rating = pctRatingLabel(summary.rate);

  const exportCsv = () => {
    if (!child || filteredRecords.length === 0) return;
    const escape = (value: string) => `"${value.replace(/"/g, '""')}"`;
    const rows = [
      ['Date', 'Status', 'Notes'],
      ...filteredRecords.map((record) => [
        String(record.date).slice(0, 10),
        record.status,
        record.notes ?? '',
      ]),
    ];
    const csv = rows.map((row) => row.map(escape).join(',')).join('\r\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `attendance-${child.firstName}-${child.lastName}-${MONTH_NAMES[selectedMonth]}-${selectedYear}.csv`.replace(/\s+/g, '-');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-4 md:p-6 space-y-5 max-w-4xl mx-auto" data-testid="page-parent-attendance">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Calendar className="h-6 w-6 text-primary" />
            Attendance Records
          </h1>
          <p className="text-sm text-muted-foreground mt-1">Monitor your child's school attendance</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {filteredRecords.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={exportCsv}
              className="gap-1.5"
              data-testid="button-export-attendance"
            >
              <Download className="h-4 w-4" />
              <span className="hidden sm:inline">Export CSV</span>
            </Button>
          )}
          <Button variant="outline" size="icon" onClick={prevMonth} className="h-9 w-9">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-sm font-semibold min-w-[140px] text-center border border-border rounded-lg px-3 py-2 bg-muted/40">
            {MONTH_NAMES[selectedMonth]} {selectedYear}
          </span>
          <Button variant="outline" size="icon" onClick={nextMonth} className="h-9 w-9">
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {loadingChildren && (
        <Card>
          <CardContent className="p-4">
            <Skeleton className="h-10 w-full rounded-lg" />
          </CardContent>
        </Card>
      )}

      {!loadingChildren && child && (
        <Card>
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary flex-shrink-0">
                <GraduationCap className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">{child.firstName} {child.lastName}</p>
                <p className="text-xs text-muted-foreground truncate">
                  {child.className ?? 'No class'} · {child.admissionNumber}
                </p>
              </div>
            </div>

            {children.length > 1 && (
              <Select value={selectedChild} onValueChange={setSelectedChild} data-testid="select-child">
                <SelectTrigger className="w-full sm:w-64">
                  <SelectValue placeholder="Select a child" />
                </SelectTrigger>
                <SelectContent>
                  {children.map(c => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.firstName} {c.lastName}{c.className ? ` (${c.className})` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </CardContent>
        </Card>
      )}

      {!loadingChildren && children.length === 0 && (
        <Card>
          <CardContent className="flex flex-col items-center py-16 text-center">
            <Users className="h-10 w-10 text-muted-foreground mb-3 opacity-40" />
            <p className="font-semibold text-muted-foreground">No children linked</p>
            <p className="text-sm text-muted-foreground mt-1">
              Please contact the school to link your children to your account.
            </p>
          </CardContent>
        </Card>
      )}

      {selectedChild && loadingAttendance && (
        <div className="space-y-4">
          <StatCardGrid cols={4}>
            {[1, 2, 3, 4].map(i => (
              <StatCard key={i} label="Loading" value={0} icon={BookOpen} color="" loading />
            ))}
          </StatCardGrid>
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
      )}

      {selectedChild && !loadingAttendance && attendanceData && (
        <>
          <StatCardGrid cols={4}>
            <StatCard label="Total Days" value={summary.total} icon={BookOpen} color="text-primary" data-testid="stat-total" />
            <StatCard label="Present" value={summary.present} icon={CheckCircle2} color="text-green-600" data-testid="stat-present" />
            <StatCard label="Absent" value={summary.absent} icon={XCircle} color="text-red-500" data-testid="stat-absent" />
            <StatCard label="Late / Excused" value={summary.late + summary.excused} icon={Clock} color="text-orange-500" data-testid="stat-late-excused" />
          </StatCardGrid>

          <Card>
            <CardContent className="p-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-primary" />
                  <span className="text-sm font-semibold">Overall Attendance Rate</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-2xl font-bold ${pctColor(summary.rate)}`} data-testid="text-attendance-rate">
                    {summary.rate}%
                  </span>
                  <Badge className={`text-xs ${rating.className}`}>{rating.label}</Badge>
                </div>
              </div>
              <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                <div
                  className="h-2 rounded-full transition-all duration-700"
                  style={{ width: `${Math.min(summary.rate, 100)}%`, backgroundColor: pctBarColor(summary.rate) }}
                />
              </div>
              <div className="flex justify-between text-xs text-muted-foreground mt-1.5">
                <span>0%</span>
                <span className="text-orange-500 font-medium">Required: 75%</span>
                <span>100%</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <Calendar className="h-4 w-4 text-primary" />
                Attendance Calendar — {MONTH_NAMES[selectedMonth]} {selectedYear}
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              <div className="grid grid-cols-7 gap-1 mb-1">
                {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
                  <div key={i} className="text-center text-[10px] font-semibold text-muted-foreground py-1">{d}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {calendarDays.map((cell, i) => {
                  if (cell.day === null) return <div key={i} />;
                  const cfg = cell.record ? STATUS_CONFIG[cell.record.status] : null;
                  return (
                    <div
                      key={i}
                      title={cfg ? cfg.label : cell.isFuture ? '' : 'No record'}
                      className={`relative flex flex-col items-center justify-center rounded-lg py-1.5 border transition-all ${
                        cell.isToday ? 'ring-2 ring-primary ring-offset-1' : ''
                      } ${
                        cell.isFuture
                          ? 'bg-muted/30 border-border/30 text-muted-foreground/40'
                          : cfg
                          ? `${cfg.bgColor} ${cfg.borderClass}`
                          : 'bg-muted/20 border-border/40'
                      }`}
                    >
                      <span className="text-[11px] font-medium text-foreground/80">{cell.day}</span>
                      {!cell.isFuture && cfg && (
                        <div className={`w-1.5 h-1.5 rounded-full mt-0.5 ${cfg.dotColor}`} />
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-4 mt-4 text-xs text-muted-foreground">
                {[
                  { dot: 'bg-green-500', label: 'Present' },
                  { dot: 'bg-red-500', label: 'Absent' },
                  { dot: 'bg-orange-500', label: 'Late' },
                  { dot: 'bg-primary/70', label: 'Excused' },
                  { dot: 'bg-muted-foreground/30', label: 'No Record' },
                ].map(({ dot, label }) => (
                  <div key={label} className="flex items-center gap-1.5">
                    <div className={`w-2.5 h-2.5 rounded-full ${dot}`} />
                    <span>{label}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-primary" />
                  {MONTH_NAMES[selectedMonth]} Records
                </CardTitle>
                <span className="text-xs text-muted-foreground">
                  {filteredRecords.length} record{filteredRecords.length !== 1 ? 's' : ''}
                </span>
              </div>
            </CardHeader>

            <Separator />

            <CardContent className="p-0">
              {filteredRecords.length === 0 ? (
                <div className="flex flex-col items-center py-16 text-center">
                  <Calendar className="h-10 w-10 text-muted-foreground mb-3 opacity-40" />
                  <p className="font-semibold text-muted-foreground">No attendance records</p>
                  <p className="text-sm text-muted-foreground mt-1">
                    Records for {MONTH_NAMES[selectedMonth]} {selectedYear} will appear here.
                  </p>
                </div>
              ) : (
                <>
                  <div className="hidden sm:block overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border">
                          {['Date', 'Day', 'Status', 'Notes'].map(h => (
                            <th key={h} className="text-left px-4 py-2.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50">
                        {filteredRecords.map(record => {
                          const cfg = STATUS_CONFIG[record.status as AttendanceStatus] ?? null;
                          const Icon = cfg?.icon ?? AlertCircle;
                          const dateStr = String(record.date).slice(0, 10);
                          const dayName = new Date(dateStr).toLocaleDateString('en-US', { weekday: 'short' });
                          return (
                            <tr key={record.id} className="hover:bg-muted/40 transition-colors" data-testid={`attendance-row-${record.id}`}>
                              <td className="px-4 py-3 font-medium text-foreground whitespace-nowrap">
                                {formatDateShort(dateStr)}
                              </td>
                              <td className="px-4 py-3 text-muted-foreground text-sm">{dayName}</td>
                              <td className="px-4 py-3">
                                {cfg ? (
                                  <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${cfg.badgeClass}`}>
                                    <Icon className="h-3 w-3" />
                                    {cfg.label}
                                  </span>
                                ) : (
                                  <span className="text-xs text-muted-foreground italic">Unknown</span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-xs text-muted-foreground">
                                {record.notes ?? <span className="italic">—</span>}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="sm:hidden divide-y divide-border/50">
                    {filteredRecords.map(record => {
                      const cfg = STATUS_CONFIG[record.status as AttendanceStatus] ?? null;
                      const Icon = cfg?.icon ?? AlertCircle;
                      return (
                        <div key={record.id} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/30 transition-colors" data-testid={`attendance-card-${record.id}`}>
                          <div className={`h-9 w-9 rounded-full flex items-center justify-center flex-shrink-0 ${cfg?.bgColor ?? 'bg-muted'}`}>
                            <Icon className={`h-4 w-4 ${cfg?.color ?? 'text-muted-foreground'}`} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-sm font-medium text-foreground">{formatDateShort(String(record.date).slice(0, 10))}</p>
                              {cfg ? (
                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold flex-shrink-0 ${cfg.badgeClass}`}>
                                  {cfg.label}
                                </span>
                              ) : null}
                            </div>
                            {record.notes && (
                              <p className="text-xs text-muted-foreground/70 mt-0.5 italic truncate">{record.notes}</p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

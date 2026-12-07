import { getApiUrl } from '@/config/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/lib/auth';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, Download, TrendingUp, Award, Target, BarChart2, AlertCircle, CheckCircle2, XCircle, Clock } from 'lucide-react';
import { calculateGradeFromPercentage } from '@shared/grading-utils';
import RequireCompleteProfile from '@/components/RequireCompleteProfile';
import { useMemo, useState } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  LineChart, Line, PieChart, Pie, Cell, Legend,
} from 'recharts';

const PASS_COLOR = '#10b981';
const FAIL_COLOR = '#ef4444';
const PRIMARY_COLOR = '#3b82f6';

function calcGrade(score: number) {
  return calculateGradeFromPercentage(score, 'standard').grade;
}

function StatCard({
  icon: Icon, label, value, sub, color = 'text-foreground', testId,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string | number;
  sub?: string;
  color?: string;
  testId: string;
}) {
  return (
    <Card data-testid={`card-${testId}`}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
        <Icon className={`h-4 w-4 ${color}`} />
      </CardHeader>
      <CardContent>
        <div className={`text-2xl font-bold ${color}`} data-testid={`text-${testId}`}>{value}</div>
        {sub && <p className="text-xs text-muted-foreground mt-1">{sub}</p>}
      </CardContent>
    </Card>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="h-48 flex flex-col items-center justify-center gap-2 text-muted-foreground">
      <AlertCircle className="h-8 w-8 opacity-40" />
      <p className="text-sm text-center">{message}</p>
    </div>
  );
}

export default function StudentGrades() {
  const { user } = useAuth();
  if (!user) return <div>Please log in to access your grades.</div>;
  return (
    <RequireCompleteProfile feature="grades and academic performance">
      <StudentGradesContent user={user} />
    </RequireCompleteProfile>
  );
}

function StudentGradesContent({ user }: { user: any }) {
  const [selectedTerm, setSelectedTerm] = useState('all');

  const { data: examResults = [], isLoading, error } = useQuery({
    queryKey: ['examResults', user.id],
    queryFn: async () => {
      const response = await fetch(getApiUrl(`/api/exam-results/${user.id}`), {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
      });
      if (!response.ok) throw new Error('Failed to fetch exam results');
      return response.json();
    }
  });

  const formatted = useMemo(() => (examResults as any[]).map((r: any) => {
    const score = r.score ?? r.marks ?? 0;
    const maxScore = r.maxScore ?? r.totalMarks ?? 100;
    const percentage = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
    return {
      id: r.id,
      subject: r.subjectName || r.subject || 'Unknown Subject',
      examType: r.examType || 'Assessment',
      score,
      maxScore,
      percentage,
      grade: r.grade || calcGrade(percentage),
      date: r.examDate || r.createdAt || null,
      term: r.term || 'Current Term',
      comment: r.comment || r.teacherComment || null,
      teacher: r.teacherName || null,
      passed: percentage >= 50,
    };
  }), [examResults]);

  const terms = useMemo(() => Array.from(new Set(formatted.map((r: any) => r.term))), [formatted]);
  const filtered = useMemo(() => selectedTerm === 'all' ? formatted : formatted.filter((r: any) => r.term === selectedTerm), [formatted, selectedTerm]);

  const subjectSummaries = useMemo(() => {
    const map: Record<string, any[]> = {};
    filtered.forEach((r: any) => {
      if (!map[r.subject]) map[r.subject] = [];
      map[r.subject].push(r);
    });
    return Object.entries(map).map(([subject, records]) => {
      const avg = Math.round(records.reduce((s, r) => s + r.percentage, 0) / records.length);
      const best = Math.max(...records.map(r => r.percentage));
      const latest = [...records].sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime())[0];
      return { subject, avg, best, grade: calcGrade(avg), count: records.length, latest, records };
    }).sort((a, b) => b.avg - a.avg);
  }, [filtered]);

  const overallAvg = filtered.length ? Math.round(filtered.reduce((s: number, r: any) => s + r.percentage, 0) / filtered.length) : 0;
  const highest = filtered.length ? Math.max(...filtered.map((r: any) => r.percentage)) : 0;
  const lowest = filtered.length ? Math.min(...filtered.map((r: any) => r.percentage)) : 0;
  const passCount = filtered.filter((r: any) => r.passed).length;
  const passRate = filtered.length ? Math.round((passCount / filtered.length) * 100) : 0;

  const scoreDistribution = useMemo(() => {
    const ranges = [
      { range: '0-39', min: 0, max: 39 },
      { range: '40-49', min: 40, max: 49 },
      { range: '50-59', min: 50, max: 59 },
      { range: '60-69', min: 60, max: 69 },
      { range: '70-79', min: 70, max: 79 },
      { range: '80-100', min: 80, max: 100 },
    ];
    return ranges.map(r => ({ range: r.range, count: filtered.filter((x: any) => x.percentage >= r.min && x.percentage <= r.max).length }));
  }, [filtered]);

  const trendData = useMemo(() => {
    return [...filtered]
      .filter((r: any) => r.date)
      .sort((a: any, b: any) => new Date(a.date).getTime() - new Date(b.date).getTime())
      .slice(-12)
      .map((r: any) => ({
        name: r.subject.length > 10 ? `${r.subject.slice(0, 10)}…` : r.subject,
        score: r.percentage,
        date: new Date(r.date).toLocaleDateString([], { month: 'short', day: 'numeric' }),
      }));
  }, [filtered]);

  const passFailData = [
    { name: 'Passed', value: passCount },
    { name: 'Failed', value: Math.max(0, filtered.length - passCount) },
  ];

  const recentRecords = useMemo(() => [...filtered].sort((a: any, b: any) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime()), [filtered]);

  return (
    <div className="space-y-6" data-testid="gradebook-page">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight" data-testid="heading-student-grades">My Grades</h1>
            {filtered.length > 0 && (
              <Badge variant="outline" className="text-xs">{overallAvg}% overall</Badge>
            )}
          </div>
          <p className="text-muted-foreground text-sm mt-0.5">
            Track your academic performance across subjects and assessments
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={selectedTerm} onValueChange={setSelectedTerm}>
            <SelectTrigger className="w-[170px]" data-testid="select-term">
              <SelectValue placeholder="Select term" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Terms</SelectItem>
              {terms.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" onClick={() => window.print()} data-testid="button-download">
            <Download className="h-4 w-4 mr-2" />
            Print
          </Button>
        </div>
      </div>

      {error && (
        <Card className="border-destructive">
          <CardContent className="h-32 flex items-center justify-center gap-2 text-destructive">
            <XCircle className="h-5 w-5" />
            <span className="text-sm font-medium">Failed to load grades. Please try again.</span>
          </CardContent>
        </Card>
      )}

      {isLoading ? (
        <div className="space-y-4">
          <div className="grid gap-3 grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
            {Array.from({ length: 6 }).map((_, i) => <Card key={i}><CardContent className="p-6"><div className="h-14 animate-pulse bg-muted rounded" /></CardContent></Card>)}
          </div>
          <Card><CardContent className="p-6"><div className="h-64 animate-pulse bg-muted rounded" /></CardContent></Card>
        </div>
      ) : (
        <>
          <div className="grid gap-3 grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
            <StatCard icon={BookOpen} label="Assessments" value={filtered.length} testId="total-assessments" />
            <StatCard icon={Target} label="Average Score" value={`${overallAvg}%`} color="text-primary" testId="avg-score" />
            <StatCard icon={TrendingUp} label="Highest Score" value={`${highest}%`} color="text-green-600" testId="highest-score" />
            <StatCard icon={Award} label="Overall Grade" value={filtered.length ? calcGrade(overallAvg) : '—'} color="text-purple-600" testId="overall-grade" />
            <StatCard icon={CheckCircle2} label="Pass Rate" value={`${passRate}%`} sub={`${passCount} passed`} color="text-emerald-600" testId="pass-rate" />
            <StatCard icon={XCircle} label="Needs Work" value={filtered.length - passCount} sub={`${Math.max(0, 100 - passRate)}% below 50`} color="text-red-500" testId="fail-count" />
          </div>

          <Tabs defaultValue="overview" className="space-y-4">
            <TabsList className="grid w-full grid-cols-3 max-w-lg">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="subjects">Subjects</TabsTrigger>
              <TabsTrigger value="records">Records</TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm font-semibold">Score Distribution</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {filtered.length > 0 ? (
                      <ResponsiveContainer width="100%" height={260}>
                        <BarChart data={scoreDistribution} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                          <XAxis dataKey="range" tick={{ fontSize: 11 }} />
                          <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Bar dataKey="count" fill={PRIMARY_COLOR} radius={[3, 3, 0, 0]} name="Assessments" />
                        </BarChart>
                      </ResponsiveContainer>
                    ) : <EmptyState message="No grade data available" />}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm font-semibold">Pass / Fail Breakdown</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {filtered.length > 0 ? (
                      <ResponsiveContainer width="100%" height={260}>
                        <PieChart>
                          <Pie data={passFailData} cx="50%" cy="50%" outerRadius={90} dataKey="value" label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`} labelLine={false}>
                            <Cell fill={PASS_COLOR} />
                            <Cell fill={FAIL_COLOR} />
                          </Pie>
                          <Tooltip />
                          <Legend />
                        </PieChart>
                      </ResponsiveContainer>
                    ) : <EmptyState message="No grade data available" />}
                  </CardContent>
                </Card>
              </div>

              {trendData.length > 1 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm font-semibold flex items-center gap-2">
                      <BarChart2 className="h-4 w-4" /> Recent Performance Trend
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ResponsiveContainer width="100%" height={260}>
                      <LineChart data={trendData} margin={{ top: 4, right: 16, left: -20, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                        <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                        <Tooltip formatter={(v: number) => `${v}%`} />
                        <Line type="monotone" dataKey="score" stroke={PRIMARY_COLOR} strokeWidth={2} dot name="Score %" />
                      </LineChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              )}

              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold">Subject Summary</CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  {subjectSummaries.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b bg-muted/30">
                            {['Subject', 'Assessments', 'Average', 'Best', 'Grade'].map(h => (
                              <th key={h} className={`px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide ${h === 'Subject' ? 'text-left' : 'text-center'}`}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {subjectSummaries.map((s) => (
                            <tr key={s.subject} className="hover:bg-muted/20 transition-colors">
                              <td className="px-4 py-3 font-medium">{s.subject}</td>
                              <td className="px-4 py-3 text-center text-muted-foreground">{s.count}</td>
                              <td className="px-4 py-3 text-center font-semibold">{s.avg}%</td>
                              <td className="px-4 py-3 text-center text-muted-foreground">{s.best}%</td>
                              <td className="px-4 py-3 text-center"><Badge variant="outline">{s.grade}</Badge></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : <div className="p-6"><EmptyState message="No subject data available" /></div>}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="subjects" className="space-y-4">
              {subjectSummaries.length > 0 ? (
                <div className="grid gap-4 md:grid-cols-2">
                  {subjectSummaries.map((s) => (
                    <Card key={s.subject}>
                      <CardHeader className="pb-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <CardTitle className="text-base truncate">{s.subject}</CardTitle>
                            <p className="text-xs text-muted-foreground mt-1">{s.count} assessment{s.count !== 1 ? 's' : ''}</p>
                          </div>
                          <Badge className={s.avg >= 70 ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : s.avg >= 50 ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400' : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'}>
                            {s.grade}
                          </Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <div className="grid grid-cols-3 gap-3 text-center">
                          <div className="rounded-lg bg-muted/40 p-3">
                            <p className="text-lg font-bold">{s.avg}%</p>
                            <p className="text-[11px] text-muted-foreground">Average</p>
                          </div>
                          <div className="rounded-lg bg-muted/40 p-3">
                            <p className="text-lg font-bold">{s.best}%</p>
                            <p className="text-[11px] text-muted-foreground">Best</p>
                          </div>
                          <div className="rounded-lg bg-muted/40 p-3">
                            <p className="text-lg font-bold">{s.count}</p>
                            <p className="text-[11px] text-muted-foreground">Records</p>
                          </div>
                        </div>
                        <div className="space-y-2">
                          {s.records.slice(0, 3).map((r: any) => (
                            <div key={r.id} className="flex items-center justify-between gap-3 text-sm border-b last:border-0 pb-2 last:pb-0">
                              <div className="min-w-0">
                                <p className="font-medium truncate">{r.examType}</p>
                                <p className="text-xs text-muted-foreground">{r.date ? new Date(r.date).toLocaleDateString() : 'No date'}</p>
                              </div>
                              <div className="text-right shrink-0">
                                <p className="font-semibold">{r.score}/{r.maxScore}</p>
                                <p className={`text-xs ${r.passed ? 'text-emerald-600' : 'text-red-500'}`}>{r.percentage}%</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              ) : <Card><CardContent className="p-6"><EmptyState message="No subject performance data available" /></CardContent></Card>}
            </TabsContent>

            <TabsContent value="records">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold">Assessment Records</CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  {recentRecords.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b bg-muted/30">
                            {['Subject', 'Assessment', 'Score', 'Grade', 'Status', 'Date'].map(h => (
                              <th key={h} className={`px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide ${h === 'Subject' || h === 'Assessment' || h === 'Date' ? 'text-left' : 'text-center'}`}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {recentRecords.map((r: any) => (
                            <tr key={r.id} className="hover:bg-muted/20 transition-colors" data-testid={`record-${r.id}`}>
                              <td className="px-4 py-3 font-medium">{r.subject}</td>
                              <td className="px-4 py-3 text-muted-foreground">{r.examType}</td>
                              <td className="px-4 py-3 text-center font-semibold">{r.score}/{r.maxScore} <span className="text-muted-foreground font-normal">({r.percentage}%)</span></td>
                              <td className="px-4 py-3 text-center"><Badge variant="outline">{r.grade}</Badge></td>
                              <td className="px-4 py-3 text-center">
                                {r.passed ? (
                                  <span className="inline-flex items-center gap-1 text-emerald-600 text-xs font-medium"><CheckCircle2 className="h-3.5 w-3.5" />Pass</span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-red-500 text-xs font-medium"><XCircle className="h-3.5 w-3.5" />Fail</span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-muted-foreground">{r.date ? new Date(r.date).toLocaleDateString() : '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : <div className="p-6"><EmptyState message={selectedTerm !== 'all' ? 'No grades found for the selected term.' : 'Your grades will appear here once posted.'} /></div>}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}

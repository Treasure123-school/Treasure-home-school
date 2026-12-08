import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth';
import { apiRequest } from '@/lib/queryClient';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  BookOpen, TrendingUp, Award, GraduationCap, Users, BarChart2, Star, Eye, Search, Calendar
} from 'lucide-react';
import { format, parseISO, isValid } from 'date-fns';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { AnswerSheetDialog } from '@/components/portal/AnswerSheetDialog';
import { MiniStatCard } from '@/components/shared';

interface Child {
  id: string;
  firstName: string;
  lastName: string;
  admissionNumber: string;
  className: string | null;
}

interface GradeResult {
  id: number;
  examId: number;
  examName: string;
  subjectName: string;
  examDate: string | null;
  examType: string;
  score: number;
  maxScore: number;
  percentage: number;
  grade: string | null;
  remarks: string | null;
  termId: number | null;
  termName: string | null;
  termYear: string | null;
}

function gradeColor(grade: string | null, percentage: number) {
  if (grade === 'A+' || grade === 'A' || percentage >= 80) return 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300';
  if (grade === 'B+' || grade === 'B' || percentage >= 65) return 'bg-primary/10 text-primary dark:bg-primary/5 dark:text-primary/60';
  if (grade === 'C+' || grade === 'C' || percentage >= 50) return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300';
  return 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300';
}

function formatDate(dateStr: string | null) {
  if (!dateStr) return 'N/A';
  try {
    const d = parseISO(dateStr);
    if (isValid(d)) return format(d, 'MMM d, yyyy');
  } catch {}
  return dateStr;
}

// Grade Result Card for mobile view
function GradeCard({ result, onViewAnswers, testId }: { result: GradeResult; onViewAnswers: () => void; testId?: string }) {
  return (
    <Card data-testid={testId}>
      <CardContent className="p-4 space-y-3">
        {/* Name + Grade badge */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-sm leading-snug">{result.examName}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{result.subjectName}</p>
          </div>
          <Badge className={`${gradeColor(result.grade, result.percentage)} border-0 font-semibold text-xs shrink-0`}>
            {result.grade ?? (result.percentage >= 80 ? 'A' : result.percentage >= 65 ? 'B' : result.percentage >= 50 ? 'C' : 'F')}
          </Badge>
        </div>

        {/* Meta grid */}
        <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <BarChart2 className="h-3.5 w-3.5 shrink-0" />
            <span>{result.score}/{result.maxScore}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Award className="h-3.5 w-3.5 shrink-0" />
            <span>{result.percentage}%</span>
          </div>
          {result.termName && (
            <div className="flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{result.termName} {result.termYear}</span>
            </div>
          )}
          {result.examDate && (
            <div className="flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 shrink-0" />
              <span>{formatDate(result.examDate)}</span>
            </div>
          )}
        </div>

        {/* Score bar */}
        <div className="space-y-1">
          <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
            <div
              className="h-2 rounded-full bg-primary transition-all"
              style={{ width: `${Math.min(result.percentage, 100)}%` }}
            />
          </div>
        </div>

        {/* Footer */}
        <div className="pt-1">
          <Button
            variant="outline"
            size="sm"
            className="w-full hover:bg-transparent hover:text-foreground"
            onClick={onViewAnswers}
          >
            <Eye className="h-4 w-4 mr-1.5" />
            View Answers
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export default function ParentGrades() {
  const { user } = useAuth();
  const [selectedChild, setSelectedChild] = useState<string>('');
  const [termFilter, setTermFilter] = useState<string>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [answerSheet, setAnswerSheet] = useState<{ resultId: number; studentName: string } | null>(null);

  const { data: children = [], isLoading: loadingChildren } = useQuery<Child[]>({
    queryKey: ['/api/parent/children'],
    enabled: !!user,
  });

  useEffect(() => {
    if (children.length > 0 && !selectedChild) {
      setSelectedChild(children[0].id);
    }
  }, [children, selectedChild]);

  const { data: grades = [], isLoading: loadingGrades } = useQuery<GradeResult[]>({
    queryKey: ['/api/parent/grades', selectedChild],
    queryFn: async () => {
      const res = await apiRequest('GET', `/api/parent/grades/${selectedChild}`);
      if (!res.ok) throw new Error('Failed to fetch grades');
      return res.json();
    },
    enabled: !!selectedChild,
  });

  const child = children.find(c => c.id === selectedChild);

  // Reset filters when child changes
  useEffect(() => {
    setTermFilter('all');
    setSubjectFilter('all');
    setSearchTerm('');
  }, [selectedChild]);

  // Build unique term list
  const terms = Array.from(
    new Map(
      grades
        .filter(g => g.termId !== null && g.termName !== null)
        .map(g => [g.termId, { id: g.termId!, name: g.termName!, year: g.termYear ?? '' }])
    ).values()
  ).sort((a, b) => a.id - b.id);

  // Build unique subject list based on current term filter
  const afterTermFilter = termFilter === 'all' ? grades : grades.filter(g => String(g.termId) === termFilter);
  const subjects = [...new Set(afterTermFilter.map(g => g.subjectName))].sort();

  // Apply all filters
  const filtered = afterTermFilter
    .filter(g => subjectFilter === 'all' || g.subjectName === subjectFilter)
    .filter(g => !searchTerm || g.examName.toLowerCase().includes(searchTerm.toLowerCase()) || g.subjectName.toLowerCase().includes(searchTerm.toLowerCase()));

  const trendData = filtered
    .map((g) => ({
      label: formatDate(g.examDate),
      exam: g.examName,
      subject: g.subjectName,
      percentage: g.percentage,
      ts: g.examDate ? new Date(g.examDate).getTime() : 0,
    }))
    .sort((a, b) => a.ts - b.ts);

  const avgPercentage = filtered.length > 0
    ? Math.round(filtered.reduce((s, g) => s + g.percentage, 0) / filtered.length)
    : grades.length > 0 ? Math.round(grades.reduce((s, g) => s + g.percentage, 0) / grades.length) : 0;

  const topSubject = subjects.length > 0
    ? subjects.reduce((best, sub) => {
        const avg = afterTermFilter.filter(g => g.subjectName === sub).reduce((s, g) => s + g.percentage, 0)
          / afterTermFilter.filter(g => g.subjectName === sub).length;
        const bestAvg = afterTermFilter.filter(g => g.subjectName === best).reduce((s, g) => s + g.percentage, 0)
          / afterTermFilter.filter(g => g.subjectName === best).length;
        return avg > bestAvg ? sub : best;
      }, subjects[0])
    : '—';

  return (
    <div className="space-y-6" data-testid="page-parent-grades">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <BookOpen className="h-6 w-6 text-primary" />
          Academic Grades
        </h1>
        <p className="text-muted-foreground text-sm mt-1">View your child's exam results and performance</p>
      </div>

      {/* Loading children */}
      {loadingChildren && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[1, 2, 3].map(i => <Skeleton key={i} className="h-20 rounded-xl" />)}
          </div>
          <Skeleton className="h-64 rounded-xl" />
        </div>
      )}

      {/* No children */}
      {!loadingChildren && children.length === 0 && (
        <Card>
          <CardContent className="py-16 text-center">
            <Users className="h-12 w-12 mx-auto mb-4 opacity-40" />
            <h3 className="font-semibold mb-2">No Children Linked</h3>
            <p className="text-sm text-muted-foreground">Please contact the school administration to link your children.</p>
          </CardContent>
        </Card>
      )}

      {selectedChild && !loadingChildren && (
        <>
          {/* Child Selector */}
          {children.length > 0 && (
            <div className="w-full sm:w-64">
              <Select value={selectedChild} onValueChange={(v) => { setSelectedChild(v); }} data-testid="select-child">
                <SelectTrigger>
                  <SelectValue placeholder="Select a child" />
                </SelectTrigger>
                <SelectContent>
                  {children.map(c => (
                    <SelectItem key={c.id} value={c.id}>
                      <div className="flex items-center gap-2">
                        <GraduationCap className="h-4 w-4 text-muted-foreground" />
                        <span>{c.firstName} {c.lastName}</span>
                        {c.className && <span className="text-xs text-muted-foreground">({c.className})</span>}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {!loadingGrades && grades.length > 0 && (
            <>
              {/* Summary Stats */}
              <div className="grid grid-cols-2 gap-3">
                <MiniStatCard
                  label="Average Score"
                  value={`${avgPercentage}%`}
                  icon={BarChart2}
                  color="text-primary"
                  data-testid="card-avg-score"
                />
                <MiniStatCard
                  label="Subjects Taken"
                  value={subjects.length}
                  icon={BookOpen}
                  color="text-primary"
                  data-testid="card-subjects-count"
                />
                <div className="col-span-2 sm:col-span-1">
                  <MiniStatCard
                    label="Top Subject"
                    value={topSubject}
                    icon={Star}
                    color="text-amber-600"
                    data-testid="card-top-subject"
                  />
                </div>
              </div>

              {/* Performance Trend */}
              {trendData.length >= 2 && (
                <Card className="border border-border shadow-sm">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-semibold flex items-center gap-2">
                      <TrendingUp className="h-4 w-4 text-primary" />
                      Performance Trend
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="pt-2">
                    <div className="h-56 w-full" data-testid="chart-performance-trend">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={trendData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                          <XAxis dataKey="label" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} unit="%" />
                          <Tooltip
                            formatter={(value: number) => [`${value}%`, 'Score']}
                            labelFormatter={(label, payload) => {
                              const item = payload?.[0]?.payload;
                              return item ? `${item.exam} · ${item.subject} · ${label}` : label;
                            }}
                          />
                          <Line
                            type="monotone"
                            dataKey="percentage"
                            stroke="hsl(var(--primary))"
                            strokeWidth={2}
                            dot={{ r: 3 }}
                            activeDot={{ r: 5 }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Filters */}
              <div className="space-y-3">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search exams…"
                    value={searchTerm}
                    onChange={e => setSearchTerm(e.target.value)}
                    className="pl-9"
                    data-testid="input-search-exams"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={termFilter} onValueChange={(v) => { setTermFilter(v); setSubjectFilter('all'); }}>
                    <SelectTrigger className="w-[calc(50%-4px)] sm:w-[180px]" data-testid="select-filter-term">
                      <SelectValue placeholder="All Terms" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Terms</SelectItem>
                      {terms.map(term => (
                        <SelectItem key={term.id} value={String(term.id)}>
                          {term.name} {term.year}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={subjectFilter} onValueChange={setSubjectFilter}>
                    <SelectTrigger className="w-[calc(50%-4px)] sm:w-[180px]" data-testid="select-filter-subject">
                      <SelectValue placeholder="All Subjects" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Subjects</SelectItem>
                      {subjects.map(sub => (
                        <SelectItem key={sub} value={sub}>{sub}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Results List */}
              {filtered.length === 0 ? (
                <div className="text-center py-16 text-muted-foreground">
                  <Award className="h-12 w-12 mx-auto mb-3 opacity-30" />
                  <p className="font-medium">No results found</p>
                  <p className="text-sm mt-1">Try adjusting your filters</p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {filtered.map((result, i) => (
                      <GradeCard
                        key={result.id}
                        result={result}
                        onViewAnswers={() => setAnswerSheet({ resultId: result.id, studentName: `${child?.firstName} ${child?.lastName}` || 'Student' })}
                        testId={`grade-card-${i}`}
                      />
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground text-right">
                    {filtered.length} result{filtered.length !== 1 ? 's' : ''} shown
                  </p>
                </>
              )}
            </>
          )}

          {/* No grades yet */}
          {!loadingGrades && grades.length === 0 && (
            <div className="text-center py-16 text-muted-foreground">
              <TrendingUp className="h-12 w-12 mx-auto mb-3 opacity-30" />
              <p className="font-medium">No Results Yet</p>
              <p className="text-sm mt-1">Exam results will appear here once available.</p>
            </div>
          )}
        </>
      )}

      {/* Loading grades */}
      {selectedChild && loadingGrades && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[1, 2, 3].map(i => <Skeleton key={i} className="h-20 rounded-xl" />)}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-36 rounded-xl" />)}
          </div>
        </div>
      )}

      {/* Answer Sheet Dialog */}
      <AnswerSheetDialog
        open={!!answerSheet}
        onOpenChange={(open) => !open && setAnswerSheet(null)}
        resultId={answerSheet?.resultId ?? null}
        studentName={answerSheet?.studentName ?? ''}
      />
    </div>
  );
}

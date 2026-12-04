import { useState, useRef, useEffect, type Ref } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Download, FileText, Clock, Image, Printer, Loader2, User,
} from 'lucide-react';
import { format } from 'date-fns';
import { useAuth } from '@/lib/auth';
import { useToast } from '@/hooks/use-toast';
import { apiRequest } from '@/lib/queryClient';
import { useSocketIORealtime } from '@/hooks/useSocketIORealtime';
import { useReportCardTermSelection } from '@/hooks/useReportCardTermSelection';
import { ProfessionalReportCard } from '@/components/report-card/ProfessionalReportCard';
import { ReportCardTemplate } from '@/components/ui/report-card-template';
import { exportToPDF, exportToImage, printElement } from '@/lib/report-export-utils';
import { calculateAge, getRemarkFromGrade } from '@/lib/report-card-utils';

interface Child {
  id: string;
  firstName: string;
  lastName: string;
  admissionNumber: string;
  className: string | null;
}

interface ReportCardItem {
  subjectName: string;
  testScore: number;
  testMaxScore: number;
  testWeightedScore: number;
  examScore: number;
  examMaxScore: number;
  examWeightedScore: number;
  obtainedMarks: number;
  percentage: number;
  grade: string;
  teacherRemarks: string;
}

interface ReportCard {
  id: number;
  studentId: string;
  studentName: string;
  admissionNumber?: string | null;
  className: string;
  termId?: number | null;
  termName: string;
  termYear: string;
  academicSession?: string;
  averagePercentage: number;
  overallGrade: string;
  teacherRemarks: string;
  principalRemarks?: string;
  status: string;
  generatedAt: string;
  position?: number;
  totalStudentsInClass?: number;
  items: ReportCardItem[];
  teacherSignatureUrl?: string | null;
  teacherSignedAt?: string | null;
  teacherSignedBy?: string | null;
  teacherName?: string | null;
  principalSignatureUrl?: string | null;
  principalSignedAt?: string | null;
  principalSignedBy?: string | null;
  principalName?: string | null;
  studentPhoto?: string | null;
  dateOfBirth?: string | null;
  gender?: string | null;
  affectiveTraits?: Record<string, number>;
  psychomotorSkills?: Record<string, number>;
  attendance?: {
    timesSchoolOpened: number;
    timesPresent: number;
    timesAbsent: number;
    attendancePercentage: number;
  };
}

function toReportCardData(report: ReportCard, child?: Child) {
  const items = report.items || [];
  return {
    id: report.id,
    studentId: report.studentId,
    studentName: report.studentName || (child ? `${child.firstName} ${child.lastName}` : 'Student'),
    studentPhoto: report.studentPhoto || undefined,
    admissionNumber: report.admissionNumber || child?.admissionNumber || 'N/A',
    className: report.className || child?.className || 'N/A',
    termName: report.termName || 'N/A',
    academicSession: report.academicSession || report.termYear || '',
    averagePercentage: report.averagePercentage || 0,
    overallGrade: report.overallGrade || '-',
    position: report.position || 0,
    totalStudentsInClass: report.totalStudentsInClass || 0,
    items: items.map((s: any) => ({
      id: s.id ?? 0,
      subjectId: s.subjectId ?? 0,
      subjectName: s.subjectName,
      testScore: s.testScore ?? s.testWeightedScore ?? null,
      testMaxScore: s.testMaxScore ?? 40,
      testWeightedScore: s.testWeightedScore ?? s.testScore ?? null,
      examScore: s.examScore ?? s.examWeightedScore ?? null,
      examMaxScore: s.examMaxScore ?? 60,
      examWeightedScore: s.examWeightedScore ?? s.examScore ?? null,
      totalMarks: 100,
      obtainedMarks: s.obtainedMarks ?? s.totalScore ?? 0,
      percentage: s.percentage ?? s.obtainedMarks ?? 0,
      grade: s.grade || '-',
      remarks: getRemarkFromGrade(s.grade) || s.teacherRemarks || s.remarks || '',
      subjectPosition: s.subjectPosition ?? null,
    })),
    teacherRemarks: report.teacherRemarks || '',
    principalRemarks: report.principalRemarks || '',
    status: report.status || 'published',
    generatedAt: report.generatedAt,
    attendance: report.attendance || {
      timesSchoolOpened: 0,
      timesPresent: 0,
      timesAbsent: 0,
      attendancePercentage: 0,
    },
    affectiveTraits: (report.affectiveTraits as any) || undefined,
    psychomotorSkills: (report.psychomotorSkills as any) || undefined,
    dateIssued: format(new Date(), 'MMMM d, yyyy'),
    teacherSignatureUrl: report.teacherSignatureUrl ?? null,
    teacherSignedAt: report.teacherSignedAt ?? null,
    teacherSignedBy: report.teacherSignedBy ?? null,
    teacherName: report.teacherName || '',
    principalSignatureUrl: report.principalSignatureUrl ?? null,
    principalSignedAt: report.principalSignedAt ?? null,
    principalSignedBy: report.principalSignedBy ?? null,
    principalName: report.principalName || '',
  };
}

interface ReportCardViewProps {
  report: ReportCard;
  child?: Child;
  templateRef: Ref<HTMLDivElement>;
  isExporting: boolean;
  onPrint: () => void;
  onExportPDF: () => void;
  onExportImage: () => void;
}

function ReportCardView({
  report, child, templateRef, isExporting, onPrint, onExportPDF, onExportImage,
}: ReportCardViewProps) {
  const data = toReportCardData(report, child);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h2 className="text-lg font-semibold">{report.termName} {report.termYear}</h2>
          <p className="text-sm text-muted-foreground">{report.studentName} · {report.className}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={onPrint} disabled={isExporting}>
            <Printer className="w-4 h-4 mr-2" />
            Print
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button disabled={isExporting}>
                {isExporting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Download className="w-4 h-4 mr-2" />}
                {isExporting ? 'Exporting…' : 'Export'}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={onExportPDF}>
                <FileText className="w-4 h-4 mr-2" />
                Export as PDF
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onExportImage}>
                <Image className="w-4 h-4 mr-2" />
                Export as Image
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <ProfessionalReportCard
        reportCard={data}
        testWeight={40}
        examWeight={60}
        canEditTeacherRemarks={false}
        canEditPrincipalRemarks={false}
        canEditSkills={false}
        hideActionButtons={true}
      />
      <div className="fixed left-[-9999px] top-0 z-[-1]" aria-hidden="true">
        <ReportCardTemplate
          ref={templateRef}
          reportCard={{
            ...data,
            dateOfBirth: report.dateOfBirth
              ? format(new Date(report.dateOfBirth), 'dd-MMM-yyyy')
              : '',
            age: calculateAge(report.dateOfBirth),
          }}
          testWeight={40}
          examWeight={60}
        />
      </div>
    </div>
  );
}

export default function ParentReportCards() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [selectedChild, setSelectedChild] = useState<string>('');
  const [isExporting, setExporting] = useState(false);
  const templateRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const { data: children = [], isLoading: loadingChildren } = useQuery<Child[]>({
    queryKey: ['/api/parent/children'],
    enabled: !!user?.id,
  });

  useEffect(() => {
    if (children.length > 0 && !selectedChild) setSelectedChild(children[0].id);
  }, [children, selectedChild]);

  const {
    sessions,
    sessionTerms,
    selectedSessionId,
    selectedTermId,
    setSelectedSessionId,
    setSelectedTermId,
    isLoading: loadingCalendar,
    initialized,
  } = useReportCardTermSelection();

  const { data: reportCards = [], isLoading: loadingReports } = useQuery<ReportCard[]>({
    queryKey: ['/api/parent/child-reports', selectedChild],
    queryFn: async () => {
      const response = await apiRequest('GET', `/api/parent/child-reports/${selectedChild}`);
      if (!response.ok) throw new Error('Failed to fetch report cards');
      return response.json();
    },
    enabled: !!selectedChild,
  });

  useSocketIORealtime({
    table: 'report_cards',
    queryKey: ['/api/parent/child-reports', selectedChild],
    enabled: !!selectedChild,
  });

  const filteredReports = selectedTermId
    ? reportCards.filter((report) => report.termId === Number(selectedTermId))
    : [];
  const child = children.find((c) => c.id === selectedChild);

  const runExport = async (report: ReportCard, type: 'pdf' | 'image') => {
    const element = templateRefs.current[report.id];
    if (!element) return;
    setExporting(true);
    try {
      const filename = `report-card-${(report.studentName || 'student').replace(/\s+/g, '-')}-${(report.termName || 'term').replace(/\s+/g, '-')}`;
      if (type === 'pdf') await exportToPDF(element, { filename, scale: 2 });
      else await exportToImage(element, { filename, scale: 2 });
      toast({ title: 'Success', description: `Report card downloaded as ${type.toUpperCase()}.` });
    } catch (error: any) {
      toast({ title: 'Download Failed', description: error?.message || 'Could not download the report card.', variant: 'destructive' });
    } finally {
      setExporting(false);
    }
  };

  if (!user) {
    return <div className="text-center py-12 text-muted-foreground">Please log in to access the parent portal.</div>;
  }

  return (
    <div className="space-y-6" data-testid="page-parent-report-cards">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2" data-testid="text-page-title">
            <FileText className="h-6 w-6 text-primary" />
            My Child's Report Card
          </h1>
          <p className="text-muted-foreground mt-1">View your child's published academic report cards</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {children.length > 0 && (
            <Select value={selectedChild} onValueChange={setSelectedChild}>
              <SelectTrigger className="w-52" data-testid="select-child">
                <SelectValue placeholder="Select a child" />
              </SelectTrigger>
              <SelectContent>
                {children.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.firstName} {c.lastName} {c.className ? `(${c.className})` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Select value={selectedSessionId} onValueChange={setSelectedSessionId}>
            <SelectTrigger className="w-44" data-testid="select-session">
              <SelectValue placeholder="Select Session" />
            </SelectTrigger>
            <SelectContent>
              {sessions.map((session) => (
                <SelectItem key={session.id} value={String(session.id)}>{session.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={selectedTermId} onValueChange={setSelectedTermId}>
            <SelectTrigger className="w-44" data-testid="select-term">
              <SelectValue placeholder="Select Term" />
            </SelectTrigger>
            <SelectContent>
              {sessionTerms.map((term) => (
                <SelectItem key={term.id} value={String(term.id)}>{term.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {loadingChildren && (
        <div className="space-y-4">
          <Skeleton className="h-64 rounded-xl" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
      )}

      {!loadingChildren && children.length === 0 && (
        <Card>
          <CardContent className="py-16 text-center">
            <User className="h-12 w-12 mx-auto mb-4 opacity-40" />
            <h3 className="font-semibold mb-2">No Children Linked</h3>
            <p className="text-sm text-muted-foreground">Please contact the school administration to link your children.</p>
          </CardContent>
        </Card>
      )}

      {selectedChild && (loadingCalendar || !initialized || loadingReports) && (
        <Card>
          <CardContent className="text-center py-12">
            <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full mx-auto mb-4" />
            <p>Loading report cards…</p>
          </CardContent>
        </Card>
      )}

      {selectedChild && !loadingCalendar && initialized && !loadingReports && filteredReports.length === 0 && (
        <Card>
          <CardContent className="py-16 text-center">
            <Clock className="h-12 w-12 mx-auto mb-4 text-amber-500 opacity-60" />
            <h3 className="font-semibold mb-2">Report Card Not Yet Published</h3>
            <p className="text-sm text-muted-foreground max-w-xs mx-auto">
              The report card for the selected session and term has not been published yet.
            </p>
          </CardContent>
        </Card>
      )}

      {selectedChild && !loadingCalendar && initialized && !loadingReports && filteredReports.length > 0 && (
        <div className="space-y-8">
          {filteredReports.map((report) => (
            <ReportCardView
              key={report.id}
              report={report}
              child={child}
              templateRef={(element) => { templateRefs.current[report.id] = element; }}
              isExporting={isExporting}
              onPrint={() => {
                const element = templateRefs.current[report.id];
                if (element) printElement(element);
              }}
              onExportPDF={() => runExport(report, 'pdf')}
              onExportImage={() => runExport(report, 'image')}
            />
          ))}
        </div>
      )}
    </div>
  );
}

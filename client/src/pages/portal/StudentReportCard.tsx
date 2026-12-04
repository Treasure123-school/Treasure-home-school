import { useState, useRef } from 'react';
import { calculateAge, getRemarkFromGrade } from '@/lib/report-card-utils';
import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/queryClient';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/lib/auth';
import { useSocketIORealtime } from '@/hooks/useSocketIORealtime';
import { ReportCardTemplate } from '@/components/ui/report-card-template';
import { ProfessionalReportCard } from '@/components/report-card/ProfessionalReportCard';
import { exportToPDF, exportToImage, printElement } from '@/lib/report-export-utils';
import {
  Download,
  FileText,
  Calendar,
  Clock,
  Image,
  Printer,
  Loader2,
} from 'lucide-react';
import { format } from 'date-fns';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import RequireCompleteProfile from '@/components/RequireCompleteProfile';
import { useReportCardTermSelection } from '@/hooks/useReportCardTermSelection';

export default function StudentReportCard() {
  const { toast } = useToast();
  const { user } = useAuth();
  const [isExporting, setIsExporting] = useState(false);
  const printTemplateRef = useRef<HTMLDivElement>(null);

  const { data: settings } = useQuery<any>({
    queryKey: ['/api/public/settings'],
  });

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

  const { data: reportCard, isLoading } = useQuery<any>({
    queryKey: ['/api/reports/student-report-card', user?.id, selectedTermId],
    queryFn: async () => {
      if (!user?.id || !selectedTermId) return null;
      const response = await apiRequest('GET', `/api/reports/student-report-card/${user.id}?termId=${selectedTermId}`);
      if (response.status === 404) {
        const data = await response.json().catch(() => null);
        return { __notPublished: true, message: data?.message || 'Report card not yet published' };
      }
      if (!response.ok) throw new Error('Failed to fetch report card');
      return await response.json();
    },
    enabled: !!user?.id && !!selectedTermId,
  });

  const { data: studentDetails } = useQuery({
    queryKey: ['/api/students/details', user?.id],
    queryFn: async () => {
      if (!user?.id) return null;
      const response = await apiRequest('GET', `/api/students/${user.id}`);
      return await response.json();
    },
    enabled: !!user?.id,
  });

  useSocketIORealtime({
    table: 'report_cards',
    queryKey: ['/api/reports/student-report-card', user?.id, selectedTermId],
    enabled: !!user?.id && !!selectedTermId,
  });

  // ── Export handlers ──────────────────────────────────────────────────────────

  const isNotPublished = !!(reportCard as any)?.__notPublished;
  const effectiveReportCard = isNotPublished ? null : reportCard;

  const handleExportPDF = async () => {
    if (!printTemplateRef.current || !effectiveReportCard) {
      toast({ title: 'Error', description: 'Please select a term first', variant: 'destructive' });
      return;
    }
    setIsExporting(true);
    try {
      toast({ title: 'Export Started', description: 'Generating PDF report card…' });
      await exportToPDF(printTemplateRef.current, {
        filename: `report-card-${user?.firstName}-${user?.lastName}-${effectiveReportCard.termName || selectedTermId}`,
        scale: 2,
      });
      toast({ title: 'Export Complete', description: 'Report card PDF has been downloaded.' });
    } catch (error: any) {
      toast({ title: 'Export Failed', description: error?.message || 'Could not generate the PDF.', variant: 'destructive' });
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportImage = async () => {
    if (!printTemplateRef.current || !effectiveReportCard) {
      toast({ title: 'Error', description: 'Please select a term first', variant: 'destructive' });
      return;
    }
    setIsExporting(true);
    try {
      toast({ title: 'Export Started', description: 'Generating image…' });
      await exportToImage(printTemplateRef.current, {
        filename: `report-card-${user?.firstName}-${user?.lastName}-${effectiveReportCard.termName || selectedTermId}`,
        scale: 2,
      });
      toast({ title: 'Export Complete', description: 'Report card image has been downloaded.' });
    } catch (error: any) {
      toast({ title: 'Export Failed', description: error?.message || 'Could not generate the image.', variant: 'destructive' });
    } finally {
      setIsExporting(false);
    }
  };

  const handlePrint = () => {
    if (!printTemplateRef.current) { window.print(); return; }
    printElement(printTemplateRef.current);
  };

  if (!user) return <div>Please log in to access your report card.</div>;

  // ── Derived data ─────────────────────────────────────────────────────────────

  const attendance = effectiveReportCard?.attendance || {
    timesSchoolOpened: 0, timesPresent: 0, timesAbsent: 0, attendancePercentage: 0,
  };

  const classStats = effectiveReportCard?.classStatistics || {
    highestScore: 0, lowestScore: 0, classAverage: 0,
    totalStudents: effectiveReportCard?.totalStudentsInClass || effectiveReportCard?.totalStudents || 0,
  };

  const affectiveTraits = effectiveReportCard?.affectiveTraits || {
    punctuality: 0, neatness: 0, attentiveness: 0,
    teamwork: 0, leadership: 0, assignments: 0, classParticipation: 0,
  };

  const psychomotorSkills = effectiveReportCard?.psychomotorSkills || {
    sports: 0, handwriting: 0, musicalSkills: 0, creativity: 0,
  };

  // Support both data structures: items (new blueprint) and subjects (legacy)
  const subjects = effectiveReportCard?.items || effectiveReportCard?.subjects || [];

  return (
    <RequireCompleteProfile feature="report cards and academic results">
      <div className="space-y-6 print:space-y-4" data-testid="student-report-card">

        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 print:hidden">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold">My Report Card</h1>
            <p className="text-muted-foreground">View your academic performance</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Select value={selectedSessionId} onValueChange={setSelectedSessionId}>
              <SelectTrigger className="w-44" data-testid="select-session">
                <SelectValue placeholder="Select Session" />
              </SelectTrigger>
              <SelectContent>
                {sessions.map((session) => (
                  <SelectItem key={session.id} value={String(session.id)}>
                    {session.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={selectedTermId} onValueChange={setSelectedTermId}>
              <SelectTrigger className="w-44" data-testid="select-term">
                <SelectValue placeholder="Select Term" />
              </SelectTrigger>
              <SelectContent>
                {sessionTerms.map((term) => (
                  <SelectItem key={term.id} value={String(term.id)}>
                    {term.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" onClick={handlePrint} disabled={isExporting || !effectiveReportCard} data-testid="button-print">
              <Printer className="w-4 h-4 mr-2" />
              Print
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button disabled={isExporting || !effectiveReportCard} data-testid="button-export">
                  {isExporting
                    ? <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    : <Download className="w-4 h-4 mr-2" />}
                  {isExporting ? 'Exporting…' : 'Export'}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={handleExportPDF} data-testid="menu-export-pdf">
                  <FileText className="w-4 h-4 mr-2" />
                  Export as PDF
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleExportImage} data-testid="menu-export-image">
                  <Image className="w-4 h-4 mr-2" />
                  Export as Image
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {loadingCalendar || !initialized ? (
          <Card>
            <CardContent className="text-center py-12">
              <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full mx-auto mb-4" />
              <p>Loading academic session…</p>
            </CardContent>
          </Card>
        ) : !selectedTermId ? (
          <Card>
            <CardContent className="text-center py-12">
              <Calendar className="w-16 h-16 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium mb-2">Select Session and Term</h3>
              <p className="text-muted-foreground">Please select an academic session and term to view your report card.</p>
            </CardContent>
          </Card>
        ) : isLoading ? (
          <Card>
            <CardContent className="text-center py-12">
              <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full mx-auto mb-4" />
              <p>Loading report card…</p>
            </CardContent>
          </Card>
        ) : !effectiveReportCard ? (
          <Card>
            <CardContent className="text-center py-12">
              <Clock className="w-16 h-16 mx-auto text-amber-500 mb-4" />
              <h3 className="text-lg font-medium mb-2">Report Card Not Published Yet</h3>
              <p className="text-muted-foreground mb-2">{(reportCard as any)?.message || 'Your report card for this term has not been published yet.'}</p>
              <p className="text-sm text-muted-foreground">Please check back later or contact your teacher.</p>
            </CardContent>
          </Card>
        ) : (
          <>
            {/* ── Shared on-screen view — same component used by teacher & admin ── */}
            <ProfessionalReportCard
              reportCard={{
                id: reportCard.id,
                studentId: user.id,
                studentName: effectiveReportCard.studentName || `${user.firstName} ${user.lastName}`,
                studentPhoto: effectiveReportCard.studentPhoto || user?.profileImageUrl,
                admissionNumber: effectiveReportCard.admissionNumber || studentDetails?.admissionNumber || 'N/A',
                className: effectiveReportCard.className || studentDetails?.className || 'N/A',
                classArm: effectiveReportCard.classArm,
                department: effectiveReportCard.department,
                isSSS: effectiveReportCard.isSSS,
                termName: effectiveReportCard.termName || effectiveReportCard.term?.name || 'N/A',
                academicSession: effectiveReportCard.academicSession || effectiveReportCard.termYear || '',
                dateOfBirth: studentDetails?.dateOfBirth
                  ? format(new Date(studentDetails.dateOfBirth), 'dd-MMM-yyyy')
                  : undefined,
                gender: user?.gender || studentDetails?.gender || '',
                averagePercentage: effectiveReportCard.averagePercentage || effectiveReportCard.summary?.averagePercentage || 0,
                overallGrade: effectiveReportCard.overallGrade || '-',
                position: effectiveReportCard.position || effectiveReportCard.classRank || 0,
                totalStudentsInClass: effectiveReportCard.totalStudentsInClass || effectiveReportCard.totalStudents || 0,
                totalScore: effectiveReportCard.totalScore,
                items: subjects.map((s: any) => ({
                  id: s.id ?? 0,
                  subjectId: s.subjectId ?? 0,
                  subjectName: s.subjectName,
                  subjectCode: s.subjectCode,
                  testScore: s.testScore ?? s.testWeightedScore ?? null,
                  testMaxScore: s.testMaxScore ?? 40,
                  testWeightedScore: s.testWeightedScore ?? s.testScore ?? null,
                  examScore: s.examScore ?? s.examWeightedScore ?? null,
                  examMaxScore: s.examMaxScore ?? 60,
                  examWeightedScore: s.examWeightedScore ?? s.examScore ?? null,
                  totalMarks: s.totalMarks ?? 100,
                  obtainedMarks: s.obtainedMarks ?? s.totalScore ?? 0,
                  percentage: s.percentage ?? (s.obtainedMarks ?? s.totalScore ?? 0),
                  grade: s.grade || '-',
                  remarks: getRemarkFromGrade(s.grade) || s.remarks || s.teacherRemarks || '',
                  subjectPosition: s.subjectPosition ?? null,
                })),
                teacherRemarks: effectiveReportCard.teacherRemarks || effectiveReportCard.teacherComment,
                principalRemarks: effectiveReportCard.principalRemarks || effectiveReportCard.principalComment,
                status: effectiveReportCard.status || 'published',
                generatedAt: effectiveReportCard.generatedAt,
                classStatistics: {
                  highestScore: classStats.highestScore,
                  lowestScore: classStats.lowestScore,
                  classAverage: classStats.classAverage,
                  totalStudents: classStats.totalStudents || reportCard.totalStudentsInClass || 0,
                },
                attendance,
                affectiveTraits,
                psychomotorSkills,
                teacherSignatureUrl: effectiveReportCard.teacherSignatureUrl ?? null,
                teacherSignedAt: effectiveReportCard.teacherSignedAt ?? null,
                teacherSignedBy: effectiveReportCard.teacherSignedBy ?? null,
                teacherName: effectiveReportCard.teacherName || '',
                principalSignatureUrl: effectiveReportCard.principalSignatureUrl ?? null,
                principalSignedAt: effectiveReportCard.principalSignedAt ?? null,
                principalSignedBy: effectiveReportCard.principalSignedBy ?? null,
                principalName: effectiveReportCard.principalName || '',
                dateIssued: format(new Date(), 'MMMM d, yyyy'),
              }}
              testWeight={40}
              examWeight={60}
              // Read-only for students — no editing callbacks
              canEditTeacherRemarks={false}
              canEditPrincipalRemarks={false}
              canEditSkills={false}
              // Page already shows its own print/export buttons above
              hideActionButtons={true}
            />
          </>
        )}

        {/* ── Hidden report card template for PDF/Image export ── */}
        {effectiveReportCard && (
          <div className="fixed left-[-9999px] top-0 z-[-1]">
            <ReportCardTemplate
              ref={printTemplateRef}
              reportCard={{
                studentName: effectiveReportCard.studentName || `${user?.firstName} ${user?.lastName}`,
                admissionNumber: effectiveReportCard.admissionNumber || studentDetails?.admissionNumber || 'N/A',
                className: effectiveReportCard.className || studentDetails?.className || 'N/A',
                classArm: effectiveReportCard.classArm,
                department: effectiveReportCard.department,
                isSSS: effectiveReportCard.isSSS,
                termName: effectiveReportCard.termName || effectiveReportCard.term?.name || 'N/A',
                academicSession: effectiveReportCard.academicSession || effectiveReportCard.termYear || '',
                averagePercentage: effectiveReportCard.averagePercentage || effectiveReportCard.summary?.averagePercentage || 0,
                overallGrade: effectiveReportCard.overallGrade || '-',
                position: effectiveReportCard.position || effectiveReportCard.classRank || 0,
                totalStudentsInClass: effectiveReportCard.totalStudentsInClass || effectiveReportCard.totalStudents || 0,
                items: subjects.map((s: any) => ({
                  subjectName: s.subjectName,
                  testScore: s.testScore ?? s.testWeightedScore ?? null,
                  examScore: s.examScore ?? s.examWeightedScore ?? null,
                  obtainedMarks: s.obtainedMarks ?? s.totalScore ?? 0,
                  grade: s.grade || '-',
                  remarks: getRemarkFromGrade(s.grade) || s.remarks || s.teacherRemarks,
                  subjectPosition: s.subjectPosition ?? null,
                })),
                teacherRemarks: effectiveReportCard.teacherRemarks || effectiveReportCard.teacherComment,
                principalRemarks: effectiveReportCard.principalRemarks || effectiveReportCard.principalComment,
                attendance,
                affectiveTraits,
                psychomotorSkills,
                studentPhoto: effectiveReportCard.studentPhoto || user?.profileImageUrl,
                gender: user?.gender || studentDetails?.gender || '',
                dateOfBirth: studentDetails?.dateOfBirth
                  ? format(new Date(studentDetails.dateOfBirth), 'dd-MMM-yyyy')
                  : '',
                age: calculateAge(studentDetails?.dateOfBirth),
                dateIssued: format(new Date(), 'dd-MMM-yyyy'),
                teacherSignatureUrl: effectiveReportCard.teacherSignatureUrl ?? null,
                principalSignatureUrl: effectiveReportCard.principalSignatureUrl ?? null,
                teacherName: effectiveReportCard.teacherName || '',
                principalName: effectiveReportCard.principalName || '',
              }}
              testWeight={40}
              examWeight={60}
            />
          </div>
        )}

      </div>
    </RequireCompleteProfile>
  );
}

import { useQuery } from '@tanstack/react-query';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { CheckCircle2, XCircle, Circle, FileText } from 'lucide-react';
import { apiRequest } from '@/lib/queryClient';
import { QuestionRichText } from '@/components/question/QuestionRichText';

interface AnswerSheetOption {
  id: number;
  optionText: string;
  isCorrect: boolean;
  orderNumber: number;
}

interface AnswerSheetQuestion {
  questionId: number;
  questionText: string;
  questionType: string;
  points: number;
  orderNumber: number;
  options: AnswerSheetOption[];
  answer: {
    textAnswer: string | null;
    selectedOptionId: number | null;
    isCorrect: boolean | null;
    pointsEarned: number;
    feedbackText: string | null;
  } | null;
}

interface AnswerSheetData {
  resultId: number;
  studentId: string;
  score: number | null;
  maxScore: number | null;
  grade: string | null;
  questions: AnswerSheetQuestion[];
}

interface AnswerSheetDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  resultId: number | null;
  studentName: string;
}

const OPTION_LABELS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function AnswerSheetDialog({ open, onOpenChange, resultId, studentName }: AnswerSheetDialogProps) {
  const { data, isLoading, isError } = useQuery<AnswerSheetData>({
    queryKey: ['/api/teacher/submissions', resultId, 'detail'],
    queryFn: async () => {
      const res = await apiRequest('GET', `/api/teacher/submissions/${resultId}/detail`);
      if (!res.ok) throw new Error('Failed to load answer sheet');
      return res.json();
    },
    enabled: open && !!resultId,
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Answer Sheet — {studentName}
          </DialogTitle>
          <DialogDescription>
            {data
              ? `Score: ${data.score ?? 0}/${data.maxScore ?? 0}${data.grade ? ` · Grade ${data.grade}` : ''}`
              : 'Review the student\'s selected answers and the expected answers.'}
          </DialogDescription>
        </DialogHeader>

        {isLoading && (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-xl" />)}
          </div>
        )}

        {isError && (
          <div className="py-12 text-center text-sm text-muted-foreground">
            Could not load the answer sheet. Please try again.
          </div>
        )}

        {!isLoading && !isError && data && (
          <div className="space-y-4">
            {data.questions.length === 0 && (
              <p className="py-10 text-center text-sm text-muted-foreground">No questions found for this exam.</p>
            )}
            {data.questions.map((question) => {
              const selectedId = question.answer?.selectedOptionId ?? null;
              const isCorrect = question.answer?.isCorrect ?? null;
              return (
                <div key={question.questionId} className="rounded-xl border border-border p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary">Q{question.orderNumber}</Badge>
                      <Badge variant="outline" className="capitalize">
                        {(question.questionType ?? '').replace(/_/g, ' ')}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-muted-foreground">
                        {question.answer?.pointsEarned ?? 0}/{question.points} pts
                      </span>
                      {isCorrect === true && <Badge className="bg-emerald-100 text-emerald-700 border-emerald-200">Correct</Badge>}
                      {isCorrect === false && <Badge variant="destructive">Incorrect</Badge>}
                      {isCorrect === null && <Badge variant="secondary">Pending</Badge>}
                    </div>
                  </div>

                  <QuestionRichText text={question.questionText} className="text-sm" as="div" />

                  {question.options.length > 0 ? (
                    <div className="space-y-2">
                      {question.options.map((option, index) => {
                        const isSelected = option.id === selectedId;
                        return (
                          <div
                            key={option.id}
                            className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${
                              option.isCorrect
                                ? 'border-emerald-300 bg-emerald-50 dark:bg-emerald-950/20'
                                : isSelected
                                  ? 'border-red-300 bg-red-50 dark:bg-red-950/20'
                                  : 'border-border'
                            }`}
                          >
                            {option.isCorrect ? (
                              <CheckCircle2 className="h-4 w-4 mt-0.5 text-emerald-600 flex-shrink-0" />
                            ) : isSelected ? (
                              <XCircle className="h-4 w-4 mt-0.5 text-red-500 flex-shrink-0" />
                            ) : (
                              <Circle className="h-4 w-4 mt-0.5 text-muted-foreground/40 flex-shrink-0" />
                            )}
                            <div className="min-w-0 flex-1">
                              <span className="font-semibold mr-1.5">{OPTION_LABELS[index] ?? index + 1}.</span>
                              <QuestionRichText text={option.optionText} as="span" className="inline text-sm" />
                            </div>
                            <div className="flex items-center gap-1 flex-shrink-0">
                              {isSelected && <Badge variant="outline" className="text-[10px]">Selected</Badge>}
                              {option.isCorrect && <Badge className="text-[10px] bg-emerald-100 text-emerald-700 border-emerald-200">Correct answer</Badge>}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-border bg-muted/30 p-3">
                      <p className="text-xs font-medium text-muted-foreground mb-1">Student's answer</p>
                      <p className="text-sm whitespace-pre-wrap">
                        {question.answer?.textAnswer?.trim() || 'No answer provided'}
                      </p>
                      {question.answer?.feedbackText && (
                        <p className="text-xs text-muted-foreground mt-2">
                          Feedback: {question.answer.feedbackText}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

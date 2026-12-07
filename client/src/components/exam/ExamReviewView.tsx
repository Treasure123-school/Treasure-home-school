import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation } from 'wouter';
import { apiRequest } from '@/lib/queryClient';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { ExamHeader } from '@/components/ExamHeader';
import { QuestionRichText } from '@/components/question/QuestionRichText';
import { QuestionImageDisplay } from '@/components/question/QuestionImageDisplay';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { ExamQuestion, QuestionOption } from '@shared/schema.pg';
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, Eye, Loader, XCircle } from 'lucide-react';

interface ReviewQuestionDetail {
  questionId: number;
  questionText: string;
  isCorrect: boolean | null;
  pointsAwarded: number;
  maxPoints: number;
  studentAnswer?: string;
  correctAnswer?: string;
  selectedOptionId?: number | null;
  correctOptionId?: number | null;
}

interface ReviewResult {
  examId: number;
  examTitle?: string;
  subjectName?: string;
  className?: string;
  questionDetails?: ReviewQuestionDetail[];
  showCorrectAnswers?: boolean;
  pendingManualGrading?: boolean;
  exam?: {
    id: number;
    title: string;
    subjectId?: number;
    classId?: number;
  };
}

function AnswerBox({
  label,
  answer,
  tone,
}: {
  label: string;
  answer: string;
  tone: 'correct' | 'incorrect' | 'neutral';
}) {
  return (
    <div
      className={cn(
        'rounded-lg border p-3 sm:p-4',
        tone === 'correct'
          ? 'border-green-200 bg-green-50 dark:border-green-800 dark:bg-green-900/20'
          : tone === 'incorrect'
            ? 'border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-900/20'
            : 'border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-900/40'
      )}
    >
      <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 leading-tight">
        <span className="sm:hidden">{label === 'Correct answer' ? 'Correct' : label === 'Your answer' ? 'Your ans.' : label}</span>
        <span className="hidden sm:inline">{label}</span>
      </p>
      <QuestionRichText
        as="div"
        className={cn(
          'text-[clamp(0.9rem,2.2vw,1.05rem)] leading-relaxed',
          tone === 'correct'
            ? 'text-green-700 dark:text-green-300'
            : tone === 'incorrect'
              ? 'text-red-700 dark:text-red-300'
              : 'text-gray-600 dark:text-gray-400'
        )}
        text={answer || 'No answer provided'}
      />
    </div>
  );
}

export function ExamReviewView({ examId }: { examId: number }) {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const [currentIndex, setCurrentIndex] = useState(0);

  const {
    data: result,
    isLoading: loadingResult,
    error: resultError,
  } = useQuery<ReviewResult>({
    queryKey: ['/api/exam-results/student', examId, 'review'],
    queryFn: async () => {
      const response = await apiRequest('GET', `/api/exam-results/student/${examId}`);
      if (!response.ok) {
        throw new Error('This result is not available for review.');
      }
      return response.json();
    },
    enabled: !!user?.id && !!examId,
    staleTime: 0,
    retry: 1,
  });

  const { data: questions = [], isLoading: loadingQuestions } = useQuery<ExamQuestion[]>({
    queryKey: ['/api/exam-questions', examId],
    enabled: !!examId,
  });

  const { data: options = [] } = useQuery<QuestionOption[]>({
    queryKey: ['/api/question-options/bulk', questions.map((q) => q.id).join(',')],
    queryFn: async () => {
      const ids = questions
        .filter((q) => q.questionType === 'multiple_choice')
        .map((q) => q.id)
        .join(',');
      if (!ids) return [];
      const response = await apiRequest('GET', `/api/question-options/bulk?questionIds=${ids}`);
      if (!response.ok) return [];
      return response.json();
    },
    enabled: questions.some((q) => q.questionType === 'multiple_choice'),
    staleTime: Infinity,
    gcTime: Infinity,
  });

  const details = useMemo(() => {
    const map = new Map<number, ReviewQuestionDetail>();
    (result?.questionDetails || []).forEach((detail) => map.set(detail.questionId, detail));
    return map;
  }, [result]);

  const currentQuestion = questions[currentIndex];
  const currentDetail = currentQuestion ? details.get(currentQuestion.id) : undefined;
  const currentOptions = useMemo(
    () =>
      currentQuestion
        ? options
            .filter((option) => option.questionId === currentQuestion.id)
            .sort((a, b) => a.orderNumber - b.orderNumber)
        : [],
    [options, currentQuestion]
  );
  const correctOptionId =
    currentDetail?.correctOptionId ?? currentOptions.find((option) => option.isCorrect)?.id ?? null;
  const selectedOptionId = currentDetail?.selectedOptionId ?? null;
  const correctCount = result?.questionDetails?.filter((detail) => detail.isCorrect === true).length ?? 0;
  const isMultipleChoice = currentQuestion?.questionType === 'multiple_choice';
  const canReview = !!result?.questionDetails?.length;

  const goBack = () => setLocation(`/portal/student/exam-results?examId=${examId}`);

  if (loadingResult || loadingQuestions) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="text-center">
          <Loader className="mx-auto h-10 w-10 animate-spin text-primary" />
          <p className="mt-3 text-sm text-muted-foreground">Loading answer review...</p>
        </div>
      </div>
    );
  }

  if (resultError || !result) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 dark:bg-slate-950">
        <div className="w-full max-w-md rounded-xl border bg-white p-6 text-center shadow-sm dark:bg-gray-900">
          <Eye className="mx-auto h-10 w-10 text-muted-foreground" />
          <h1 className="mt-3 text-lg font-semibold text-gray-900 dark:text-white">Review unavailable</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            This result is not available for review right now.
          </p>
          <Button className="mt-5" onClick={goBack}>
            Back to Results
          </Button>
        </div>
      </div>
    );
  }

  if (!canReview || !questions.length) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 dark:bg-slate-950">
        <div className="w-full max-w-md rounded-xl border bg-white p-6 text-center shadow-sm dark:bg-gray-900">
          <BookOpen className="mx-auto h-10 w-10 text-muted-foreground" />
          <h1 className="mt-3 text-lg font-semibold text-gray-900 dark:text-white">Answers not released</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Answer review is not available for this exam yet.
          </p>
          <Button className="mt-5" onClick={goBack}>
            Back to Results
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <ExamHeader
        subjectName={result.subjectName || result.examTitle || result.exam?.title || ''}
        className={result.className || ''}
        currentQuestion={currentIndex + 1}
        totalQuestions={questions.length}
        timeRemaining={null}
        studentName={`${user?.firstName || ''} ${user?.lastName || ''}`.trim()}
        studentInitials={`${user?.firstName?.[0] || ''}${user?.lastName?.[0] || ''}`.toUpperCase()}
        profileImageUrl={user?.profileImageUrl}
      />

      <div className="mx-auto max-w-5xl px-4 pb-10 pt-4 sm:px-6 sm:pt-6 lg:max-w-none lg:grid lg:grid-cols-[minmax(0,1fr)_280px] lg:gap-6 lg:items-start">
        <div className="lg:col-span-2 mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Button variant="outline" size="sm" onClick={goBack} className="shrink-0">
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Results
            </Button>
            <Badge className="bg-primary/10 text-primary hover:bg-primary/10 shrink-0">
              <Eye className="mr-1 h-3 w-3" />
              Review mode
            </Badge>
          </div>
          <Badge variant="outline" className="text-xs sm:text-sm">
            <CheckCircle2 className="mr-1 h-3.5 w-3.5 text-green-600" />
            {correctCount} of {questions.length} correct
          </Badge>
        </div>

        <div className="lg:min-w-0">
            {currentQuestion && (
              <div className="bg-white dark:bg-gray-800 rounded-lg border border-primary/30 dark:border-gray-700 shadow-md p-5 sm:p-7 md:p-9 mb-6">
                <div className="mb-5 sm:mb-7">
                  <div className="flex items-center justify-between mb-4 sm:mb-5 gap-3">
                    <h3 className="text-lg sm:text-xl md:text-2xl font-semibold text-gray-900 dark:text-white">
                      Question {currentIndex + 1}
                    </h3>
                    <Badge variant="outline" className="text-xs sm:text-sm shrink-0">
                      {currentDetail?.pointsAwarded ?? 0}/{currentDetail?.maxPoints ?? currentQuestion.points} pts
                    </Badge>
                  </div>
                  <p className="text-sm font-medium text-gray-500 dark:text-gray-400 mb-3">
                    {currentDetail?.isCorrect === true
                      ? 'Correct answer'
                      : currentDetail?.isCorrect === false
                        ? 'Incorrect answer'
                        : 'Pending teacher review'}
                  </p>

                {(currentQuestion as any).instructions && (
                  <p className="mb-3 whitespace-pre-wrap text-xs italic leading-relaxed text-gray-500 dark:text-gray-400 sm:text-sm">
                    {(currentQuestion as any).instructions}
                  </p>
                )}

                <QuestionRichText
                  as="div"
                  className="text-base sm:text-lg md:text-xl text-gray-800 dark:text-gray-200 leading-relaxed whitespace-pre-wrap"
                  text={currentQuestion.questionText}
                />

                {(currentQuestion as any).imageUrl && (
                  <QuestionImageDisplay
                    imageUrl={(currentQuestion as any).imageUrl}
                    alt={`Question ${currentIndex + 1} image`}
                  />
                )}
                </div>

                {isMultipleChoice ? (
                  <div className="mt-5 space-y-2.5 sm:space-y-3">
                    {currentOptions.length === 0 && (
                      <div className="grid gap-3 md:grid-cols-2">
                        <AnswerBox
                          label="Your answer"
                          answer={currentDetail?.studentAnswer || 'No answer provided'}
                          tone={currentDetail?.isCorrect === false ? 'incorrect' : 'neutral'}
                        />
                        <AnswerBox
                          label="Correct answer"
                          answer={currentDetail?.correctAnswer || 'Not available'}
                          tone="correct"
                        />
                      </div>
                    )}
                    {currentOptions.map((option, index) => {
                      const selected = selectedOptionId === option.id;
                      const correct = correctOptionId === option.id || option.isCorrect;
                      return (
                        <div
                          key={option.id}
                          className={cn(
                            'border rounded-lg p-4 sm:p-5 transition-colors',
                            correct
                              ? 'border-green-300 bg-green-50 dark:border-green-700 dark:bg-green-900/20'
                              : selected
                                ? 'border-red-300 bg-red-50 dark:border-red-700 dark:bg-red-900/20'
                                : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800'
                          )}
                        >
                          <div className="flex items-start space-x-3">
                            <span
                              className={cn(
                                'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                                correct
                                  ? 'bg-green-600 text-white'
                                  : selected
                                    ? 'bg-red-600 text-white'
                                    : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'
                              )}
                            >
                              {String.fromCharCode(65 + index)}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="text-base sm:text-lg md:text-xl text-gray-700 dark:text-gray-300 leading-relaxed">
                                <QuestionRichText as="span" text={option.optionText} />
                              </div>
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {selected && (
                                  <Badge variant="outline" className="border-red-300 text-[10px] sm:text-xs text-red-700 dark:text-red-300">
                                    <span className="sm:hidden">Yours</span><span className="hidden sm:inline">Your answer</span>
                                  </Badge>
                                )}
                                {correct && (
                                  <Badge className="bg-green-600 text-[10px] sm:text-xs text-white hover:bg-green-600">
                                    <CheckCircle2 className="mr-1 h-3 w-3" />
                                    <span className="sm:hidden">Correct</span><span className="hidden sm:inline">Correct answer</span>
                                  </Badge>
                                )}
                                {selected && !correct && (
                                  <Badge variant="destructive" className="text-[10px] sm:text-xs">
                                    <XCircle className="mr-1 h-3 w-3" />
                                    Incorrect
                                  </Badge>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    {currentOptions.length > 0 && !selectedOptionId && (
                      <p className="rounded-lg border border-dashed border-gray-300 bg-gray-50 p-3 text-sm text-gray-500 dark:border-gray-700 dark:bg-gray-900/40 dark:text-gray-400">
                        You did not select an answer for this question.
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="mt-5 grid gap-3 md:grid-cols-2">
                    <AnswerBox
                      label="Your answer"
                      answer={currentDetail?.studentAnswer || 'No answer provided'}
                      tone={
                        currentDetail?.isCorrect === true
                          ? 'correct'
                          : currentDetail?.isCorrect === false
                            ? 'incorrect'
                            : 'neutral'
                      }
                    />
                    <AnswerBox
                      label="Correct answer"
                      answer={currentDetail?.correctAnswer || 'Not available'}
                      tone="correct"
                    />
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-4 mt-2">
              <Button
                variant="outline"
                onClick={() => setCurrentIndex((index) => Math.max(0, index - 1))}
                disabled={currentIndex === 0}
                className="px-6 sm:px-8 py-3 sm:py-4 text-base sm:text-lg md:text-xl border-primary/40 hover:bg-primary/5 dark:border-primary/70 dark:hover:bg-primary/5"
              >
                ← Previous
              </Button>
              {currentIndex === questions.length - 1 ? (
                <Button onClick={goBack} className="px-6 sm:px-8 py-3 sm:py-4 text-base sm:text-lg md:text-xl">
                  Back to Results
                </Button>
              ) : (
                <Button
                  onClick={() => setCurrentIndex((index) => Math.min(questions.length - 1, index + 1))}
                  className="px-6 sm:px-8 py-3 sm:py-4 text-base sm:text-lg md:text-xl"
                >
                  Next →
                </Button>
              )}
            </div>
        </div>

        <div className="mt-6 lg:mt-0 lg:sticky lg:top-[72px] bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-4">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
              Questions
            </p>
            <div className="grid grid-cols-10 gap-2 sm:grid-cols-12 lg:grid-cols-5">
              {questions.map((question, index) => {
                const detail = details.get(question.id);
                const isCurrent = index === currentIndex;
                return (
                  <button
                    key={question.id}
                    type="button"
                    onClick={() => setCurrentIndex(index)}
                    className={cn(
                      'h-8 w-8 rounded text-xs font-semibold transition-colors',
                      isCurrent
                        ? 'bg-primary text-white ring-2 ring-primary/30'
                        : detail?.isCorrect === true
                          ? 'border border-green-300 bg-green-100 text-green-700 dark:border-green-700 dark:bg-green-900/30 dark:text-green-300'
                          : detail?.isCorrect === false
                            ? 'border border-red-300 bg-red-100 text-red-700 dark:border-red-700 dark:bg-red-900/30 dark:text-red-300'
                            : 'border border-gray-300 bg-gray-100 text-gray-600 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-300'
                    )}
                  >
                    {index + 1}
                  </button>
                );
              })}
            </div>
            <div className="mt-4 space-y-1.5 text-[11px] text-gray-500 dark:text-gray-400">
              <p className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-green-200 dark:bg-green-800" />
                Correct
              </p>
              <p className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-red-200 dark:bg-red-800" />
                Incorrect
              </p>
              <p className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-gray-200 dark:bg-gray-600" />
                Pending
              </p>
            </div>
          </div>
        </div>
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { useAcademicCalendar, type CalendarTerm } from '@/hooks/useAcademicCalendar';

export function useReportCardTermSelection() {
  const { allSessions, allTerms, currentSession, currentTerm, isLoading } = useAcademicCalendar();

  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [selectedTermId, setSelectedTermId] = useState<string>('');
  const [initialized, setInitialized] = useState(false);

  const sessions = useMemo(() => {
    return [...allSessions].sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)));
  }, [allSessions]);

  const getSessionTerms = (sessionId: number) => {
    const session = sessions.find((s) => s.id === sessionId);
    return allTerms
      .filter((t) => t.sessionId === sessionId || (!t.sessionId && session && t.year === session.year))
      .sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)));
  };

  const sessionTerms = useMemo(() => {
    const sid = Number(selectedSessionId);
    if (!Number.isFinite(sid)) return [] as CalendarTerm[];
    return getSessionTerms(sid);
  }, [selectedSessionId, allTerms, sessions]);

  useEffect(() => {
    if (isLoading || initialized) return;
    if (!sessions.length && !allTerms.length) return;

    const fallbackSession = currentSession
      ?? (currentTerm ? sessions.find((s) => s.id === currentTerm.sessionId || s.year === currentTerm.year) : null)
      ?? sessions[0]
      ?? null;

    if (fallbackSession) {
      setSelectedSessionId(String(fallbackSession.id));
      const terms = getSessionTerms(fallbackSession.id);
      const fallbackTerm = currentTerm && terms.some((t) => t.id === currentTerm.id)
        ? currentTerm
        : terms[0] ?? null;
      if (fallbackTerm) setSelectedTermId(String(fallbackTerm.id));
    } else if (currentTerm) {
      setSelectedTermId(String(currentTerm.id));
    }

    setInitialized(true);
  }, [isLoading, initialized, sessions, allTerms, currentSession, currentTerm]);

  const handleSessionChange = (sessionId: string) => {
    setSelectedSessionId(sessionId);
    const sid = Number(sessionId);
    const terms = Number.isFinite(sid) ? getSessionTerms(sid) : [];
    const nextCurrent = currentTerm && terms.some((t) => t.id === currentTerm.id) ? currentTerm : terms[0];
    setSelectedTermId(nextCurrent ? String(nextCurrent.id) : '');
  };

  return {
    sessions,
    allTerms,
    sessionTerms,
    selectedSessionId,
    selectedTermId,
    setSelectedSessionId: handleSessionChange,
    setSelectedTermId,
    currentSession,
    currentTerm,
    isLoading,
    initialized,
  };
}

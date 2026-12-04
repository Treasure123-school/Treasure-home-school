import { useLocation, useSearch } from 'wouter';
import { ChevronRight, Home } from 'lucide-react';
import { Link } from 'wouter';

interface BreadcrumbSegment {
  label: string;
  href?: string;
}

type RouteEntry = {
  pattern: RegExp | string;
  crumbs: BreadcrumbSegment[];
};

function buildRouteTable(): RouteEntry[] {
  return [
    // ── Student ──────────────────────────────────────────────────────
    { pattern: '/portal/student', crumbs: [{ label: 'Dashboard' }] },
    { pattern: '/portal/student/grades', crumbs: [{ label: 'Dashboard', href: '/portal/student' }, { label: 'Gradebook' }] },
    { pattern: '/portal/student/exam-results', crumbs: [{ label: 'Dashboard', href: '/portal/student' }, { label: 'Exam Results' }] },
    { pattern: '/portal/student/announcements', crumbs: [{ label: 'Dashboard', href: '/portal/student' }, { label: 'Announcements' }] },
    { pattern: '/portal/student/attendance', crumbs: [{ label: 'Dashboard', href: '/portal/student' }, { label: 'Attendance' }] },
    { pattern: '/portal/student/messages', crumbs: [{ label: 'Dashboard', href: '/portal/student' }, { label: 'Messages' }] },
    { pattern: '/portal/student/report-card', crumbs: [{ label: 'Dashboard', href: '/portal/student' }, { label: 'Report Card' }] },
    { pattern: '/portal/student/profile', crumbs: [{ label: 'Dashboard', href: '/portal/student' }, { label: 'Profile' }] },
    { pattern: '/portal/student/gallery', crumbs: [{ label: 'Dashboard', href: '/portal/student' }, { label: 'Gallery' }] },
    { pattern: '/portal/student/study-resources', crumbs: [{ label: 'Dashboard', href: '/portal/student' }, { label: 'Study Resources' }] },
    { pattern: '/portal/student/subjects', crumbs: [{ label: 'Dashboard', href: '/portal/student' }, { label: 'Subjects' }] },
    { pattern: '/portal/student/scheme-of-work', crumbs: [{ label: 'Dashboard', href: '/portal/student' }, { label: 'Scheme of Work' }] },
    { pattern: '/portal/student/timetable', crumbs: [{ label: 'Dashboard', href: '/portal/student' }, { label: 'Timetable' }] },
    { pattern: '/portal/student/assignments', crumbs: [{ label: 'Dashboard', href: '/portal/student' }, { label: 'Assignments' }] },
    { pattern: '/portal/student/library', crumbs: [{ label: 'Dashboard', href: '/portal/student' }, { label: 'Library' }] },
    { pattern: '/portal/student/help', crumbs: [{ label: 'Dashboard', href: '/portal/student' }, { label: 'Help & Support' }] },
    { pattern: '/portal/student/extracurricular', crumbs: [{ label: 'Dashboard', href: '/portal/student' }, { label: 'Extracurricular' }] },
    { pattern: '/portal/student/forum', crumbs: [{ label: 'Dashboard', href: '/portal/student' }, { label: 'Discussion Forum' }] },
    { pattern: '/portal/student/calendar', crumbs: [{ label: 'Dashboard', href: '/portal/student' }, { label: 'School Calendar' }] },
    { pattern: '/portal/student/events', crumbs: [{ label: 'Dashboard', href: '/portal/student' }, { label: 'Events' }] },
    { pattern: '/portal/student/exams', crumbs: [{ label: 'Dashboard', href: '/portal/student' }, { label: 'Exams' }] },
    { pattern: '/portal/student/notifications', crumbs: [{ label: 'Dashboard', href: '/portal/student' }, { label: 'Notifications' }] },
    { pattern: '/portal/student/change-password', crumbs: [{ label: 'Dashboard', href: '/portal/student' }, { label: 'Profile', href: '/portal/student/profile' }, { label: 'Change Password' }] },
    { pattern: /^\/portal\/student\/lesson-notes\/[^/]+$/, crumbs: [{ label: 'Dashboard', href: '/portal/student' }, { label: 'Scheme of Work', href: '/portal/student/scheme-of-work' }, { label: 'Lesson Note' }] },

    // ── Teacher ──────────────────────────────────────────────────────
    { pattern: '/portal/teacher', crumbs: [{ label: 'Dashboard' }] },
    { pattern: /^\/portal\/teacher\/classes\/[^/]+$/, crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'My Classes', href: '/portal/teacher/classes' }, { label: 'Class Detail' }] },
    { pattern: '/portal/teacher/classes', crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'My Classes' }] },
    { pattern: '/portal/teacher/attendance', crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'Attendance' }] },
    { pattern: '/portal/teacher/profile', crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'Profile' }] },
    { pattern: '/portal/teacher/profile-assignments', crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'Assignment Overview' }] },
    { pattern: '/portal/teacher/exams', crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'Exam System' }] },
    { pattern: '/portal/teacher/exams/manage', crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'Exam System' }] },
    { pattern: '/portal/teacher/grading-queue', crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'Assessment Review' }] },
    { pattern: '/portal/teacher/exam-analytics', crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'Exam Analytics' }] },
    { pattern: '/portal/teacher/question-bank', crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'Question Bank' }] },
    { pattern: '/portal/teacher/syllabus-topics', crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'Syllabus Topics' }] },
    { pattern: '/portal/teacher/report-cards', crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'Report Cards' }] },
    { pattern: '/portal/teacher/timetable', crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'Timetable' }] },
    { pattern: '/portal/teacher/messages', crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'Messages' }] },
    { pattern: '/portal/teacher/announcements', crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'Announcements' }] },
    { pattern: '/portal/teacher/calendar', crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'School Calendar' }] },
    { pattern: '/portal/teacher/events', crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'Events' }] },
    { pattern: /^\/portal\/teacher\/results\/class\/[^/]+$/, crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'Results', href: '/portal/teacher/classes' }, { label: 'Class Results' }] },
    { pattern: /^\/portal\/teacher\/results\/exam\/[^/]+$/, crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'Results' }, { label: 'Exam Results' }] },
    { pattern: '/portal/teacher/notifications', crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'Notifications' }] },
    { pattern: '/portal/teacher/change-password', crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'Profile', href: '/portal/teacher/profile' }, { label: 'Change Password' }] },
    { pattern: '/portal/teacher/lesson-notes', crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'My Lesson Notes' }] },
    { pattern: '/portal/teacher/lesson-notes/editor/new', crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'My Lesson Notes', href: '/portal/teacher/lesson-notes' }, { label: 'New Note' }] },
    { pattern: '/portal/teacher/lesson-notes/create', crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'My Lesson Notes', href: '/portal/teacher/lesson-notes' }, { label: 'Create Note' }] },
    { pattern: /^\/portal\/teacher\/lesson-notes\/edit\/[^/]+$/, crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'My Lesson Notes', href: '/portal/teacher/lesson-notes' }, { label: 'Edit Note' }] },
    { pattern: /^\/portal\/teacher\/lesson-notes\/view\/[^/]+$/, crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'My Lesson Notes', href: '/portal/teacher/lesson-notes' }, { label: 'View Note' }] },
    { pattern: /^\/portal\/teacher\/lesson-notes\/preview\/[^/]+$/, crumbs: [{ label: 'Dashboard', href: '/portal/teacher' }, { label: 'My Lesson Notes', href: '/portal/teacher/lesson-notes' }, { label: 'Preview Note' }] },

    // ── Admin ────────────────────────────────────────────────────────
    { pattern: '/portal/admin', crumbs: [{ label: 'Dashboard' }] },
    { pattern: '/portal/admin/students/promotion', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Student Management' }, { label: 'Student Promotion & Rollover' }] },
    { pattern: '/portal/admin/students', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Student Management' }, { label: 'All Students' }] },
    { pattern: '/portal/admin/student-subjects', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Student Management' }, { label: 'Student Subject Assignments' }] },
    { pattern: '/portal/admin/parents', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Parents & Guardians' }] },
    { pattern: '/portal/admin/teachers', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Staff Management' }, { label: 'Teachers' }] },
    { pattern: '/portal/admin/teacher-assignments', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Staff Management' }, { label: 'Teacher-Class-Subject Assignments' }] },
    { pattern: '/portal/admin/job-vacancies', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Staff Management' }, { label: 'Job Vacancies & Applications' }] },
    { pattern: '/portal/admin/classes', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Academics' }, { label: 'Classes' }] },
    { pattern: '/portal/admin/subjects', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Academics' }, { label: 'Subjects' }] },
    { pattern: '/portal/admin/subject-manager/assign-teachers', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Staff Management' }, { label: 'Assign Subject Teachers' }] },
    { pattern: '/portal/admin/subject-manager/unified-assignment', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Academics' }, { label: 'Subject Setup (Unified Assignment)' }] },
    { pattern: '/portal/admin/subject-manager/subjects', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Academics' }, { label: 'Subjects' }] },
    { pattern: '/portal/admin/academic-terms', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Academics' }, { label: 'Academic Terms' }] },
    { pattern: '/portal/admin/syllabus-topics', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Academics' }, { label: 'Scheme of Work (Syllabus Topics)' }] },
    { pattern: '/portal/admin/academics/curriculum', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Academics' }, { label: 'Curriculum Template Library' }] },
    { pattern: '/portal/admin/curriculum-library', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Academics' }, { label: 'Curriculum Template Library' }] },
    { pattern: '/portal/admin/lesson-note-library', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Academics' }, { label: 'Lesson Note Library' }] },
    { pattern: '/portal/admin/lesson-notes/create', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Academics' }, { label: 'Lesson Notes Review', href: '/portal/admin/lesson-notes' }, { label: 'Create Note' }] },
    { pattern: '/portal/admin/lesson-notes/editor/new', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Academics' }, { label: 'Lesson Notes Review', href: '/portal/admin/lesson-notes' }, { label: 'New Note' }] },
    { pattern: /^\/portal\/admin\/lesson-notes\/edit\/[^/]+$/, crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Academics' }, { label: 'Lesson Notes Review', href: '/portal/admin/lesson-notes' }, { label: 'Edit Note' }] },
    { pattern: /^\/portal\/admin\/lesson-notes\/preview\/[^/]+$/, crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Academics' }, { label: 'Lesson Notes Review', href: '/portal/admin/lesson-notes' }, { label: 'Preview Note' }] },
    { pattern: /^\/portal\/admin\/lesson-notes\/view\/[^/]+$/, crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Academics' }, { label: 'Lesson Notes Review', href: '/portal/admin/lesson-notes' }, { label: 'View Note' }] },
    { pattern: /^\/portal\/admin\/lesson-notes\/[^/]+$/, crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Academics' }, { label: 'Lesson Notes Review', href: '/portal/admin/lesson-notes' }, { label: 'View Note' }] },
    { pattern: '/portal/admin/lesson-notes', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Academics' }, { label: 'Lesson Notes Review' }] },
    { pattern: '/portal/admin/attendance', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Attendance & Timetable' }, { label: 'Attendance' }] },
    { pattern: '/portal/admin/academics/timetable', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Attendance & Timetable' }, { label: 'Timetable' }] },
    { pattern: '/portal/admin/exams/manage', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Assessments & Results' }, { label: 'Exam & Assessment Management' }] },
    { pattern: '/portal/admin/exams/overview', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Assessments & Results' }, { label: 'Exam Overview & Analytics' }] },
    { pattern: /^\/portal\/admin\/exams\/analysis\/[^/]+$/, crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Assessments & Results' }, { label: 'Exam Overview & Analytics', href: '/portal/admin/exams/overview' }, { label: 'Exam Detail' }] },
    { pattern: '/portal/admin/question-bank', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Assessments & Results' }, { label: 'Question Bank' }] },
    { pattern: '/portal/admin/exam-sessions', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Assessments & Results' }, { label: 'Exam Sessions' }] },
    { pattern: '/portal/admin/exam-reports', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Assessments & Results' }, { label: 'Exam Reports' }] },
    { pattern: '/portal/admin/results/publishing', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Assessments & Results' }, { label: 'Report Card Publishing' }] },
    { pattern: '/portal/admin/comment-templates', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Assessments & Results' }, { label: 'Report Comment Templates' }] },
    { pattern: '/portal/admin/billing-items', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Finance & Billing' }, { label: 'Fee Items' }] },
    { pattern: '/portal/admin/billing-payments', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Finance & Billing' }, { label: 'Payment Records' }] },
    { pattern: '/portal/admin/billing-outstanding', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Finance & Billing' }, { label: 'Outstanding Balances' }] },
    { pattern: '/portal/admin/billing-reports', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Finance & Billing' }, { label: 'Financial Reports' }] },
    { pattern: '/portal/admin/messages', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Communication & Calendar' }, { label: 'Messages' }] },
    { pattern: '/portal/admin/announcements', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Communication & Calendar' }, { label: 'Announcements' }] },
    { pattern: '/portal/admin/calendar', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Communication & Calendar' }, { label: 'School Calendar' }] },
    { pattern: '/portal/admin/events', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Communication & Calendar' }, { label: 'Events' }] },
    { pattern: '/portal/admin/homepage-management', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Website & Content' }, { label: 'Homepage Management' }] },
    { pattern: '/portal/admin/website/gallery', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Website & Content' }, { label: 'Gallery Management' }] },
    { pattern: '/portal/admin/website/news', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Website & Content' }, { label: 'News & Blog' }] },
    { pattern: '/portal/admin/website/faq', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Website & Content' }, { label: 'FAQ' }] },
    { pattern: '/portal/admin/website/about', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Website & Content' }, { label: 'About Page' }] },
    { pattern: '/portal/admin/website/contact-inbox', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Website & Content' }, { label: 'Contact Inbox' }] },
    { pattern: '/portal/admin/website/admissions', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Website & Content' }, { label: 'Admissions' }] },
    { pattern: '/portal/admin/website', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Website & Content' }, { label: 'Website Overview' }] },
    { pattern: '/portal/admin/reports', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Reports & Monitoring' }, { label: 'Academic Reports & Analytics' }] },
    { pattern: '/portal/admin/online-users', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Reports & Monitoring' }, { label: 'Online Users & Live Activity' }] },
    { pattern: '/portal/admin/audit-logs', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Reports & Monitoring' }, { label: 'Audit Logs' }] },
    { pattern: '/portal/admin/users', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'System & Security' }, { label: 'All User Accounts' }] },
    { pattern: '/portal/admin/performance', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'System & Security' }, { label: 'System Performance Monitoring' }] },
    { pattern: '/portal/admin/recovery-tools', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'System & Security' }, { label: 'Recovery Tools' }] },
    { pattern: '/portal/admin/settings', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Settings' }] },
    { pattern: '/portal/admin/profile', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Profile' }] },
    { pattern: '/portal/admin/notifications', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Notifications' }] },
    { pattern: '/portal/admin/change-password', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Profile', href: '/portal/admin/profile' }, { label: 'Change Password' }] },
    { pattern: '/portal/admin/gallery', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Website & Content' }, { label: 'Gallery Management' }] },
    { pattern: '/portal/admin/exams', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Assessments & Results' }, { label: 'Exam & Assessment Management' }] },
    { pattern: '/portal/exam-sessions', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Assessments & Results' }, { label: 'Exam Sessions' }] },
    { pattern: '/portal/exam-reports', crumbs: [{ label: 'Dashboard', href: '/portal/admin' }, { label: 'Assessments & Results' }, { label: 'Exam Reports' }] },

    // ── Parent ───────────────────────────────────────────────────────
    { pattern: '/portal/parent', crumbs: [{ label: 'Dashboard' }] },
    { pattern: '/portal/parent/reports', crumbs: [{ label: 'Dashboard', href: '/portal/parent' }, { label: 'Report Cards' }] },
    { pattern: '/portal/parent/attendance', crumbs: [{ label: 'Dashboard', href: '/portal/parent' }, { label: 'Attendance' }] },
    { pattern: '/portal/parent/grades', crumbs: [{ label: 'Dashboard', href: '/portal/parent' }, { label: 'Grades' }] },
    { pattern: '/portal/parent/profile', crumbs: [{ label: 'Dashboard', href: '/portal/parent' }, { label: 'Profile' }] },
    { pattern: '/portal/parent/calendar', crumbs: [{ label: 'Dashboard', href: '/portal/parent' }, { label: 'School Calendar' }] },
    { pattern: '/portal/parent/events', crumbs: [{ label: 'Dashboard', href: '/portal/parent' }, { label: 'Events' }] },
    { pattern: '/portal/parent/messages', crumbs: [{ label: 'Dashboard', href: '/portal/parent' }, { label: 'Messages' }] },
    { pattern: '/portal/parent/change-password', crumbs: [{ label: 'Dashboard', href: '/portal/parent' }, { label: 'Profile', href: '/portal/parent/profile' }, { label: 'Change Password' }] },
    { pattern: '/portal/parent/notifications', crumbs: [{ label: 'Dashboard', href: '/portal/parent' }, { label: 'Notifications' }] },

    // ── Super Admin ──────────────────────────────────────────────────
    { pattern: '/portal/superadmin/change-password', crumbs: [{ label: 'Dashboard', href: '/portal/superadmin' }, { label: 'Profile', href: '/portal/superadmin/profile' }, { label: 'Change Password' }] },
    { pattern: '/portal/superadmin/notifications', crumbs: [{ label: 'Dashboard', href: '/portal/superadmin' }, { label: 'Notifications' }] },
  ];
}

function matchRoute(pathname: string): BreadcrumbSegment[] | null {
  const table = buildRouteTable();
  for (const entry of table) {
    if (entry.pattern instanceof RegExp) {
      if (entry.pattern.test(pathname)) return entry.crumbs;
    } else {
      if (pathname === entry.pattern) return entry.crumbs;
    }
  }
  return null;
}

function getParentHref(crumbs: BreadcrumbSegment[]): string | null {
  for (let i = crumbs.length - 2; i >= 0; i--) {
    if (crumbs[i].href) return crumbs[i].href!;
  }
  return null;
}

export default function PortalBreadcrumb() {
  const [location] = useLocation();
  const search = useSearch();

  // Dynamically override preview-note crumbs when reached from the editor
  function resolvecrumbs(): BreadcrumbSegment[] | null {
    const base = matchRoute(location);
    if (!base) return null;

    const params = new URLSearchParams(search);
    const from = params.get('from');

    // /portal/(admin|teacher)/lesson-notes/preview/:id?from=edit|create
    const previewMatch = location.match(/^(\/portal\/(?:admin|teacher))\/lesson-notes\/preview\/([^/?]+)/);
    if (previewMatch && (from === 'edit' || from === 'create')) {
      const portalBase = previewMatch[1];
      const noteId = previewMatch[2];
      const listLabel  = portalBase.includes('admin') ? 'Lesson Notes Review' : 'My Lesson Notes';
      const listHref   = `${portalBase}/lesson-notes`;
      const parentLabel = from === 'edit' ? 'Edit Note' : 'Create Note';
      const parentHrefVal = from === 'edit'
        ? `${portalBase}/lesson-notes/edit/${noteId}`
        : `${portalBase}/lesson-notes/create`;
      return [
        { label: 'Dashboard',   href: portalBase },
        { label: listLabel,     href: listHref },
        { label: parentLabel,   href: parentHrefVal },
        { label: 'Preview Note' },
      ];
    }

    return base;
  }

  const crumbs = resolvecrumbs();
  if (!crumbs || crumbs.length <= 1) return null;

  const parentHref = getParentHref(crumbs);

  return (
    <nav
      aria-label="Breadcrumb"
      className="flex items-center gap-2 mb-4 sm:mb-5"
      data-testid="breadcrumb-nav"
    >
      {/* Breadcrumb trail */}
      <ol className="flex items-center gap-1 overflow-hidden min-w-0" aria-label="breadcrumb">
        <li className="flex-shrink-0 hidden sm:flex items-center">
          <Home className="h-3.5 w-3.5 text-muted-foreground" />
        </li>
        {crumbs.map((crumb, index) => {
          const isLast = index === crumbs.length - 1;
          const isFirst = index === 0;
          return (
            <li key={index} className={`flex items-center gap-1 ${isLast ? 'min-w-0' : 'flex-shrink-0'} ${isFirst ? 'hidden sm:flex' : 'flex'}`}>
              {(index > 0 || !isFirst) && (
                <ChevronRight className="h-3 w-3 text-muted-foreground/50 flex-shrink-0" />
              )}
              {isLast || !crumb.href ? (
                <span
                  className={`text-xs font-medium truncate ${isLast ? 'text-foreground' : 'text-muted-foreground'}`}
                  aria-current={isLast ? 'page' : undefined}
                >
                  {crumb.label}
                </span>
              ) : (
                <Link
                  href={crumb.href}
                  className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors hover:underline underline-offset-2 flex-shrink-0"
                >
                  {crumb.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

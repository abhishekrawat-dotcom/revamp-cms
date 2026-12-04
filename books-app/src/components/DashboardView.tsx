import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  BarChart3,
  BookOpen,
  Clock,
  Cloud,
  Copy,
  Download,
  FileArchive,
  FilePlus2,
  FolderOpen,
  LayoutGrid,
  ArrowLeft,
  Loader2,
  Lock,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { BookSummary } from '../types/bookstudio';
import { formatMeasurement } from '../engines/dimensionEngine';
import { BUILTIN_BOOK_TEMPLATES } from '../data/bookTemplates';
import { PREMIUM_BOOK_TEMPLATES } from '../data/premiumTemplates';
import { groupByCategory } from '../engines/templateLibrary';

/* the premium templates by the library's four groups, in the brief's order: "5 Luxury & Premium Editorial" … */
const PREMIUM_GROUPS = groupByCategory(PREMIUM_BOOK_TEMPLATES);
const BASIC_COUNT = BUILTIN_BOOK_TEMPLATES.length - PREMIUM_BOOK_TEMPLATES.length;
import { loadAccess, mountAccountMenu, type EventSphereAccess, type SignedInUser } from '../services/api';

/* the welcome block's words for each Books role (the owner, 30 Nov 2026: someone given Books only lands here) */
const ROLE_NAME: Record<'designer' | 'content', string> = { designer: 'Designer', content: 'Content editor' };
const ROLE_LINE: Record<'designer' | 'content', string> = {
  designer: 'You can start, design and export books.',
  content: 'You can change pages, text, photos and charts, not the design.',
};
/** "Asha Rao" -> Asha; no name -> from the address ("asha.rao@…" -> Asha); '' when neither says */
export function firstNameOf(user: SignedInUser | null): string {
  if (!user) return '';
  const fromName = String(user.displayName || '').trim().split(/\s+/)[0] || '';
  const raw = fromName || String(user.email || '').split('@')[0].split(/[._\-+0-9]+/).filter(Boolean)[0] || '';
  return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : '';
}
/** the last `n` books this person saved (the list's updatedBy is the saver's address), newest first */
export function lastEditedBy(projects: BookSummary[], email: string, n = 3): BookSummary[] {
  const me = String(email || '').trim().toLowerCase();
  if (!me) return [];
  return projects
    .filter((p) => String(p.updatedBy || '').toLowerCase() === me)
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
    .slice(0, n);
}

interface DashboardViewProps {
  projects: BookSummary[];
  activeProjectId: string | null;
  user: SignedInUser | null;
  /** this person's Books role (null until it is known) */
  role: 'designer' | 'content' | null;
  /** false for a Content editor (and until the role is known): starting, copying, archiving and deleting books are a Designer's */
  canDesign: boolean;
  /** the server's sentence for a person without Books (403 'no-books'): shown instead of everything else */
  accessError: string;
  /** the list is still being read, or could not be (the sentence to show) */
  loading: boolean;
  loadError: string;
  onRetryLoad: () => void;
  /** a book being opened, copied or backed up: its card shows that */
  busyId: string | null;
  /** what that card says ('' while the book is being opened: its Open button says so) */
  busyText: string;
  /** a backup being opened: how far it is (null: none) */
  restoring: string | null;
  /** "Open a backup": a .bookstudio.zip made a new book (a Designer's) */
  onOpenBackup: (file: File) => void;
  onDownloadBackup: (projectId: string) => void;
  onOpenProject: (projectId: string) => void;
  onCreateBlankBook: () => void;
  onOpenTemplateUpload: () => void;
  onOpenBookTemplates: () => void;
  onOpenInfographicsLibrary: () => void;
  onDuplicateProject: (projectId: string) => void;
  onToggleArchiveProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  projects,
  activeProjectId,
  user,
  role,
  canDesign,
  accessError,
  onOpenProject,
  onCreateBlankBook,
  onOpenTemplateUpload,
  onOpenBookTemplates,
  onOpenInfographicsLibrary,
  onDuplicateProject,
  onToggleArchiveProject,
  onDeleteProject,
  loading,
  loadError,
  onRetryLoad,
  busyId,
  busyText,
  restoring,
  onOpenBackup,
  onDownloadBackup,
}) => {
  const accountRef = useRef<HTMLSpanElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => mountAccountMenu(accountRef.current), []);
  /* this person's EventSphere access: someone with Books only gets no way back to the events side (it is not theirs);
     until it is known the arrow is not shown either */
  const [access, setAccess] = useState<EventSphereAccess | null>(null);
  useEffect(() => {
    let live = true;
    void loadAccess().then((a) => {
      if (live) setAccess(a);
    });
    return () => {
      live = false;
    };
  }, []);
  const showEventsLink = access !== null && !access.booksOnly;
  /* without Events, the way to their other products (Settings › Access products): the speaker or sponsor pages */
  const otherProducts = access !== null && access.booksOnly
    ? ([['speakers', 'Speakers', '/people.html?kind=speakers'], ['sponsors', 'Sponsors', '/people.html?kind=sponsors']] as const).filter(([id]) => access.products.includes(id))
    : [];
  const firstName = firstNameOf(user);
  const inProgressCount = projects.filter((p) => p.status !== 'archived').length;
  const archivedCount = projects.length - inProgressCount;
  const recent = useMemo(() => lastEditedBy(projects, user ? user.email : ''), [projects, user]);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<'active' | 'archived'>('active');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      const statusOk =
        filterStatus === 'archived' ? p.status === 'archived' : p.status !== 'archived';
      const qOk =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.subtitle.toLowerCase().includes(q);
      return statusOk && qOk;
    });
  }, [projects, search, filterStatus]);

  return (
    <div className="min-h-screen bg-[#121214] text-[#ECEAE4] flex flex-col">
      {/* Top Studio Header */}
      <header className="h-14 border-b border-white/[0.08] bg-[#18181B] px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {showEventsLink && (
            <a
              href="/Event_Listing.html"
              title="Back to EventSphere's events"
              aria-label="Back to EventSphere's events"
              className="p-1.5 -ml-1.5 text-[#A19E95] hover:text-white hover:bg-white/[0.06] rounded"
            >
              <ArrowLeft className="w-4 h-4" />
            </a>
          )}
          <span className="font-display text-lg font-semibold tracking-wide text-[#ECEAE4]">
            BOOKSTUDIO
          </span>
          {otherProducts.length > 0 && (
            <nav aria-label="Your other products" className="flex items-center gap-1">
              {otherProducts.map(([id, label, href]) => (
                <a key={id} href={href} className="px-2 py-1 text-xs text-[#A19E95] hover:text-white hover:bg-white/[0.06] rounded">
                  {label}
                </a>
              ))}
            </nav>
          )}
          <span className="text-white/20">·</span>
          <span className="text-xs text-[#98958D]">
            InDesign-Class Book, Executive Report & Vector Infographic Publishing Studio
          </span>
        </div>

        <div className="flex items-center gap-3">
          {activeProjectId && (
            <button
              onClick={() => onOpenProject(activeProjectId)}
              className="px-3 py-1.5 text-xs text-[#D7D4CC] hover:text-white bg-[#232329] hover:bg-[#2C2C34] border border-white/[0.08] rounded transition-colors cursor-pointer"
            >
              Return to Active Studio
            </button>
          )}
          {role === 'content' && (
            <span
              title="You can change words, photos in their frames, infographic data, captions and pages, and export. The design is set by a Designer."
              className="px-2 py-0.5 text-[11px] font-medium text-[#E6CFA5] bg-[#26231D] border border-[#C6A26B]/40 rounded"
            >
              Content editor
            </span>
          )}
          <span className="flex items-center gap-2 text-xs text-[#A19E95]" title="Books are kept in EventSphere">
            <Cloud className="w-3.5 h-3.5 text-[#8AA678]" />
            <span className="hidden sm:inline">{user ? user.email : ''}</span>
          </span>
          <span ref={accountRef} data-rv-account-host />
        </div>
      </header>

      {accessError ? (
        <main className="flex-1 max-w-xl w-full mx-auto px-6 py-24">
          <div role="alert" className="p-6 bg-[#18181B] border border-white/[0.1] rounded-md text-center space-y-3">
            <Lock className="w-6 h-6 text-[#C6A26B] mx-auto" />
            <p className="text-sm text-[#ECEAE4] leading-relaxed">{accessError}</p>
          </div>
        </main>
      ) : (
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8 space-y-10">
        {/* Welcome: who they are in Books, the team's books at a glance, and the last books they edited */}
        {role !== null && (
          <section
            aria-labelledby="bk-welcome"
            className="p-5 bg-[#18181B] border border-white/[0.08] rounded-md grid grid-cols-1 lg:grid-cols-[minmax(0,1.2fr)_auto_minmax(0,1.4fr)] gap-5 lg:gap-8 items-start"
          >
            <div className="space-y-1.5 min-w-0">
              <h1 id="bk-welcome" className="font-display text-xl sm:text-2xl font-medium text-[#F4F1EA] break-words">
                {firstName ? `Welcome, ${firstName}` : 'Welcome'}
              </h1>
              <p className="text-xs text-[#D7D4CC] leading-relaxed">
                <span className="font-medium text-[#E6CFA5]">{ROLE_NAME[role]}</span> · {ROLE_LINE[role]}
              </p>
            </div>

            <div className="flex gap-3" aria-label="The team's books">
              <button
                onClick={() => setFilterStatus('active')}
                className="min-w-[96px] px-3 py-2 text-left bg-[#1E1E22] hover:bg-[#26262C] border border-white/[0.08] rounded cursor-pointer"
              >
                <span className="block font-mono-tabular text-lg text-[#F4F1EA]">{loading ? '–' : inProgressCount}</span>
                <span className="block text-[11px] text-[#98958D]">In progress</span>
              </button>
              <button
                onClick={() => setFilterStatus('archived')}
                className="min-w-[96px] px-3 py-2 text-left bg-[#1E1E22] hover:bg-[#26262C] border border-white/[0.08] rounded cursor-pointer"
              >
                <span className="block font-mono-tabular text-lg text-[#F4F1EA]">{loading ? '–' : archivedCount}</span>
                <span className="block text-[11px] text-[#98958D]">Archived</span>
              </button>
            </div>

            <div className="min-w-0">
              <h2 className="text-[11px] font-medium uppercase tracking-wider text-[#98958D] mb-1.5">Your last edits</h2>
              {loading ? (
                <p className="text-xs text-[#A19E95]">Loading…</p>
              ) : recent.length === 0 ? (
                <p className="text-xs text-[#A19E95]">The books you change will show here.</p>
              ) : (
                <ul className="space-y-1">
                  {recent.map((p) => (
                    <li key={p.id}>
                      <button
                        onClick={() => onOpenProject(p.id)}
                        className="w-full flex items-center gap-2 px-2 py-1.5 -mx-2 text-left rounded hover:bg-white/[0.05] cursor-pointer"
                      >
                        <Clock className="w-3.5 h-3.5 text-[#C6A26B] shrink-0" />
                        <span className="text-xs text-[#ECEAE4] truncate">{p.name}</span>
                        <span className="ml-auto shrink-0 font-mono-tabular text-[11px] text-[#98958D]">
                          {p.updatedAt
                            ? new Date(p.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
                            : ''}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        )}

        {/* Creation Pathways: a Designer's (a Content editor is told so in one line) */}
        {role !== null && !canDesign && (
          <section className="p-4 bg-[#18181B] border border-white/[0.08] rounded-md flex flex-wrap items-center gap-3">
            <Lock className="w-4 h-4 text-[#C6A26B] shrink-0" />
            <p className="text-sm text-[#D7D4CC]">Only Designers can start a new book.</p>
            <button
              onClick={onOpenBookTemplates}
              className="ml-auto px-3 py-1.5 text-xs text-[#E6CFA5] bg-[#26231D] hover:bg-[#322D24] border border-[#C6A26B]/30 rounded flex items-center gap-1.5 cursor-pointer"
            >
              <LayoutGrid className="w-3.5 h-3.5 text-[#C6A26B]" />
              <span>Look through the templates</span>
            </button>
          </section>
        )}
        {role !== null && canDesign && (
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#F4F1EA]">
                Start a New Publication
              </h2>
              <p className="text-xs text-[#98958D] mt-1">
                Launch unlimited books, executive reports, and live vector infographics, import existing IDML/PDF design systems, or start from custom press trim sizes.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            <button
              onClick={onOpenTemplateUpload}
              className="group text-left p-5 bg-[#18181B] hover:bg-[#1E1E22] border border-[#C6A26B]/40 hover:border-[#C6A26B] rounded-md transition-colors flex flex-col justify-between gap-4 cursor-pointer"
            >
              <div className="w-9 h-9 rounded bg-[#C6A26B]/15 text-[#C6A26B] flex items-center justify-center">
                <Upload className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-medium text-[#F4F1EA] group-hover:text-[#E5C996] transition-colors">
                  Upload Design Template
                </div>
                <p className="text-xs text-[#98958D] leading-relaxed">
                  Import JPG, PNG, PDF, or IDML reference spreads with content and photographs. Recreate your exact design system after approval.
                </p>
              </div>
              <div className="text-[11px] text-[#C6A26B] font-medium">
                Analyze & Approve Master System →
              </div>
            </button>

            <button
              onClick={onOpenBookTemplates}
              className="group text-left p-5 bg-[#18181B] hover:bg-[#1E1E22] border border-white/[0.08] hover:border-white/[0.2] rounded-md transition-colors flex flex-col justify-between gap-4 cursor-pointer"
            >
              <div className="w-9 h-9 rounded bg-white/[0.05] text-[#C6A26B] flex items-center justify-center">
                <LayoutGrid className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-medium text-[#F4F1EA]">
                  Unlimited Books & Reports
                </div>
                <p className="text-xs text-[#98958D] leading-relaxed">
                  {PREMIUM_BOOK_TEMPLATES.length} premium templates, each with its own layouts and master pages:
                </p>
                <ul className="text-xs text-[#B8B5AD] leading-relaxed" aria-label="Premium templates by group">
                  {PREMIUM_GROUPS.map((g) => (
                    <li key={g.category}>
                      <span className="font-mono-tabular text-[#E6CFA5]">{g.items.length}</span> {g.category}
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-[#98958D] leading-relaxed">
                  Plus your team's saved templates, {BASIC_COUNT} basic layouts and AI-made designs.
                </p>
              </div>
              <div className="text-[11px] text-[#D7D4CC] group-hover:text-white">
                Open the template library →
              </div>
            </button>

            <button
              onClick={onOpenInfographicsLibrary}
              className="group text-left p-5 bg-[#18181B] hover:bg-[#1E1E22] border border-white/[0.08] hover:border-white/[0.2] rounded-md transition-colors flex flex-col justify-between gap-4 cursor-pointer"
            >
              <div className="w-9 h-9 rounded bg-white/[0.05] text-[#C6A26B] flex items-center justify-center">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-medium text-[#F4F1EA]">
                  Unlimited Vector Infographics
                </div>
                <p className="text-xs text-[#98958D] leading-relaxed">
                  52 built-in SVG templates plus endless procedural and AI-generated charts, timelines, maps, SWOT matrices, and ESG scorecards.
                </p>
              </div>
              <div className="text-[11px] text-[#D7D4CC] group-hover:text-white">
                Open Infographic Studio →
              </div>
            </button>

            <button
              onClick={onCreateBlankBook}
              className="group text-left p-5 bg-[#18181B] hover:bg-[#1E1E22] border border-white/[0.08] hover:border-white/[0.2] rounded-md transition-colors flex flex-col justify-between gap-4 cursor-pointer"
            >
              <div className="w-9 h-9 rounded bg-white/[0.05] text-[#C6A26B] flex items-center justify-center">
                <FilePlus2 className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-medium text-[#F4F1EA]">
                  Custom Blank Edition
                </div>
                <p className="text-xs text-[#98958D] leading-relaxed">
                  Begin from clean master pages with exact physical dimensions in mm, in, cm, pt, or px, custom margins, bleed, and bindery specifications.
                </p>
              </div>
              <div className="text-[11px] text-[#D7D4CC] group-hover:text-white">
                Create Blank Book →
              </div>
            </button>
          </div>
        </section>
        )}

        {/* Saved Publications */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
            <div className="flex items-center gap-4">
              <h2 className="text-sm font-semibold text-[#ECEAE4]">
                Studio Projects ({filteredProjects.length})
              </h2>
              <div className="flex items-center gap-1 text-xs">
                <button
                  onClick={() => setFilterStatus('active')}
                  className={`px-2.5 py-1 rounded cursor-pointer ${
                    filterStatus === 'active'
                      ? 'bg-[#26262C] text-[#ECEAE4]'
                      : 'text-[#8F8C84] hover:text-[#D7D4CC]'
                  }`}
                >
                  Active
                </button>
                <button
                  onClick={() => setFilterStatus('archived')}
                  className={`px-2.5 py-1 rounded cursor-pointer ${
                    filterStatus === 'archived'
                      ? 'bg-[#26262C] text-[#ECEAE4]'
                      : 'text-[#8F8C84] hover:text-[#D7D4CC]'
                  }`}
                >
                  Archived
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canDesign && (
                <>
                  <input
                    ref={backupInputRef}
                    type="file"
                    accept=".zip,application/zip"
                    className="hidden"
                    aria-hidden="true"
                    tabIndex={-1}
                    onChange={(e) => {
                      const file = e.target.files && e.target.files[0];
                      e.target.value = '';
                      if (file) onOpenBackup(file);
                    }}
                  />
                  <button
                    id="bk-open-backup"
                    onClick={() => backupInputRef.current?.click()}
                    disabled={restoring !== null}
                    title="Choose a .bookstudio.zip downloaded from Books: it becomes a new book, with its photos"
                    className="px-3 py-1.5 text-xs text-[#ECEAE4] bg-[#18181B] hover:bg-[#222227] disabled:opacity-70 disabled:cursor-default border border-white/[0.08] hover:border-white/[0.18] rounded flex items-center gap-1.5 cursor-pointer"
                  >
                    {restoring !== null ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C6A26B]" />
                    ) : (
                      <FileArchive className="w-3.5 h-3.5 text-[#C6A26B]" />
                    )}
                    <span>Open a backup</span>
                  </button>
                </>
              )}
              <div className="relative w-64">
                <Search className="w-3.5 h-3.5 text-[#7F7C75] absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter publications..."
                  className="w-full bg-[#18181B] border border-white/[0.08] rounded pl-8 pr-3 py-1.5 text-xs text-[#ECEAE4] placeholder-[#73706A] focus:outline-none focus:border-[#C6A26B]/60"
                />
              </div>
            </div>
          </div>
          {restoring !== null && (
            <p id="bk-restore-status" role="status" aria-live="polite" className="text-xs text-[#E6CFA5] flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C6A26B]" />
              <span>Opening the backup: {restoring}</span>
            </p>
          )}

          {loading ? (
            <div className="py-16 text-center bg-[#18181B] border border-white/[0.06] rounded-md text-sm text-[#A19E95] flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading the team's books…</span>
            </div>
          ) : loadError ? (
            <div role="alert" className="py-12 text-center bg-[#18181B] border border-[#E07A5F]/30 rounded-md space-y-3">
              <p className="text-sm text-[#F2B8A2]">{loadError}</p>
              <button
                onClick={onRetryLoad}
                className="px-3 py-1.5 bg-[#25252C] hover:bg-[#32323B] text-xs text-[#ECEAE4] rounded cursor-pointer"
              >
                Try again
              </button>
            </div>
          ) : filteredProjects.length === 0 ? (
            <div className="py-16 text-center bg-[#18181B] border border-white/[0.06] rounded-md space-y-2">
              <BookOpen className="w-6 h-6 text-[#7F7C75] mx-auto" />
              <p className="text-sm text-[#A19E95]">
                {projects.length === 0
                  ? canDesign
                    ? 'No books yet. Start one with the options above.'
                    : 'No books yet. A Designer starts each book; it appears here for you to work on.'
                  : search.trim()
                    ? `No ${filterStatus === 'archived' ? 'archived' : 'active'} books match your search.`
                    : `No ${filterStatus === 'archived' ? 'archived' : 'active'} books.`}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredProjects.map((proj) => {
                const busy = busyId === proj.id;
                const updatedDate = new Date(proj.updatedAt).toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                });
                const isConfirmingDelete = confirmDeleteId === proj.id;

                return (
                  <article
                    key={proj.id}
                    className="bg-[#18181B] border border-white/[0.08] hover:border-white/[0.16] rounded-md overflow-hidden flex flex-col transition-colors"
                  >
                    <div
                      onClick={() => onOpenProject(proj.id)}
                      className="h-44 bg-[#101012] relative overflow-hidden cursor-pointer group"
                    >
                      {proj.coverThumbnail ? (
                        <img
                          src={proj.coverThumbnail}
                          alt={proj.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover opacity-85 group-hover:scale-103 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[#5A5852]">
                          <BookOpen className="w-10 h-10" />
                        </div>
                      )}
                      <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/80 to-transparent" />
                      <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-[11px] text-[#E6E3DC]">
                        <span className="truncate">{proj.category}</span>
                        <span className="font-mono-tabular shrink-0">
                          {formatMeasurement(proj.dimensions.widthMm, proj.unit, 0)} ×{' '}
                          {formatMeasurement(proj.dimensions.heightMm, proj.unit, 0)}
                        </span>
                      </div>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1">
                        <h3
                          onClick={() => onOpenProject(proj.id)}
                          className="font-display text-base font-medium text-[#F4F1EA] hover:text-[#DFC08E] cursor-pointer truncate"
                        >
                          {proj.name}
                        </h3>
                        <div className="font-mono-tabular text-[11px] text-[#98958D]">
                          {proj.pageCount} pages · {(proj.wordCount || 0).toLocaleString()} words · Updated {updatedDate}
                          {proj.updatedBy ? ` by ${proj.updatedBy}` : ''}
                        </div>
                        {busy && busyText && (
                          <p role="status" aria-live="polite" className="text-[11px] text-[#E6CFA5] flex items-center gap-1.5 pt-0.5">
                            <Loader2 className="w-3 h-3 animate-spin text-[#C6A26B]" />
                            <span>{busyText}</span>
                          </p>
                        )}
                      </div>

                      {isConfirmingDelete ? (
                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.08]">
                          <span className="text-[11px] text-[#E07A5F]">Delete this book for everyone?</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-[11px] text-[#A19E95] hover:text-white cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              onClick={() => {
                                onDeleteProject(proj.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2.5 py-1 text-[11px] bg-[#A33B2E] hover:bg-[#C04637] text-white rounded cursor-pointer"
                            >
                              Confirm
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between pt-2 border-t border-white/[0.08]">
                          <button
                            onClick={() => onOpenProject(proj.id)}
                            className="px-3 py-1.5 bg-[#C6A26B] hover:bg-[#D5B47F] text-[#121214] text-xs font-medium rounded flex items-center gap-1.5 cursor-pointer"
                          >
                            {busy && !busyText ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FolderOpen className="w-3.5 h-3.5" />}
                            <span>{busy && !busyText ? 'Opening…' : 'Open Studio'}</span>
                          </button>
                          <div className="flex items-center gap-1">
                            {canDesign && (
                            <button
                              onClick={() => onDuplicateProject(proj.id)}
                              title="Duplicate Book Project"
                              className="p-1.5 text-[#98958D] hover:text-[#ECEAE4] hover:bg-white/[0.06] rounded cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            )}
                            <button
                              onClick={() => onDownloadBackup(proj.id)}
                              disabled={busyId !== null}
                              title="Download a backup: the whole book with its photos (.bookstudio.zip)"
                              className="p-1.5 text-[#98958D] hover:text-[#ECEAE4] hover:bg-white/[0.06] disabled:opacity-40 disabled:cursor-default rounded cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            {canDesign && (
                            <>
                            <button
                              onClick={() => onToggleArchiveProject(proj.id)}
                              title={proj.status === 'archived' ? 'Unarchive Project' : 'Archive Project'}
                              className="p-1.5 text-[#98958D] hover:text-[#ECEAE4] hover:bg-white/[0.06] rounded cursor-pointer"
                            >
                              {proj.status === 'archived' ? (
                                <ArchiveRestore className="w-3.5 h-3.5" />
                              ) : (
                                <Archive className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              onClick={() => setConfirmDeleteId(proj.id)}
                              title="Delete Project"
                              className="p-1.5 text-[#98958D] hover:text-[#E07A5F] hover:bg-white/[0.06] rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                            </>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>
      )}
    </div>
  );
};

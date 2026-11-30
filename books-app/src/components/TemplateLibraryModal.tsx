import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookmarkPlus,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  Heart,
  Infinity as InfinityIcon,
  Layers,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import type {
  BookPage,
  BookProject,
  BookTemplate,
  CustomSavedTemplate,
  InfographicCategory,
  InfographicData,
  InfographicTemplate,
} from '../types/bookstudio';
import { BUILTIN_BOOK_TEMPLATES } from '../data/bookTemplates';
import { BUILTIN_INFOGRAPHIC_TEMPLATES } from '../data/infographicTemplates';
import { PREMIUM_BOOK_TEMPLATES, PREMIUM_TEMPLATE_DETAILS, isPremiumTemplateId } from '../data/premiumTemplates';
import { loadGoogleFont } from '../engines/fontEngine';
import { renderInfographicToSvgString } from '../engines/infographicEngine';
import {
  BASIC_LAYOUTS_LINE,
  LIBRARY_GROUPS,
  MY_TEMPLATES_CATEGORY,
  NO_FILTERS,
  PAGE_COUNT_FILTERS,
  categoryChoices,
  entryOfSaved,
  entryOfTemplate,
  filterEntries,
  filtersActive,
  groupByCategory,
  orderByRecent,
  orientationOf,
  previewSpreads,
  savedPreview,
  savedTemplateUse,
  shapeOptions,
  sizeLabel,
  topTags,
  type LibraryEntry,
  type LibraryFilters,
  type LibrarySavedTemplate,
  type PageCountFilter,
  type ShapeFilter,
} from '../engines/templateLibrary';
import {
  generateUnlimitedInfographicBatch,
  generateUnlimitedPublicationBatch,
} from '../engines/unlimitedTemplateEngine';
import {
  fetchAiTemplateRecommendations,
  generateAiInfographic,
  generateAiPublicationTemplate,
} from '../services/aiService';
import { PagePreview, TemplateShowcase } from './PagePreview';
import { TemplatePreview, type TemplatePreviewAction, type TemplatePreviewProps } from './TemplatePreview';
import { MyTemplatesSection, savedByLine } from './MyTemplatesSection';

export { PagePreview, TemplateShowcase } from './PagePreview';

/* The template library (Books Phase 5, the owner's brief, 30 Nov 2026). The books tab shows:
     1. Recently used: the last 8 templates this person used (each person's own, on the server).
     2. The 20 premium templates in the brief's four groups, in its order, each with a Premium mark, its cover and two
        spreads, page count, size and shape, master pages, typefaces and a line on what it is.
     3. My Templates: the team's saved books, spreads and pages (engines/templateLibrary.ts, MyTemplatesSection).
     4. Basic layouts: the 32 older templates, collapsed, said plainly to be one layout in different colours and fonts.
   Search (name, tags, description), filters (category, shape and size, page count), tag chips and favourites (a star,
   each person's own) narrow all of them. "Preview" opens every page or spread (TemplatePreview) with "Use this
   template". A Content editor may look through all of it; only a Designer uses, inserts, saves or changes templates
   (the server refuses the rest: PUT/DELETE template are a Designer's). The infographics and AI tabs are a Designer's. */

type LibraryTab = 'books' | 'infographics' | 'my_templates' | 'ai';

interface TemplateLibraryModalProps {
  initialTab?: LibraryTab;
  currentProject?: BookProject | null;
  /** a real book is open (not the studio's hidden sample): saved pages can go into it */
  bookOpen: boolean;
  /** the page open on the canvas (1-based): inserted pages go in after it */
  currentPageNumber: number;
  /** false for a Content editor: the library is read-only */
  canDesign: boolean;
  customTemplates: LibrarySavedTemplate[];
  /** this person's starred templates and the last 8 they used (GET /api/books/prefs) */
  favourites: string[];
  recent: string[];
  onToggleFavourite: (id: string) => void;
  onClose: () => void;
  onCreateBookFromTemplate: (templateId: string) => void;
  onCreateBookFromTemplateObject: (tpl: BookTemplate) => void;
  /** the pages shown in a library template's preview go in after the current page */
  onInsertTemplatePages?: (pages: BookPage[], from: { widthMm: number; heightMm: number; templateId: string }) => void;
  onInsertInfographic: (template: InfographicTemplate) => void;
  /** a saved frame or infographic onto the page */
  onInsertCustomTemplate?: (tpl: CustomSavedTemplate) => void;
  /** a saved page or spread, after the current page */
  onInsertSavedPages?: (tpl: LibrarySavedTemplate) => void;
  /** a new book from a saved book */
  onUseSavedBook?: (tpl: LibrarySavedTemplate) => void;
  onRenameSavedTemplate?: (tpl: LibrarySavedTemplate, title: string) => Promise<void>;
  onChangeSavedCategory?: (tpl: LibrarySavedTemplate, category: string) => Promise<void>;
  onDuplicateSavedTemplate?: (tpl: LibrarySavedTemplate) => Promise<void>;
  onDeleteSavedTemplate?: (tpl: LibrarySavedTemplate) => Promise<void>;
  onSaveCustomBookTemplate?: (tpl: BookTemplate) => void;
  onSaveCustomInfographicData?: (data: InfographicData) => void;
}

const INFOGRAPHIC_CATEGORIES: Array<'All' | InfographicCategory> = [
  'All',
  'Data & Statistics',
  'Timeline & History',
  'Process & Workflow',
  'Comparison & Analysis',
  'Geography & Mapping',
  'Business & Corporate',
  'Technology & Innovation',
  'Sustainability & Impact',
  'Editorial Specials',
];

const TRIM_PRESETS = [
  { label: 'A4 Executive Report (210 × 297 mm)', w: 210, h: 297 },
  { label: 'US Letter Report (216 × 279 mm)', w: 216, h: 279 },
  { label: 'Portrait Coffee Table Book (240 × 300 mm)', w: 240, h: 300 },
  { label: 'Square Monograph (260 × 260 mm)', w: 260, h: 260 },
  { label: 'Landscape Folio Spread (300 × 240 mm)', w: 300, h: 240 },
];

const INFOGRAPHIC_VARIANT_CHOICES = [
  { value: 'auto', label: 'Auto-Select Best Visual' },
  { value: 'kpi_grid', label: 'Executive KPI Grid' },
  { value: 'horizontal_bars', label: 'Horizontal Comparison Bars' },
  { value: 'vertical_bars', label: 'Vertical Column Chart' },
  { value: 'donut_ring', label: 'Donut Breakdown Ring' },
  { value: 'line_trend', label: 'Multi-Year Line Trend' },
  { value: 'horizontal_timeline', label: 'Horizontal Milestone Timeline' },
  { value: 'process_steps', label: 'Process Workflow Steps' },
  { value: 'swot_matrix', label: 'SWOT Strategy Matrix' },
  { value: 'esg_pillars', label: 'ESG Sustainability Pillars' },
  { value: 'strategy_pyramid', label: 'Strategy Pyramid' },
  { value: 'impact_scorecard', label: 'Impact Scorecard' },
  { value: 'regional_bars', label: 'Regional Market Breakdown' },
  { value: 'india_map_data', label: 'India Regional Data Map' },
  { value: 'world_map_data', label: 'Global World Data Map' },
];

const READ_ONLY_LINE = 'Only Designers can use or change templates.';

/* a library template's pages are built once, when its preview opens */
type PreviewState = { from: 'library'; tpl: BookTemplate; pages: BookPage[] } | { from: 'saved'; t: LibrarySavedTemplate };

function fontsOf(tpl: BookTemplate): string[] {
  const t = tpl.designSystem.typography;
  return Array.from(new Set([t.displayFont, t.headingFont, t.bodyFont, t.captionFont, t.quoteFont, t.numericalFont].filter(Boolean)));
}

function fontsOfPages(pages: BookPage[]): string[] {
  const out = new Set<string>();
  pages.forEach((p) => p.elements.forEach((el) => el.textStyle?.fontFamily && out.add(el.textStyle.fontFamily)));
  return [...out];
}

function andWords(words: string[]): string {
  return words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

export const TemplateLibraryModal: React.FC<TemplateLibraryModalProps> = ({
  initialTab = 'books',
  currentProject,
  bookOpen,
  currentPageNumber,
  canDesign,
  customTemplates,
  favourites,
  recent,
  onToggleFavourite,
  onClose,
  onCreateBookFromTemplate,
  onCreateBookFromTemplateObject,
  onInsertTemplatePages,
  onInsertInfographic,
  onInsertCustomTemplate,
  onInsertSavedPages,
  onUseSavedBook,
  onRenameSavedTemplate,
  onChangeSavedCategory,
  onDuplicateSavedTemplate,
  onDeleteSavedTemplate,
  onSaveCustomBookTemplate,
  onSaveCustomInfographicData,
}) => {
  /* a Content editor looks through the books and My Templates; the infographics and AI tabs add to the design */
  const [tab, setTab] = useState<LibraryTab>(canDesign || initialTab === 'my_templates' ? initialTab : 'books');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('All');
  const [shape, setShape] = useState<ShapeFilter>('all');
  const [pageFilter, setPageFilter] = useState<PageCountFilter>('any');
  const [tagChips, setTagChips] = useState<string[]>([]);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [showBasic, setShowBasic] = useState(false);
  const [infoCat, setInfoCat] = useState<'All' | InfographicCategory>('All');
  const [preview, setPreview] = useState<PreviewState | null>(null);

  /* favourites are each person's own, kept on the server; the infographics tab uses the same list */
  const favorites = favourites;
  const toggleFav = onToggleFavourite;

  // Endless Procedural Generator Pools (Unlimited Books, Reports & Infographics)
  const [pubBatchCount, setPubBatchCount] = useState(1);
  const [infBatchCount, setInfBatchCount] = useState(1);

  const generatedPublications = useMemo(() => {
    const all: BookTemplate[] = [];
    for (let b = 0; b < pubBatchCount; b++) {
      all.push(...generateUnlimitedPublicationBatch(b, 12, 'all'));
    }
    return all;
  }, [pubBatchCount]);

  const generatedInfographics = useMemo(() => {
    const all: InfographicTemplate[] = [];
    for (let b = 0; b < infBatchCount; b++) {
      all.push(...generateUnlimitedInfographicBatch(b, 12));
    }
    return all;
  }, [infBatchCount]);

  const allInfographicTemplates = useMemo(
    () => [...BUILTIN_INFOGRAPHIC_TEMPLATES, ...generatedInfographics],
    [generatedInfographics]
  );

  // AI Unlimited Generator & Recommender State
  const [aiMode, setAiMode] = useState<'publication' | 'infographic' | 'recommend'>('publication');
  const [aiDocKind, setAiDocKind] = useState<'report' | 'book'>('report');
  const [aiTrimIdx, setAiTrimIdx] = useState(0);
  const [aiChapters, setAiChapters] = useState(3);
  const [aiAesthetic, setAiAesthetic] = useState('Swiss Editorial Minimalist');
  const [aiPubPrompt, setAiPubPrompt] = useState(
    '2026 Global Clean Energy & Infrastructure Outlook Report covering solar grid storage, capital flows, and policy milestones.'
  );
  const [aiPubLoading, setAiPubLoading] = useState(false);
  const [aiPubError, setAiPubError] = useState<string | null>(null);
  const [aiGeneratedPub, setAiGeneratedPub] = useState<BookTemplate | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // AI Infographic Generator State
  const [aiInfPrompt, setAiInfPrompt] = useState(
    'Quarterly Enterprise Cloud Adoption & Operating Margin Growth across 5 regions'
  );
  const [aiInfRawData, setAiInfRawData] = useState(
    'North America: 88%, Europe: 79%, Asia Pacific: 84%, Latin America: 62%, Middle East: 71%'
  );
  const [aiInfVariant, setAiInfVariant] = useState('auto');
  const [aiInfLoading, setAiInfLoading] = useState(false);
  const [aiInfError, setAiInfError] = useState<string | null>(null);
  const [aiGeneratedInf, setAiGeneratedInf] = useState<InfographicData | null>(null);

  // AI Recommender State
  const [aiBrief, setAiBrief] = useState(
    currentProject?.subtitle ||
      'Architectural monograph featuring studio essays, full-bleed courtyard photography, and a 5-year material sustainability breakdown.'
  );
  const [aiComplexity, setAiComplexity] = useState('Moderate data & milestones');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiRecs, setAiRecs] = useState<{
    bookRecommendations: Array<{ templateId: string; reason: string }>;
    infographicRecommendations: Array<{ templateId: string; reason: string }>;
  } | null>(null);

  /* ---------- what the books tab lists ---------- */

  /* each premium template's pages, built once: the cards' showcases and the full preview draw them */
  const premiumPages = useMemo(
    () => Object.fromEntries(PREMIUM_BOOK_TEMPLATES.map((t) => [t.id, t.buildPages()])) as Record<string, BookPage[]>,
    []
  );
  const premiumEntries = useMemo(
    () =>
      PREMIUM_BOOK_TEMPLATES.map((t) =>
        entryOfTemplate(t, 'premium', PREMIUM_TEMPLATE_DETAILS[t.id]?.pageCount ?? premiumPages[t.id]?.length ?? 0, PREMIUM_TEMPLATE_DETAILS[t.id]?.tagline || '')
      ),
    [premiumPages]
  );
  const basicTemplates = useMemo(() => BUILTIN_BOOK_TEMPLATES.filter((t) => !isPremiumTemplateId(t.id)), []);
  const basicAndGenerated = useMemo(() => [...basicTemplates, ...generatedPublications], [basicTemplates, generatedPublications]);
  const basicEntries = useMemo(
    () => basicAndGenerated.map((t) => entryOfTemplate(t, 'basic', t.buildPages().length)),
    [basicAndGenerated]
  );
  /* My Templates here: the saved books, spreads and pages (a saved frame or infographic is on the My Templates tab) */
  const savedPairs = useMemo(
    () =>
      customTemplates
        .map((t) => ({ t, e: entryOfSaved(t) }))
        .filter((x): x is { t: LibrarySavedTemplate; e: LibraryEntry } => !!x.e),
    [customTemplates]
  );
  const savedFrames = useMemo(
    () => customTemplates.filter((t) => t.templateKind === 'component' || t.templateKind === 'infographic'),
    [customTemplates]
  );
  const templateById = useMemo(() => {
    const m = new Map<string, BookTemplate>();
    [...BUILTIN_BOOK_TEMPLATES, ...generatedPublications].forEach((t) => m.set(t.id, t));
    return m;
  }, [generatedPublications]);
  const savedById = useMemo(() => new Map(savedPairs.map((x) => [x.t.id, x.t])), [savedPairs]);

  const filters: LibraryFilters = useMemo(
    () => ({ search, category, shape, pages: pageFilter, tags: tagChips, onlyFavourites: onlyFavorites }),
    [search, category, shape, pageFilter, tagChips, onlyFavorites]
  );
  const narrowed = filtersActive(filters);

  const premiumShown = useMemo(() => {
    const ids = new Set(filterEntries(premiumEntries, filters, favourites).map((e) => e.id));
    return PREMIUM_BOOK_TEMPLATES.filter((t) => ids.has(t.id));
  }, [premiumEntries, filters, favourites]);
  const premiumGroups = useMemo(() => groupByCategory(premiumShown), [premiumShown]);
  const savedShown = useMemo(() => {
    const ids = new Set(filterEntries(savedPairs.map((x) => x.e), filters, favourites).map((e) => e.id));
    return savedPairs.filter((x) => ids.has(x.t.id)).map((x) => x.t);
  }, [savedPairs, filters, favourites]);
  const basicShown = useMemo(() => {
    const ids = new Set(filterEntries(basicEntries, filters, favourites).map((e) => e.id));
    return basicAndGenerated.filter((t) => ids.has(t.id));
  }, [basicEntries, basicAndGenerated, filters, favourites]);

  const categoryOptions = useMemo(() => {
    const out: string[] = ['All', ...LIBRARY_GROUPS, MY_TEMPLATES_CATEGORY];
    [...savedPairs.map((x) => x.e.category), ...basicEntries.map((e) => e.category)].forEach((c) => {
      if (c && !out.includes(c)) out.push(c);
    });
    return out;
  }, [savedPairs, basicEntries]);
  const shapeChoices = useMemo(() => shapeOptions([...premiumEntries, ...savedPairs.map((x) => x.e)]), [premiumEntries, savedPairs]);
  const tagChoices = useMemo(() => topTags([...premiumEntries, ...savedPairs.map((x) => x.e)], 16), [premiumEntries, savedPairs]);
  const saveCategories = useMemo(() => categoryChoices(customTemplates), [customTemplates]);

  /* the last 8 this person used, newest first (one no longer in the library is left out) */
  const recentItems = useMemo(() => {
    const items: Array<{ id: string; tpl?: BookTemplate; saved?: LibrarySavedTemplate }> = [];
    recent.forEach((id) => {
      const tpl = templateById.get(id);
      const saved = savedById.get(id);
      if (tpl) items.push({ id, tpl });
      else if (saved) items.push({ id, saved });
    });
    return orderByRecent(items, recent);
  }, [recent, templateById, savedById]);

  const clearFilters = () => {
    setSearch(NO_FILTERS.search);
    setCategory(NO_FILTERS.category);
    setShape(NO_FILTERS.shape);
    setPageFilter(NO_FILTERS.pages);
    setTagChips([]);
    setOnlyFavorites(false);
  };

  /* the fonts the previews are set in, loaded as the editor loads them */
  useEffect(() => {
    const families = new Set<string>();
    Object.values(PREMIUM_TEMPLATE_DETAILS).forEach((d) => d.fonts.forEach((f) => families.add(f)));
    families.forEach((f) => void loadGoogleFont(f));
  }, []);

  const filteredInfographics = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allInfographicTemplates.filter((t) => {
      if (infoCat !== 'All' && t.category !== infoCat) return false;
      if (onlyFavorites && !favorites.includes(t.id)) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.tags.some((tg) => tg.toLowerCase().includes(q))
      );
    });
  }, [allInfographicTemplates, search, infoCat, onlyFavorites, favorites]);

  const openBookPreview = (tpl: BookTemplate) => setPreview({ from: 'library', tpl, pages: premiumPages[tpl.id] || tpl.buildPages() });
  const openSavedPreview = (t: LibrarySavedTemplate) => setPreview({ from: 'saved', t });

  const handleUsePublicationTemplate = (tpl: BookTemplate) => {
    if (!canDesign) return;
    const isBuiltin = BUILTIN_BOOK_TEMPLATES.some((b) => b.id === tpl.id);
    if (isBuiltin) {
      onCreateBookFromTemplate(tpl.id);
    } else {
      onCreateBookFromTemplateObject(tpl);
    }
  };

  const insertAfter = bookOpen ? `after page ${currentPageNumber}` : null;
  const notOpenReason = 'Open a book first: the pages go in after the page you are on.';

  /* ---------- the full preview ---------- */

  const previewProps = ((): TemplatePreviewProps | null => {
    if (!preview) return null;
    if (preview.from === 'library') {
      const tpl = preview.tpl;
      const pages = preview.pages;
      const d = PREMIUM_TEMPLATE_DETAILS[tpl.id];
      const premium = isPremiumTemplateId(tpl.id);
      const builtin = BUILTIN_BOOK_TEMPLATES.some((b) => b.id === tpl.id);
      const { widthMm: W, heightMm: H } = tpl.dimensions;
      const secondary: TemplatePreviewAction[] = [];
      if (canDesign && onInsertTemplatePages) {
        secondary.push({
          label: insertAfter ? `Insert the pages shown ${insertAfter}` : 'Insert the pages shown',
          disabledReason: insertAfter ? undefined : notOpenReason,
          onClick: (shown) => onInsertTemplatePages(shown.map((i) => pages[i]), { widthMm: W, heightMm: H, templateId: tpl.id }),
        });
      }
      if (canDesign && !builtin && onSaveCustomBookTemplate) {
        secondary.push({ label: 'Save to My Templates', onClick: () => onSaveCustomBookTemplate(tpl) });
      }
      return {
        title: tpl.name,
        premium,
        details: [
          String(tpl.category),
          `${pages.length} pages`,
          `${sizeLabel(W, H)}, ${orientationOf(W, H)}`,
          d ? `${d.masterCount} master pages` : '',
          `Set in ${andWords(fontsOf(tpl))}`,
        ],
        note: d ? d.signature : tpl.description,
        pages,
        widthMm: W,
        heightMm: H,
        spreads: previewSpreads(pages.length, 'book'),
        fonts: fontsOf(tpl),
        isFavourite: favourites.includes(tpl.id),
        onToggleFavourite: () => onToggleFavourite(tpl.id),
        primary: canDesign ? { label: 'Use this template', onClick: () => handleUsePublicationTemplate(tpl) } : null,
        secondary,
        readOnlyNote: canDesign ? undefined : 'Only Designers can start a book from a template',
        onClose: () => setPreview(null),
      };
    }
    const t = preview.t;
    const view = savedPreview(t);
    if (!view) return null;
    const use = savedTemplateUse(t);
    const kind = use === 'pages' ? (t.templateKind === 'spread' ? 'spread' : 'page') : 'book';
    return {
      title: t.title,
      details: [
        t.category || MY_TEMPLATES_CATEGORY,
        kind === 'book' ? `A book of ${view.pages.length} pages` : kind === 'spread' ? 'A spread' : 'A page',
        `${sizeLabel(view.widthMm, view.heightMm)}, ${orientationOf(view.widthMm, view.heightMm)}`,
        savedByLine(t),
      ],
      note: t.description,
      pages: view.pages,
      widthMm: view.widthMm,
      heightMm: view.heightMm,
      spreads: previewSpreads(view.pages.length, kind),
      fonts: fontsOfPages(view.pages),
      isFavourite: favourites.includes(t.id),
      onToggleFavourite: () => onToggleFavourite(t.id),
      primary: !canDesign
        ? null
        : use === 'pages'
          ? {
              label: insertAfter ? `Insert ${insertAfter}` : 'Insert',
              disabledReason: insertAfter ? undefined : notOpenReason,
              onClick: () => onInsertSavedPages && onInsertSavedPages(t),
            }
          : { label: 'Use this template', onClick: () => onUseSavedBook && onUseSavedBook(t) },
      readOnlyNote: canDesign ? undefined : READ_ONLY_LINE,
      onClose: () => setPreview(null),
    };
  })();

  const handleRunAiPublication = async () => {
    setAiPubLoading(true);
    setAiPubError(null);
    setSavedNotice(null);
    try {
      const trim = TRIM_PRESETS[aiTrimIdx] || TRIM_PRESETS[0];
      const generated = await generateAiPublicationTemplate({
        prompt: aiPubPrompt,
        documentKind: aiDocKind,
        trimPreset: trim.label,
        widthMm: trim.w,
        heightMm: trim.h,
        chapterCount: aiChapters,
        aesthetic: aiAesthetic,
      });
      setAiGeneratedPub(generated);
    } catch (err) {
      setAiPubError(err instanceof Error ? err.message : 'Publication generation failed.');
    } finally {
      setAiPubLoading(false);
    }
  };

  const handleRunAiInfographic = async () => {
    setAiInfLoading(true);
    setAiInfError(null);
    setSavedNotice(null);
    try {
      const generated = await generateAiInfographic({
        prompt: aiInfPrompt,
        rawData: aiInfRawData,
        preferredVariant: aiInfVariant,
        designSystem: currentProject?.designSystem,
      });
      setAiGeneratedInf(generated);
    } catch (err) {
      setAiInfError(err instanceof Error ? err.message : 'Infographic generation failed.');
    } finally {
      setAiInfLoading(false);
    }
  };

  const runAiRecommendation = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const recs = await fetchAiTemplateRecommendations({
        brief: aiBrief,
        bookCategory: currentProject?.category || 'Publication',
        contentWordCount: 4200,
        imageCount: currentProject?.imageAssets.length || 12,
        dataComplexity: aiComplexity,
        availableBookTemplates: BUILTIN_BOOK_TEMPLATES.map((b) => ({
          id: b.id,
          name: b.name,
          category: b.category,
        })),
        availableInfographics: BUILTIN_INFOGRAPHIC_TEMPLATES.map((inf) => ({
          id: inf.id,
          name: inf.name,
          category: inf.category,
        })),
      });
      setAiRecs(recs);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Recommendation failed.');
    } finally {
      setAiLoading(false);
    }
  };

  const tabs = (
    [
      ['books', BookOpen, 'Books & Reports', true],
      ['infographics', BarChart3, `Infographics (${allInfographicTemplates.length}+)`, canDesign],
      ['ai', Sparkles, 'AI generator', canDesign],
      ['my_templates', Layers, `My Templates (${customTemplates.length})`, true],
    ] as const
  ).filter((t) => t[3]);

  /* ---------- a premium card ---------- */
  const premiumCard = (tpl: BookTemplate) => {
    const d = PREMIUM_TEMPLATE_DETAILS[tpl.id];
    const isFav = favourites.includes(tpl.id);
    const W = tpl.dimensions.widthMm;
    const H = tpl.dimensions.heightMm;
    return (
      <div
        key={tpl.id}
        className="bg-[#141417] border border-[#C6A26B]/30 hover:border-[#C6A26B]/70 rounded-md overflow-hidden flex flex-col lg:flex-row"
      >
        <div className="lg:w-80 shrink-0 p-4 flex flex-col justify-between gap-3 border-b lg:border-b-0 lg:border-r border-white/[0.06]">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="px-1.5 py-0.5 rounded-sm border border-[#C6A26B]/60 text-[11px] font-medium text-[#E6CFA5]">
                Premium
              </span>
              <button
                onClick={() => onToggleFavourite(tpl.id)}
                aria-pressed={isFav}
                aria-label={isFav ? `Remove ${tpl.name} from your favourites` : `Add ${tpl.name} to your favourites`}
                className="ml-auto p-1 rounded text-[#98958D] hover:text-[#C6A26B] cursor-pointer"
              >
                <Star className="w-3.5 h-3.5" fill={isFav ? '#C6A26B' : 'none'} color={isFav ? '#C6A26B' : 'currentColor'} />
              </button>
            </div>
            <div className="text-sm font-semibold text-[#F4F1EA]">{tpl.name}</div>
            <p className="text-[11px] text-[#B8B5AD] leading-relaxed">{d?.tagline || tpl.description}</p>
            {d?.tagline && <p className="text-[11px] text-[#98958D] leading-relaxed line-clamp-3">{tpl.description}</p>}
            <p className="text-[11px] text-[#98958D] font-mono-tabular">
              {d?.pageCount ?? ''} pages, {tpl.dimensions.widthMm} × {tpl.dimensions.heightMm} mm, {orientationOf(W, H)}
              {d ? `, ${d.masterCount} master pages` : ''}
            </p>
            {d && <p className="text-[11px] text-[#98958D]">Set in {andWords(d.fonts)}</p>}
            {tpl.tags.filter((t) => t !== 'premium').length > 0 && (
              <div className="flex flex-wrap gap-1 pt-0.5">
                {tpl.tags
                  .filter((t) => t !== 'premium')
                  .slice(0, 5)
                  .map((t) => (
                    <span key={t} className="px-1.5 py-0.5 text-[11px] bg-[#1F1F24] text-[#A19E95] rounded">
                      {t}
                    </span>
                  ))}
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => openBookPreview(tpl)}
              className="flex-1 py-1.5 text-[11px] bg-[#232329] hover:bg-[#2F2F37] text-[#ECEAE4] rounded cursor-pointer"
            >
              Preview
            </button>
            {canDesign && (
              <button
                onClick={() => handleUsePublicationTemplate(tpl)}
                className="flex-1 py-1.5 text-[11px] bg-[#C6A26B] hover:bg-[#D5B47F] text-[#121214] font-medium rounded cursor-pointer"
              >
                Use this template
              </button>
            )}
          </div>
        </div>
        <button
          onClick={() => openBookPreview(tpl)}
          aria-label={`Preview the pages of ${tpl.name}`}
          className="flex-1 min-w-0 p-4 bg-[#0E0E10] overflow-x-auto flex items-center cursor-pointer"
        >
          <TemplateShowcase
            template={tpl}
            pages={premiumPages[tpl.id] || []}
            showcase={d?.showcase || [[0]]}
            maxHeightPx={150}
            maxWidthPx={720}
          />
        </button>
      </div>
    );
  };

  const savedSection = (list: LibrarySavedTemplate[], emptyText: string) => (
    <MyTemplatesSection
      templates={list}
      canDesign={canDesign}
      categories={saveCategories}
      favourites={favourites}
      onToggleFavourite={onToggleFavourite}
      insertAfter={insertAfter}
      bookSize={bookOpen && currentProject ? { widthMm: currentProject.dimensions.widthMm, heightMm: currentProject.dimensions.heightMm } : null}
      onPreview={openSavedPreview}
      onInsert={(t) => onInsertSavedPages && onInsertSavedPages(t)}
      onUse={(t) => onUseSavedBook && onUseSavedBook(t)}
      onRename={(t, title) => (onRenameSavedTemplate ? onRenameSavedTemplate(t, title) : Promise.resolve())}
      onChangeCategory={(t, c) => (onChangeSavedCategory ? onChangeSavedCategory(t, c) : Promise.resolve())}
      onDuplicate={(t) => (onDuplicateSavedTemplate ? onDuplicateSavedTemplate(t) : Promise.resolve())}
      onDelete={(t) => (onDeleteSavedTemplate ? onDeleteSavedTemplate(t) : Promise.resolve())}
      emptyText={emptyText}
    />
  );

  const nothingShown = narrowed && premiumShown.length === 0 && savedShown.length === 0 && basicShown.length === 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-6xl h-[89vh] bg-[#18181B] border border-white/[0.1] rounded-lg flex flex-col overflow-hidden shadow-2xl">
        {/* Top Header */}
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-medium text-[#F4F1EA]">Template Library</h2>
            <p className="text-[11px] text-[#98958D]">
              {PREMIUM_BOOK_TEMPLATES.length} premium templates in {groupByCategory(PREMIUM_BOOK_TEMPLATES).length} groups ·{' '}
              {savedPairs.length} saved by your team · {basicTemplates.length} basic layouts
              {canDesign ? ` · ${allInfographicTemplates.length}+ infographics` : ''}
            </p>
          </div>

          <button onClick={onClose} aria-label="Close the template library" className="p-1.5 text-[#98958D] hover:text-white rounded cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab & Search Bar */}
        <div className="px-6 py-2.5 border-b border-white/[0.08] bg-[#141417] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 flex-wrap" role="tablist">
            {tabs.map(([id, Icon, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                onClick={() => {
                  setTab(id);
                  setPreview(null);
                }}
                className={`px-3 py-1.5 text-xs rounded flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  tab === id ? 'bg-[#28282F] text-[#ECEAE4] font-medium' : 'text-[#98958D] hover:text-[#ECEAE4]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 text-[#C6A26B]" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {tab !== 'ai' && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => setOnlyFavorites((v) => !v)}
                aria-pressed={onlyFavorites}
                className={`px-2.5 py-1.5 text-xs rounded border flex items-center gap-1 cursor-pointer ${
                  onlyFavorites ? 'bg-[#2A2620] border-[#C6A26B] text-[#E6CFA5]' : 'border-white/[0.08] text-[#98958D] hover:text-white'
                }`}
              >
                <Star className="w-3 h-3" fill={onlyFavorites ? '#C6A26B' : 'none'} />
                <span>Favourites{favourites.length ? ` (${favourites.length})` : ''}</span>
              </button>
              <div className="relative w-64">
                <Search className="w-3.5 h-3.5 text-[#7F7C75] absolute left-2.5 top-2" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label="Search templates by name, tag or description"
                  placeholder={tab === 'infographics' ? 'Search infographics…' : 'Search by name, tag or description…'}
                  className="w-full bg-[#121214] border border-white/[0.08] rounded pl-8 pr-3 py-1 text-xs text-[#ECEAE4] placeholder-[#8F8C84] focus:outline-none focus:border-[#C6A26B]/60"
                />
              </div>
            </div>
          )}
        </div>

        {/* Main Content Area */}
        <div className="flex-1 overflow-y-auto p-6">
          {/* BOOKS & REPORTS TAB: recently used, the premium groups, My Templates, basic layouts */}
          {tab === 'books' && (
            <div className="space-y-6">
              {!canDesign && (
                <p className="px-3 py-2 bg-[#1B1A17] border border-[#C6A26B]/30 rounded text-xs text-[#E6CFA5] flex items-center gap-2">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>You can look through every template and preview it. Only Designers can start a book from one, or add its pages to a book.</span>
                </p>
              )}

              {/* filters */}
              <div className="space-y-2.5" aria-label="Filters">
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[#98958D]">Category</span>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="bg-[#121214] border border-white/[0.1] rounded px-2 py-1.5 text-xs text-[#ECEAE4]"
                    >
                      {categoryOptions.map((c) => (
                        <option key={c} value={c}>
                          {c === 'All' ? 'All categories' : c}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[#98958D]">Shape and size</span>
                    <select
                      value={shape}
                      onChange={(e) => setShape(e.target.value as ShapeFilter)}
                      className="bg-[#121214] border border-white/[0.1] rounded px-2 py-1.5 text-xs text-[#ECEAE4]"
                    >
                      {shapeChoices.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[#98958D]">Pages</span>
                    <select
                      value={pageFilter}
                      onChange={(e) => setPageFilter(e.target.value as PageCountFilter)}
                      className="bg-[#121214] border border-white/[0.1] rounded px-2 py-1.5 text-xs text-[#ECEAE4]"
                    >
                      {PAGE_COUNT_FILTERS.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {narrowed && (
                    <button onClick={clearFilters} className="px-2.5 py-1.5 text-xs text-[#C6A26B] hover:text-[#E6CFA5] rounded cursor-pointer">
                      Clear filters
                    </button>
                  )}
                  {canDesign && (
                    <button
                      onClick={() => setTab('ai')}
                      className="ml-auto px-3 py-1.5 text-xs bg-[#26231D] hover:bg-[#332E24] border border-[#C6A26B]/40 text-[#E6CFA5] rounded flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#C6A26B]" />
                      <span>Make a book design with AI</span>
                    </button>
                  )}
                </div>
                {tagChoices.length > 0 && (
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tags">
                    {tagChoices.map((t) => {
                      const on = tagChips.includes(t);
                      return (
                        <button
                          key={t}
                          onClick={() => setTagChips((list) => (on ? list.filter((x) => x !== t) : [...list, t]))}
                          aria-pressed={on}
                          className={`px-2.5 py-1 text-[11px] rounded-full cursor-pointer ${
                            on ? 'bg-[#C6A26B] text-[#121214] font-medium' : 'bg-[#1F1F24] text-[#A19E95] hover:text-white'
                          }`}
                        >
                          {t}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Recently used */}
              {!narrowed && recentItems.length > 0 && (
                <section aria-label="Recently used templates" className="space-y-2">
                  <h3 className="text-sm font-semibold text-[#F4F1EA] flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#C6A26B]" />
                    <span>Recently used</span>
                  </h3>
                  <div className="flex gap-3 overflow-x-auto pb-1">
                    {recentItems.map((it) => {
                      const tpl = it.tpl;
                      const view = tpl
                        ? { pages: premiumPages[tpl.id] || null, widthMm: tpl.dimensions.widthMm, heightMm: tpl.dimensions.heightMm }
                        : it.saved
                          ? savedPreview(it.saved)
                          : null;
                      const first = view?.pages ? view.pages[0] : null;
                      const name = tpl ? tpl.name : it.saved?.title || '';
                      const where = tpl ? (isPremiumTemplateId(tpl.id) ? 'Premium' : 'Basic layout') : MY_TEMPLATES_CATEGORY;
                      return (
                        <button
                          key={it.id}
                          onClick={() => (tpl ? openBookPreview(tpl) : it.saved && openSavedPreview(it.saved))}
                          className="shrink-0 w-40 p-2 bg-[#141417] border border-white/[0.08] hover:border-[#C6A26B]/50 rounded-md flex flex-col gap-1.5 text-left cursor-pointer"
                        >
                          <span className="h-24 flex items-center justify-center bg-[#0E0E10] rounded-sm overflow-hidden pointer-events-none">
                            {first && view ? (
                              <PagePreview page={first} widthMm={view.widthMm} heightMm={view.heightMm} pxPerMm={88 / view.heightMm} pageNumber={1} />
                            ) : tpl ? (
                              <img src={tpl.coverImage} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                            ) : null}
                          </span>
                          <span className="text-[11px] font-medium text-[#ECEAE4] line-clamp-2">{name}</span>
                          <span className="text-[11px] text-[#98958D]">{where}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* The premium templates, in the brief's four groups */}
              {premiumGroups.map((g) => (
                <section key={g.category} aria-label={`${g.category} templates`} className="space-y-3">
                  <div className="flex items-baseline justify-between gap-3 border-b border-white/[0.06] pb-1.5">
                    <h3 className="text-sm font-semibold text-[#F4F1EA]">{g.category}</h3>
                    <p className="text-[11px] text-[#98958D]">
                      {g.items.length} premium template{g.items.length === 1 ? '' : 's'}, each with its own page size, grid, typefaces and master pages
                    </p>
                  </div>
                  <div className="space-y-3">{g.items.map((tpl) => premiumCard(tpl))}</div>
                </section>
              ))}

              {/* My Templates: the team's saved books, spreads and pages */}
              <section aria-label="My Templates" className="space-y-3">
                <div className="flex items-baseline justify-between gap-3 border-b border-white/[0.06] pb-1.5">
                  <h3 className="text-sm font-semibold text-[#F4F1EA]">My Templates</h3>
                  <p className="text-[11px] text-[#98958D]">Books, spreads and pages your team saved. Each stays separate from the book it came from.</p>
                </div>
                {savedSection(
                  savedShown,
                  narrowed
                    ? 'None of your team\'s templates match.'
                    : 'No saved templates yet. A Designer can save any page, spread or whole book: Layout › Save Page, Spread or Book as Template.'
                )}
              </section>

              {/* Basic layouts: collapsed */}
              <section aria-label="Basic layouts" className="space-y-3">
                <button
                  onClick={() => setShowBasic((v) => !v)}
                  aria-expanded={showBasic}
                  className="w-full flex items-center gap-2 border-b border-white/[0.06] pb-1.5 text-left cursor-pointer"
                >
                  {showBasic ? <ChevronDown className="w-4 h-4 text-[#C6A26B]" /> : <ChevronRight className="w-4 h-4 text-[#C6A26B]" />}
                  <span className="text-sm font-semibold text-[#F4F1EA]">
                    Basic layouts ({narrowed ? `${basicShown.length} match` : `${basicTemplates.length}${generatedPublications.length ? ` + ${generatedPublications.length} generated` : ''}`})
                  </span>
                  <span className="text-[11px] text-[#98958D]">{BASIC_LAYOUTS_LINE}</span>
                </button>

                {showBasic && (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                      {basicShown.map((tpl) => {
                        const isFav = favourites.includes(tpl.id);
                        const kind = tpl.documentKind === 'report' ? 'Report' : 'Book';
                        return (
                          <div
                            key={tpl.id}
                            className="bg-[#141417] border border-white/[0.08] hover:border-[#C6A26B]/50 rounded-md overflow-hidden flex flex-col"
                          >
                            <div
                              onClick={() => openBookPreview(tpl)}
                              className="h-40 relative overflow-hidden cursor-pointer group"
                              style={{ backgroundColor: tpl.designSystem.colors.paper }}
                            >
                              <img
                                src={tpl.coverImage}
                                alt={tpl.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover opacity-85 group-hover:scale-105 transition-transform duration-300"
                              />
                              <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/85 to-transparent" />
                              <div className="absolute top-2 left-2 px-1.5 py-0.5 bg-black/70 text-[11px] font-mono-tabular uppercase tracking-wider text-[#E6CFA5] rounded">
                                {kind}
                              </div>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleFavourite(tpl.id);
                                }}
                                aria-pressed={isFav}
                                aria-label={isFav ? `Remove ${tpl.name} from your favourites` : `Add ${tpl.name} to your favourites`}
                                className="absolute top-2 right-2 p-1.5 bg-black/55 rounded text-white hover:text-[#C6A26B] cursor-pointer"
                              >
                                <Star className="w-3.5 h-3.5" fill={isFav ? '#C6A26B' : 'none'} color={isFav ? '#C6A26B' : 'currentColor'} />
                              </button>
                              <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-[11px] text-[#ECEAE4]">
                                <span className="truncate">{tpl.designSystem.typography.displayFont}</span>
                                <span className="font-mono-tabular shrink-0">
                                  {tpl.dimensions.widthMm}×{tpl.dimensions.heightMm}mm
                                </span>
                              </div>
                            </div>

                            <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                              <div className="space-y-1">
                                <div className="text-xs font-semibold text-[#F4F1EA]">{tpl.name}</div>
                                <div className="text-[11px] text-[#C6A26B]">{tpl.category}</div>
                                <p className="text-[11px] text-[#98958D] line-clamp-2 leading-relaxed">{tpl.description}</p>
                              </div>

                              <div className="flex items-center gap-1.5 pt-2 border-t border-white/[0.06]">
                                <button
                                  onClick={() => openBookPreview(tpl)}
                                  className="flex-1 py-1.5 text-[11px] bg-[#232329] hover:bg-[#2F2F37] text-[#ECEAE4] rounded cursor-pointer"
                                >
                                  Preview
                                </button>
                                {canDesign && (
                                  <button
                                    onClick={() => handleUsePublicationTemplate(tpl)}
                                    className="flex-1 py-1.5 text-[11px] bg-[#C6A26B] hover:bg-[#D5B47F] text-[#121214] font-medium rounded cursor-pointer"
                                  >
                                    Use this template
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* more variations of the same layout */}
                    {canDesign && (
                      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-4 bg-[#141417] border border-white/[0.08] rounded-md">
                        <div className="flex items-center gap-3">
                          <InfinityIcon className="w-5 h-5 text-[#C6A26B] shrink-0" />
                          <div>
                            <div className="text-xs font-semibold text-[#F4F1EA]">More colour and font variations</div>
                            <div className="text-[11px] text-[#98958D]">
                              {generatedPublications.length} variations of the same basic layout are shown above. Make 12 more in other palettes, typefaces
                              and page sizes.
                            </div>
                          </div>
                        </div>
                        <button
                          onClick={() => setPubBatchCount((c) => c + 1)}
                          className="px-4 py-2 bg-[#C6A26B] hover:bg-[#D5B47F] text-[#121214] text-xs font-medium rounded flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Make 12 more variations</span>
                        </button>
                      </div>
                    )}
                  </>
                )}
              </section>

              {nothingShown && (
                <div className="py-10 text-center space-y-2">
                  <p className="text-xs text-[#A19E95]">No templates match these filters.</p>
                  <button onClick={clearFilters} className="px-3 py-1.5 text-xs bg-[#232329] hover:bg-[#2F2F37] text-[#ECEAE4] rounded cursor-pointer">
                    Clear filters
                  </button>
                </div>
              )}
            </div>
          )}

          {/* UNLIMITED EDITABLE VECTOR INFOGRAPHICS TAB */}
          {tab === 'infographics' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {INFOGRAPHIC_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setInfoCat(cat)}
                      className={`px-2.5 py-1 text-[11px] rounded cursor-pointer ${
                        infoCat === cat
                          ? 'bg-[#C6A26B] text-[#121214] font-medium'
                          : 'bg-[#1F1F24] text-[#A19E95] hover:text-white'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <button
                  onClick={() => {
                    setAiMode('infographic');
                    setTab('ai');
                  }}
                  className="px-3 py-1.5 text-xs bg-[#26231D] hover:bg-[#332E24] border border-[#C6A26B]/40 text-[#E6CFA5] rounded flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#C6A26B]" />
                  <span>Generate Custom Infographic with AI</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredInfographics.map((inf) => {
                  const isFav = favorites.includes(inf.id);
                  return (
                    <div
                      key={inf.id}
                      className="bg-[#141417] border border-white/[0.08] hover:border-[#C6A26B]/50 rounded-md overflow-hidden flex flex-col"
                    >
                      <div className="p-2.5 bg-[#0E0E10] relative">
                        <div
                          className="w-full aspect-[16/10] rounded-sm overflow-hidden"
                          dangerouslySetInnerHTML={{
                            __html: renderInfographicToSvgString(inf.defaultData, 480, 300),
                          }}
                        />
                        <button
                          onClick={() => toggleFav(inf.id)}
                          className="absolute top-4 right-4 p-1 bg-black/55 rounded text-white hover:text-[#C6A26B] cursor-pointer"
                        >
                          <Heart
                            className="w-3.5 h-3.5"
                            fill={isFav ? '#C6A26B' : 'none'}
                            color={isFav ? '#C6A26B' : 'currentColor'}
                          />
                        </button>
                      </div>

                      <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                        <div>
                          <div className="text-xs font-semibold text-[#F4F1EA]">{inf.name}</div>
                          <div className="text-[11px] text-[#C6A26B] mt-0.5">{inf.category}</div>
                          <p className="text-[11px] text-[#98958D] mt-1 line-clamp-2">
                            {inf.description}
                          </p>
                        </div>

                        <button
                          onClick={() => {
                            onInsertInfographic(inf);
                            onClose();
                          }}
                          className="w-full py-1.5 text-[11px] bg-[#C6A26B] hover:bg-[#D5B47F] text-[#121214] font-medium rounded flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Insert Editable Vector Infographic</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Endless Procedural Infographics Bar */}
              <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-3 p-4 bg-[#141417] border border-white/[0.08] rounded-md">
                <div className="flex items-center gap-3">
                  <InfinityIcon className="w-5 h-5 text-[#C6A26B] shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-[#F4F1EA]">
                      Unlimited Vector Infographic Synthesizer
                    </div>
                    <div className="text-[11px] text-[#98958D]">
                      Showing {allInfographicTemplates.length} editable SVG infographics (52 built-in +{' '}
                      {generatedInfographics.length} synthesized). Every chart updates live from the right data table.
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => setInfBatchCount((c) => c + 1)}
                  className="px-4 py-2 bg-[#C6A26B] hover:bg-[#D5B47F] text-[#121214] text-xs font-medium rounded flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Generate 12 More Infographics</span>
                </button>
              </div>
            </div>
          )}


          {/* AI UNLIMITED GENERATOR & RECOMMENDER TAB */}
          {tab === 'ai' && (
            <div className="max-w-5xl mx-auto space-y-5">
              {/* Sub-mode switcher */}
              <div className="flex flex-wrap items-center gap-1.5 bg-[#141417] p-1 rounded-md border border-white/[0.08]">
                {(
                  [
                    ['publication', BookOpen, 'Generate Custom Book or Report'],
                    ['infographic', BarChart3, 'Generate Custom Vector Infographic'],
                    ['recommend', FileSpreadsheet, 'Match Existing Library Templates'],
                  ] as const
                ).map(([m, Icon, lbl]) => (
                  <button
                    key={m}
                    onClick={() => setAiMode(m)}
                    className={`flex-1 py-2 px-3 text-xs rounded flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      aiMode === m
                        ? 'bg-[#C6A26B] text-[#121214] font-medium'
                        : 'text-[#A19E95] hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{lbl}</span>
                  </button>
                ))}
              </div>

              {savedNotice && (
                <div className="px-3 py-2 bg-[#1D2A1F] border border-[#6AA87E]/40 rounded text-xs text-[#BCE2C6]">
                  {savedNotice}
                </div>
              )}

              {/* MODE A: AI CUSTOM BOOK / REPORT GENERATOR */}
              {aiMode === 'publication' && (
                <div className="space-y-4">
                  <div className="p-5 bg-[#141417] border border-white/[0.08] rounded-md space-y-4">
                    <div>
                      <h3 className="text-sm font-semibold text-[#F4F1EA]">
                        AI Unlimited Book & Report Architect
                      </h3>
                      <p className="text-xs text-[#98958D] mt-0.5">
                        Generate a complete, bespoke multi-page Adobe InDesign-style Book or Executive Report with custom palette, Google Font pairing, written sections, and a live vector infographic.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] text-[#98958D]">Document Type</span>
                        <select
                          value={aiDocKind}
                          onChange={(e) => setAiDocKind(e.target.value as 'report' | 'book')}
                          className="bg-[#121214] border border-white/[0.1] rounded px-2.5 py-2 text-xs text-[#ECEAE4]"
                        >
                          <option value="report">Executive / Research Report</option>
                          <option value="book">Coffee Table / Editorial Book</option>
                        </select>
                      </label>

                      <label className="md:col-span-2 flex flex-col gap-1">
                        <span className="text-[11px] text-[#98958D]">Physical Trim Size</span>
                        <select
                          value={aiTrimIdx}
                          onChange={(e) => setAiTrimIdx(Number(e.target.value))}
                          className="bg-[#121214] border border-white/[0.1] rounded px-2.5 py-2 text-xs text-[#ECEAE4]"
                        >
                          {TRIM_PRESETS.map((p, idx) => (
                            <option key={p.label} value={idx}>
                              {p.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] text-[#98958D]">Chapters / Sections</span>
                        <select
                          value={aiChapters}
                          onChange={(e) => setAiChapters(Number(e.target.value))}
                          className="bg-[#121214] border border-white/[0.1] rounded px-2.5 py-2 text-xs text-[#ECEAE4]"
                        >
                          {[2, 3, 4, 5, 6].map((n) => (
                            <option key={n} value={n}>
                              {n} sections ({n + 3} pages)
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <label className="md:col-span-2 flex flex-col gap-1">
                        <span className="text-[11px] text-[#98958D]">Publication Topic, Audience & Key Themes</span>
                        <textarea
                          rows={3}
                          value={aiPubPrompt}
                          onChange={(e) => setAiPubPrompt(e.target.value)}
                          placeholder="e.g., 2026 Annual ESG & Carbon Transition Report for a renewable energy group..."
                          className="bg-[#121214] border border-white/[0.1] rounded p-2.5 text-xs text-[#ECEAE4]"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] text-[#98958D]">Art Direction / Aesthetic</span>
                        <select
                          value={aiAesthetic}
                          onChange={(e) => setAiAesthetic(e.target.value)}
                          className="bg-[#121214] border border-white/[0.1] rounded px-2.5 py-2 text-xs text-[#ECEAE4]"
                        >
                          <option>Swiss Editorial Minimalist</option>
                          <option>Luxury Dark Obsidian & Gold</option>
                          <option>Institutional Boardroom Navy</option>
                          <option>Architectural Travertine & Linen</option>
                          <option>Sustainability Forest & Sand</option>
                          <option>High-Contrast Magazine Avant-Garde</option>
                        </select>
                      </label>
                    </div>

                    {aiPubError && <div className="text-xs text-[#E07A5F]">{aiPubError}</div>}

                    <button
                      onClick={() => void handleRunAiPublication()}
                      disabled={aiPubLoading}
                      className="px-4 py-2 bg-[#C6A26B] hover:bg-[#D5B47F] disabled:opacity-50 text-[#121214] text-xs font-medium rounded flex items-center gap-1.5 cursor-pointer"
                    >
                      {aiPubLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {aiPubLoading
                          ? 'Designing Multi-Page Publication...'
                          : `Generate Custom ${aiDocKind === 'report' ? 'Report' : 'Book'} Template`}
                      </span>
                    </button>
                  </div>

                  {aiGeneratedPub && (
                    <div className="p-5 bg-[#141417] border border-[#C6A26B]/40 rounded-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="text-[11px] uppercase tracking-wider text-[#C6A26B]">
                          Generated {aiGeneratedPub.documentKind === 'report' ? 'Report' : 'Book'} ·{' '}
                          {aiGeneratedPub.category}
                        </div>
                        <div className="font-display text-lg text-[#F4F1EA]">{aiGeneratedPub.name}</div>
                        <p className="text-xs text-[#98958D] max-w-2xl">{aiGeneratedPub.description}</p>
                        <div className="flex items-center gap-2 pt-1">
                          {aiGeneratedPub.designSystem.colors.palette.map((c, idx) => (
                            <span
                              key={`${c}_${idx}`}
                              style={{ backgroundColor: c }}
                              className="w-5 h-5 rounded-sm border border-white/25"
                              title={c}
                            />
                          ))}
                          <span className="font-mono-tabular text-[11px] text-[#98958D] ml-1">
                            {aiGeneratedPub.dimensions.widthMm}×{aiGeneratedPub.dimensions.heightMm}mm ·{' '}
                            {aiGeneratedPub.designSystem.typography.displayFont} /{' '}
                            {aiGeneratedPub.designSystem.typography.bodyFont}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          onClick={() => openBookPreview(aiGeneratedPub)}
                          className="px-3 py-2 bg-[#24242A] hover:bg-[#303038] text-xs text-[#ECEAE4] rounded cursor-pointer"
                        >
                          Preview Pages
                        </button>
                        {onSaveCustomBookTemplate && (
                          <button
                            onClick={() => {
                              onSaveCustomBookTemplate(aiGeneratedPub);
                              setSavedNotice(`Saved "${aiGeneratedPub.name}" to My Templates.`);
                            }}
                            className="px-3 py-2 bg-[#24242A] hover:bg-[#303038] text-xs text-[#ECEAE4] rounded flex items-center gap-1 cursor-pointer"
                          >
                            <BookmarkPlus className="w-3.5 h-3.5 text-[#C6A26B]" />
                            <span>Save to My Templates</span>
                          </button>
                        )}
                        <button
                          onClick={() => onCreateBookFromTemplateObject(aiGeneratedPub)}
                          className="px-4 py-2 bg-[#C6A26B] hover:bg-[#D5B47F] text-[#121214] text-xs font-medium rounded cursor-pointer"
                        >
                          Open as Editable Project
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* MODE B: AI CUSTOM VECTOR INFOGRAPHIC GENERATOR */}
              {aiMode === 'infographic' && (
                <div className="space-y-4">
                  <div className="p-5 bg-[#141417] border border-white/[0.08] rounded-md space-y-4">
                    <div>
                      <h3 className="text-sm font-semibold text-[#F4F1EA]">
                        AI Unlimited Vector Infographic Generator
                      </h3>
                      <p className="text-xs text-[#98958D] mt-0.5">
                        Describe any dataset, paste raw numbers or CSV rows, and generate a crisp, print-ready SVG infographic automatically styled to your document palette.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <label className="md:col-span-2 flex flex-col gap-1">
                        <span className="text-[11px] text-[#98958D]">Infographic Topic or Question</span>
                        <input
                          type="text"
                          value={aiInfPrompt}
                          onChange={(e) => setAiInfPrompt(e.target.value)}
                          placeholder="e.g., 5-Year Revenue Growth vs R&D Investment..."
                          className="bg-[#121214] border border-white/[0.1] rounded px-3 py-2 text-xs text-[#ECEAE4]"
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] text-[#98958D]">Visual Layout Type</span>
                        <select
                          value={aiInfVariant}
                          onChange={(e) => setAiInfVariant(e.target.value)}
                          className="bg-[#121214] border border-white/[0.1] rounded px-2.5 py-2 text-xs text-[#ECEAE4]"
                        >
                          {INFOGRAPHIC_VARIANT_CHOICES.map((v) => (
                            <option key={v.value} value={v.value}>
                              {v.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] text-[#98958D]">
                        Optional Raw Data, Numbers, or Notes (leave blank to auto-synthesize realistic benchmarks)
                      </span>
                      <textarea
                        rows={3}
                        value={aiInfRawData}
                        onChange={(e) => setAiInfRawData(e.target.value)}
                        className="bg-[#121214] border border-white/[0.1] rounded p-2.5 text-xs text-[#ECEAE4]"
                      />
                    </label>

                    {aiInfError && <div className="text-xs text-[#E07A5F]">{aiInfError}</div>}

                    <button
                      onClick={() => void handleRunAiInfographic()}
                      disabled={aiInfLoading}
                      className="px-4 py-2 bg-[#C6A26B] hover:bg-[#D5B47F] disabled:opacity-50 text-[#121214] text-xs font-medium rounded flex items-center gap-1.5 cursor-pointer"
                    >
                      {aiInfLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>{aiInfLoading ? 'Synthesizing Vector Infographic...' : 'Generate Live Vector Infographic'}</span>
                    </button>
                  </div>

                  {aiGeneratedInf && (
                    <div className="p-5 bg-[#141417] border border-[#C6A26B]/40 rounded-md grid grid-cols-1 lg:grid-cols-5 gap-5 items-center">
                      <div className="lg:col-span-3 bg-[#0E0E10] p-3 rounded border border-white/[0.08]">
                        <div
                          className="w-full aspect-[16/10] overflow-hidden rounded-sm"
                          dangerouslySetInnerHTML={{
                            __html: renderInfographicToSvgString(aiGeneratedInf, 640, 400),
                          }}
                        />
                      </div>

                      <div className="lg:col-span-2 space-y-3">
                        <div className="text-[11px] uppercase tracking-wider text-[#C6A26B]">
                          {aiGeneratedInf.categoryLabel} · {aiGeneratedInf.variant}
                        </div>
                        <div className="text-sm font-semibold text-[#F4F1EA]">{aiGeneratedInf.title}</div>
                        <p className="text-xs text-[#98958D]">{aiGeneratedInf.subtitle}</p>
                        <div className="font-mono-tabular text-[11px] text-[#A19E95]">
                          {aiGeneratedInf.items.length} editable data entries · Live SVG vector
                        </div>

                        <div className="flex flex-col gap-2 pt-2">
                          <button
                            onClick={() => {
                              onInsertInfographic({
                                id: aiGeneratedInf.templateId,
                                name: aiGeneratedInf.title,
                                category: 'Data & Statistics',
                                variant: aiGeneratedInf.variant,
                                description: aiGeneratedInf.subtitle,
                                tags: ['ai-generated'],
                                defaultWidthMm: 176,
                                defaultHeightMm: 112,
                                defaultData: aiGeneratedInf,
                              });
                              onClose();
                            }}
                            className="w-full py-2 bg-[#C6A26B] hover:bg-[#D5B47F] text-[#121214] text-xs font-medium rounded flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Insert Onto Active Page</span>
                          </button>

                          {onSaveCustomInfographicData && (
                            <button
                              onClick={() => {
                                onSaveCustomInfographicData(aiGeneratedInf);
                                setSavedNotice(`Saved "${aiGeneratedInf.title}" to My Templates.`);
                              }}
                              className="w-full py-2 bg-[#24242A] hover:bg-[#303038] text-[#ECEAE4] text-xs rounded flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <BookmarkPlus className="w-3.5 h-3.5 text-[#C6A26B]" />
                              <span>Save to My Templates</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* MODE C: EXISTING LIBRARY RECOMMENDER */}
              {aiMode === 'recommend' && (
                <div className="space-y-4">
                  <div className="p-5 bg-[#141417] border border-white/[0.08] rounded-md space-y-4">
                    <div>
                      <h3 className="text-sm font-semibold text-[#F4F1EA]">
                        Editorial Library Recommender
                      </h3>
                      <p className="text-xs text-[#98958D] mt-0.5">
                        Match your brief against the 32 curated Books & Reports and 52 built-in Infographics.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <label className="md:col-span-2 flex flex-col gap-1">
                        <span className="text-[11px] text-[#98958D]">Publication Brief</span>
                        <textarea
                          rows={3}
                          value={aiBrief}
                          onChange={(e) => setAiBrief(e.target.value)}
                          className="bg-[#121214] border border-white/[0.1] rounded p-2.5 text-xs text-[#ECEAE4]"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] text-[#98958D]">Data & Visual Complexity</span>
                        <select
                          value={aiComplexity}
                          onChange={(e) => setAiComplexity(e.target.value)}
                          className="bg-[#121214] border border-white/[0.1] rounded px-2.5 py-2 text-xs text-[#ECEAE4]"
                        >
                          <option>Image-led luxury visual book</option>
                          <option>Moderate data & milestones</option>
                          <option>Heavy corporate KPIs & ESG metrics</option>
                          <option>Historical timeline & heritage archive</option>
                        </select>
                      </label>
                    </div>

                    {aiError && <div className="text-xs text-[#E07A5F]">{aiError}</div>}

                    <button
                      onClick={() => void runAiRecommendation()}
                      disabled={aiLoading}
                      className="px-4 py-2 bg-[#C6A26B] hover:bg-[#D5B47F] disabled:opacity-50 text-[#121214] text-xs font-medium rounded flex items-center gap-1.5 cursor-pointer"
                    >
                      {aiLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>{aiLoading ? 'Evaluating Libraries...' : 'Recommend Matching Templates'}</span>
                    </button>
                  </div>

                  {aiRecs && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="p-4 bg-[#141417] border border-white/[0.08] rounded-md space-y-3">
                        <div className="text-xs font-semibold text-[#C6A26B]">
                          Recommended Books & Reports
                        </div>
                        {aiRecs.bookRecommendations.map((rec) => {
                          const tpl = BUILTIN_BOOK_TEMPLATES.find((b) => b.id === rec.templateId);
                          if (!tpl) return null;
                          return (
                            <div
                              key={rec.templateId}
                              className="p-3 bg-[#1B1B1F] border border-white/[0.06] rounded space-y-2"
                            >
                              <div className="text-xs font-medium text-[#F4F1EA]">{tpl.name}</div>
                              <p className="text-[11px] text-[#98958D]">{rec.reason}</p>
                              <button
                                onClick={() => onCreateBookFromTemplate(tpl.id)}
                                className="px-3 py-1 bg-[#C6A26B] text-[#121214] text-[11px] font-medium rounded cursor-pointer"
                              >
                                Use Template
                              </button>
                            </div>
                          );
                        })}
                      </div>

                      <div className="p-4 bg-[#141417] border border-white/[0.08] rounded-md space-y-3">
                        <div className="text-xs font-semibold text-[#C6A26B]">
                          Recommended Editable Infographics
                        </div>
                        {aiRecs.infographicRecommendations.map((rec) => {
                          const inf = BUILTIN_INFOGRAPHIC_TEMPLATES.find((i) => i.id === rec.templateId);
                          if (!inf) return null;
                          return (
                            <div
                              key={rec.templateId}
                              className="p-3 bg-[#1B1B1F] border border-white/[0.06] rounded space-y-2"
                            >
                              <div className="text-xs font-medium text-[#F4F1EA]">{inf.name}</div>
                              <p className="text-[11px] text-[#98958D]">{rec.reason}</p>
                              <button
                                onClick={() => {
                                  onInsertInfographic(inf);
                                  onClose();
                                }}
                                className="px-3 py-1 bg-[#26262C] hover:bg-[#32323B] text-[#ECEAE4] text-[11px] rounded cursor-pointer"
                              >
                                Insert Infographic
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}


          {/* MY TEMPLATES TAB: the saved books, spreads and pages, then saved frames and infographics */}
          {tab === 'my_templates' && (
            <div className="space-y-6">
              {savedSection(
                savedShown,
                narrowed
                  ? 'None of your team\'s templates match.'
                  : 'No saved books, spreads or pages yet. A Designer can save any page, spread or whole book: Layout › Save Page, Spread or Book as Template.'
              )}

              {savedFrames.length > 0 && (
                <section aria-label="Saved frames and infographics" className="space-y-3">
                  <div className="flex items-baseline justify-between gap-3 border-b border-white/[0.06] pb-1.5">
                    <h3 className="text-sm font-semibold text-[#F4F1EA]">Frames and infographics</h3>
                    <p className="text-[11px] text-[#98958D]">Single frames saved from a page; they also wait in the left rail's Elements tab.</p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {savedFrames.map((ct) => (
                      <div key={ct.id} className="p-4 bg-[#141417] border border-white/[0.08] rounded-md flex flex-col justify-between gap-3">
                        <div className="space-y-1">
                          <div className="text-[11px] uppercase tracking-wider text-[#C6A26B]">
                            {ct.templateKind === 'infographic' ? 'Infographic' : 'Frame'} · {ct.category || ct.collectionName}
                          </div>
                          <div className="text-xs font-semibold text-[#F4F1EA]">{ct.title}</div>
                          <p className="text-[11px] text-[#98958D]">{ct.description}</p>
                          {savedByLine(ct) && <p className="text-[11px] text-[#8F8C84]">{savedByLine(ct)}</p>}
                        </div>
                        {canDesign && onInsertCustomTemplate && (
                          <button
                            onClick={() => {
                              onInsertCustomTemplate(ct);
                              onClose();
                            }}
                            className="w-full py-1.5 text-[11px] bg-[#26262C] hover:bg-[#32323B] text-[#ECEAE4] rounded cursor-pointer"
                          >
                            Put it on the current page
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </div>

      {previewProps && <TemplatePreview {...previewProps} />}
    </div>
  );
};

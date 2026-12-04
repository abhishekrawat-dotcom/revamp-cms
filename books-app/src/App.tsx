import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AiEditorialSuggestion,
  AlignAction,
  BookElement,
  BookPage,
  BookProject,
  BookSummary,
  BookTemplate,
  CustomSavedTemplate,
  ImageAsset,
  InDesignTool,
  InfographicData,
  InfographicTemplate,
  PageRotation,
  ProjectVersion,
  UserFontCollection,
} from './types/bookstudio';
import {
  createBook,
  deleteCustomTemplate,
  deleteProjectById,
  fetchPhotoFile,
  knownBase,
  loadBook,
  loadBookList,
  loadCustomTemplates,
  loadFontCollections,
  loadLatest,
  loadMe,
  loadTemplatePrefs,
  recordTemplateUse,
  restoreDeletedPage,
  saveCustomTemplate,
  saveFontCollection,
  saveProject,
  saveTemplateFavourites,
  sendPresence,
  setBookStatus,
  uploadImageAssets,
  uploadPhotoBlob,
  type BooksMe,
  type DeletedPage,
  type PresenceEntry,
} from './services/storageService';
import { ApiError, currentUser, errorText, setActiveBookId, type SignedInUser } from './services/api';
import {
  designChanges,
  mergeBooks,
  rebaseOnto,
  resolveConflicts,
  sameBook,
  type ConflictChoice,
  type MergeConflict,
} from './services/bookRules';
import { personName } from './services/people';
import { exportProjectBackupPackage } from './engines/exportEngine';
import { backupDoneText, BackupError, readBackup, restoreBackup, restoreDoneText } from './engines/backup';
import { emptyPhotoFrame, freeSpotForPhoto } from './engines/placePhoto';
import {
  createInitialSampleProject,
  createProjectFromBookTemplate,
} from './data/sampleProject';
import { EDITORIAL_PHOTOS } from './data/curatedAssets';
import { BUILTIN_INFOGRAPHIC_TEMPLATES } from './data/infographicTemplates';
import { BUILTIN_BOOK_TEMPLATES } from './data/bookTemplates';
import { ensureProjectFontsLoaded } from './engines/fontEngine';
import { getEffectivePageDimensions } from './engines/dimensionEngine';
import { drawnPage, findPage, mapPage, pageRef, readingIndexOf, readingSequence } from './engines/pageFaces';
import { canSpan, moveFramesToPage, pastedFramesPage, pasteFrames, setSpread, spreadOf } from './engines/spreadFrames';
import { migrateBook } from './services/bookCover';
import { coverSlotOf, faceName, readingGroupAt } from './engines/coverWrap';
import { dressTemplateCover, renameBook, softcoverBinding, withCover } from './engines/coverKit';
import { clampZoom, fitZoomFor, stepZoom, zoomCommandOf } from './engines/zoom';
import { finishGesture, gestureBaseAfter, UNDO_LIMIT } from './engines/gestureHistory';
import {
  applyMasterToPage,
  createMasterFromPage,
  detachPageFromMaster,
  newPageLook,
  syncMasterChangesAcrossBook,
} from './engines/masterPageEngine';
import {
  measureTextOverflow,
  splitOverflowTextForContinuation,
} from './engines/textEngine';
import { useFontsVersion } from './engines/textMeasure';
import { collectPlaceholderTexts, editorialCounts, insertPagesAfter, pageFromLayout } from './engines/pourEngine';
import { continueOnNextPage, type ContinueResult } from './engines/flowTools';
import {
  alignAndDistributeElements,
  createProjectFromBookTemplateObject,
} from './engines/unlimitedTemplateEngine';
import {
  bookFromTemplate,
  bookPayload,
  categoryChoices,
  duplicateRecord,
  newTemplateRecord,
  pagesForInsert,
  pagesPayload,
  recordRecent,
  sameSize,
  savedTemplateUse,
  sizeCheck,
  sizeLabel,
  spreadPageIds,
  toggleFavourite,
  MAX_TEMPLATE_BYTES,
  type LibrarySavedTemplate,
  type SavedBook,
  type SavedKind,
  type TemplatePrefs,
} from './engines/templateLibrary';
import { InDesignControlBar } from './components/InDesignControlBar';
import { InDesignToolPalette } from './components/InDesignToolPalette';
import { LeftSidebar, type ComponentDragKind } from './components/LeftSidebar';
import { BookCanvas } from './components/BookCanvas';
import type { VisiblePage } from './components/PageTurn';
import { RightPropertiesPanel } from './components/RightPropertiesPanel';
import { BottomPageNavigator } from './components/BottomPageNavigator';
import { DashboardView } from './components/DashboardView';
import { TemplateUploadModal } from './components/TemplateUploadModal';
import { TemplateLibraryModal } from './components/TemplateLibraryModal';
import { TypographyStudioModal } from './components/TypographyStudioModal';
import { PageDimensionsModal } from './components/PageDimensionsModal';
import { ContentManagerModal } from './components/ContentManagerModal';
import { GlobalDesignSystemModal } from './components/GlobalDesignSystemModal';
import { AiAssistantDrawer } from './components/AiAssistantDrawer';
import { ExportPreflightModal } from './components/ExportPreflightModal';
import { VersionHistoryModal } from './components/VersionHistoryModal';
import { AiAutoFlowModal } from './components/AiAutoFlowModal';
import { MatchReferenceModal } from './components/MatchReferenceModal';
import { LayoutSuggestionsModal } from './components/LayoutSuggestionsModal';
import { DesignCheckPanel } from './components/DesignCheckPanel';
import { MergeConflictsModal, type MergeDialogState } from './components/MergeConflictsModal';
import { EditorialDashboard } from './components/EditorialDashboard';
import { NewPageLayoutPicker } from './components/NewPageLayoutPicker';
import { SaveTemplateDialog, type SaveTemplateForm } from './components/SaveTemplateDialog';
import { FrameContextMenu, type FrameMenuAction } from './components/FrameContextMenu';
import {
  arrangeFrames,
  groupFrames,
  handleArrangeKey,
  LAYER_ORDER_REASON,
  moveFrameTo,
  regroupCopies,
  tidyGroups,
  ungroupFrames,
  type ArrangeAction,
} from './engines/layerOrder';

type ActiveModal =
  | null
  | 'match_reference'
  | 'layout_suggestions'
  | 'upload_template'
  | 'dimensions'
  | 'design_system'
  | 'typography'
  | 'content'
  | 'templates'
  | 'infographics'
  | 'auto_flow'
  | 'export'
  | 'versions'
  | 'ai_assistant';

/** what the top bar and menus open: a modal, or the word counts beside the canvas ('editorial', not a modal) */
type OpenTarget = NonNullable<ActiveModal> | 'editorial' | 'design_check';

/* The studio always holds one book in memory so its panels have something to draw; until a real book is opened that
   is this sample, which is never listed, never saved and never edited (requireBook). */
const PLACEHOLDER_ID = 'proj_forms_of_silence_sample';

/* what the dashboard lists for a book this tab holds in full */
function summaryOf(p: BookProject, extra?: Partial<BookSummary>): BookSummary {
  let words = 0;
  for (const page of p.pages)
    for (const el of page.elements) if (el.text && el.text.trim()) words += el.text.trim().split(/\s+/).length;
  return {
    id: p.id,
    name: p.name,
    status: p.status,
    subtitle: p.subtitle || '',
    category: p.category || '',
    unit: p.unit,
    coverThumbnail: p.coverThumbnail || '',
    dimensions: { widthMm: p.dimensions.widthMm, heightMm: p.dimensions.heightMm },
    pageCount: p.pages.length,
    wordCount: words,
    createdAt: p.createdAt,
    createdBy: '',
    updatedAt: p.updatedAt,
    updatedBy: '',
    ...(extra || {}),
  };
}

interface Notice {
  kind: 'error' | 'info';
  text: string;
  bookId?: string;
  /** said as this book is opened (a backup opened as a book): kept when that book opens, as any other is not */
  openedBook?: string;
}

/* The parts of the studio that change the design: a Content editor is not offered them (the owner, 26 Nov 2026:
   "Content editor = everything except the design"), and the guard in commitProjectUpdate refuses whatever is left. */
const DESIGN_MODALS: Partial<Record<NonNullable<ActiveModal>, string>> = {
  layout_suggestions: 'Only a Designer can change a page\'s layout.',
  match_reference: 'Only a Designer can change the book\'s design.',
  upload_template: 'Only a Designer can import a design template.',
  dimensions: 'Only a Designer can change the page size, margins and bleed.',
  design_system: 'Only a Designer can change the design system.',
  typography: 'Only a Designer can change fonts and text styles.',
  /* the template library ('templates') opens for a Content editor too, read-only: they look through the templates,
     and only a Designer uses, inserts, saves or changes them (Books Phase 5) */
  infographics: 'Only a Designer can add a new infographic. You can change the data, labels and chart type of the ones on the page.',
};

/** what a Content editor sees on a refused change: the rules' own first reason */
function designRefusal(why: string[]): string {
  const first = String(why[0] || 'the design would change').replace(/[.\s]+$/, '');
  return `Only a Designer can change the design: ${first}.`;
}

/* a merge in progress: what it was put together from, kept while the person chooses */
interface PendingMerge {
  bookId: string;
  base: BookProject;
  latest: BookProject;
  mine: BookProject;
  merged: BookProject;
  conflicts: MergeConflict[];
  updatedBy: string;
}

const DEFAULT_FONT_COLLECTION: UserFontCollection = {
  id: 'default_editorial_fonts',
  name: 'My Editorial Fonts',
  fonts: ['Playfair Display', 'Cormorant Garamond', 'Lora', 'Plus Jakarta Sans', 'JetBrains Mono'],
  presets: [],
  updatedAt: new Date().toISOString(),
};

function createElementFromKind(
  kind: ComponentDragKind,
  project: BookProject,
  xMm: number,
  yMm: number,
  zIndex: number,
  customElement?: BookElement
): BookElement {
  if (customElement) {
    return {
      ...structuredClone(customElement),
      id: `el_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      xMm,
      yMm,
      zIndex,
    };
  }

  const ds = project.designSystem;
  const id = `el_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const base = {
    id,
    xMm: Number(xMm.toFixed(1)),
    yMm: Number(yMm.toFixed(1)),
    rotation: 0,
    opacity: 1,
    locked: false,
    hidden: false,
    zIndex,
  };

  switch (kind) {
    case 'heading':
      return {
        ...base,
        name: 'Editorial Heading',
        type: 'text',
        widthMm: 140,
        heightMm: 22,
        textRole: 'heading',
        text: 'Section Heading',
        textStyle: {
          fontFamily: ds.typography.headingFont,
          fontSizePt: ds.typography.scale.headingPt,
          fontWeight: 500,
          color: ds.colors.ink,
          lineHeight: 1.15,
          letterSpacingEm: -0.01,
          textAlign: 'left',
          verticalAlign: 'top',
          paragraphSpacingMm: 3,
          columns: 1,
          columnGapMm: 5,
          insetMm: 0,
        },
      };
    case 'subheading':
      return {
        ...base,
        name: 'Subheading',
        type: 'text',
        widthMm: 120,
        heightMm: 12,
        textRole: 'subheading',
        text: 'ARCHITECTURAL SUBHEADING',
        textStyle: {
          fontFamily: ds.typography.captionFont,
          fontSizePt: 10.5,
          fontWeight: 600,
          color: ds.colors.primaryAccent,
          lineHeight: 1.3,
          letterSpacingEm: 0.14,
          textAlign: 'left',
          verticalAlign: 'top',
          paragraphSpacingMm: 2,
          columns: 1,
          columnGapMm: 5,
          insetMm: 0,
          textTransform: 'uppercase',
        },
      };
    case 'paragraph':
    case 'text_box':
      return {
        ...base,
        name: kind === 'text_box' ? 'Text Frame' : 'Editorial Paragraph',
        type: 'text',
        widthMm: 140,
        heightMm: 62,
        textRole: 'body',
        text: 'Double-click to edit editorial copy inside this locked frame. Surrounding photography and grids remain undisturbed.',
        textStyle: {
          fontFamily: ds.typography.bodyFont,
          fontSizePt: ds.typography.scale.bodyPt,
          fontWeight: 400,
          color: ds.colors.ink,
          lineHeight: 1.55,
          letterSpacingEm: 0,
          textAlign: 'left',
          verticalAlign: 'top',
          paragraphSpacingMm: ds.spacing.paragraphGapMm,
          columns: 1,
          columnGapMm: ds.grid.gutterMm,
          insetMm: 0,
        },
      };
    case 'caption':
      return {
        ...base,
        name: 'Image Caption',
        type: 'text',
        widthMm: 110,
        heightMm: 12,
        textRole: 'caption',
        text: 'Plate 04 — Hand-finished travertine colonnade at late afternoon.',
        textStyle: {
          fontFamily: ds.typography.captionFont,
          fontSizePt: ds.typography.scale.captionPt,
          fontWeight: 400,
          color: ds.colors.mutedInk,
          lineHeight: 1.4,
          letterSpacingEm: 0.02,
          textAlign: 'left',
          verticalAlign: 'top',
          paragraphSpacingMm: 1,
          columns: 1,
          columnGapMm: 4,
          insetMm: 0,
        },
      };
    case 'pull_quote':
      return {
        ...base,
        name: 'Pull Quote',
        type: 'text',
        widthMm: 130,
        heightMm: 42,
        textRole: 'quote',
        text: '“True luxury in print lies in measured silence, generous margins, and the weight of honest paper.”',
        textStyle: {
          fontFamily: ds.typography.quoteFont,
          fontSizePt: ds.typography.scale.quotePt,
          fontWeight: 400,
          fontStyle: 'italic',
          color: ds.colors.ink,
          lineHeight: 1.35,
          letterSpacingEm: 0,
          textAlign: 'left',
          verticalAlign: 'middle',
          paragraphSpacingMm: 2,
          columns: 1,
          columnGapMm: 4,
          insetMm: 2,
        },
      };
    case 'image':
      return {
        ...base,
        name: 'Photograph Frame',
        type: 'image',
        widthMm: 110,
        heightMm: 82,
        image: {
          src: project.imageAssets[0]?.url || EDITORIAL_PHOTOS.courtyard,
          alt: 'Editorial photograph',
          fit: 'cover',
          zoom: 1,
          focalX: 50,
          focalY: 50,
          naturalWidth: project.imageAssets[0]?.widthPx || 1408,
          naturalHeight: project.imageAssets[0]?.heightPx || 1056,
          originalCrop: { zoom: 1, focalX: 50, focalY: 50, fit: 'cover' },
        },
      };
    case 'shape_rect':
      return {
        ...base,
        name: 'Rectangle Block',
        type: 'shape',
        widthMm: 70,
        heightMm: 45,
        shape: {
          shapeKind: 'rectangle',
          fill: ds.colors.surface,
          stroke: ds.colors.primaryAccent,
          strokeWidthMm: 0.3,
          cornerRadiusMm: 0,
        },
      };
    case 'shape_ellipse':
      return {
        ...base,
        name: 'Circle / Oval',
        type: 'shape',
        widthMm: 50,
        heightMm: 50,
        shape: {
          shapeKind: 'ellipse',
          fill: ds.colors.surface,
          stroke: ds.colors.primaryAccent,
          strokeWidthMm: 0.4,
          cornerRadiusMm: 0,
        },
      };
    case 'line':
      return {
        ...base,
        name: 'Hairline Rule',
        type: 'line',
        widthMm: 120,
        heightMm: 2,
        shape: {
          shapeKind: 'rule',
          fill: 'transparent',
          stroke: ds.colors.primaryAccent,
          strokeWidthMm: 0.35,
          cornerRadiusMm: 0,
        },
      };
    case 'background_panel':
      return {
        ...base,
        name: 'Tinted Editorial Panel',
        type: 'shape',
        widthMm: 150,
        heightMm: 90,
        zIndex: 1,
        shape: {
          shapeKind: 'rectangle',
          fill: ds.colors.surface,
          stroke: 'transparent',
          strokeWidthMm: 0,
          cornerRadiusMm: 0,
        },
      };
    case 'decorative_frame':
      return {
        ...base,
        name: 'Architectural Border Frame',
        type: 'decorative',
        widthMm: 140,
        heightMm: 180,
        shape: {
          shapeKind: 'frame',
          fill: 'transparent',
          stroke: ds.colors.primaryAccent,
          strokeWidthMm: 0.5,
          cornerRadiusMm: 0,
        },
      };
    case 'page_number':
      return {
        ...base,
        name: 'Page Number',
        type: 'pageNumber',
        widthMm: 20,
        heightMm: 8,
        textRole: 'folio',
        text: '{{page}}',
        textStyle: {
          fontFamily: ds.typography.numericalFont,
          fontSizePt: ds.typography.scale.folioPt,
          fontWeight: 500,
          color: ds.colors.mutedInk,
          lineHeight: 1.2,
          letterSpacingEm: 0.08,
          textAlign: 'right',
          verticalAlign: 'middle',
          paragraphSpacingMm: 0,
          columns: 1,
          columnGapMm: 0,
          insetMm: 0,
        },
      };
    case 'header':
      return {
        ...base,
        name: 'Running Header',
        type: 'header',
        widthMm: 140,
        heightMm: 7,
        textRole: 'running_head',
        text: project.name.toUpperCase(),
        textStyle: {
          fontFamily: ds.typography.captionFont,
          fontSizePt: 7.5,
          fontWeight: 500,
          color: ds.colors.mutedInk,
          lineHeight: 1.2,
          letterSpacingEm: 0.14,
          textAlign: 'left',
          verticalAlign: 'middle',
          paragraphSpacingMm: 0,
          columns: 1,
          columnGapMm: 0,
          insetMm: 0,
          textTransform: 'uppercase',
        },
      };
    case 'footer':
      return {
        ...base,
        name: 'Running Footer',
        type: 'footer',
        widthMm: 140,
        heightMm: 7,
        textRole: 'running_head',
        text: 'COLLECTOR EDITION · ARCHIVAL PRINT',
        textStyle: {
          fontFamily: ds.typography.captionFont,
          fontSizePt: 7.5,
          fontWeight: 400,
          color: ds.colors.mutedInk,
          lineHeight: 1.2,
          letterSpacingEm: 0.12,
          textAlign: 'left',
          verticalAlign: 'middle',
          paragraphSpacingMm: 0,
          columns: 1,
          columnGapMm: 0,
          insetMm: 0,
          textTransform: 'uppercase',
        },
      };
    case 'logo':
      return {
        ...base,
        name: 'Publisher Imprint',
        type: 'logo',
        widthMm: 55,
        heightMm: 10,
        textRole: 'caption',
        text: 'ATELIER PRESS',
        textStyle: {
          fontFamily: ds.typography.displayFont,
          fontSizePt: 10,
          fontWeight: 600,
          color: ds.colors.ink,
          lineHeight: 1.2,
          letterSpacingEm: 0.22,
          textAlign: 'center',
          verticalAlign: 'middle',
          paragraphSpacingMm: 0,
          columns: 1,
          columnGapMm: 0,
          insetMm: 0,
          textTransform: 'uppercase',
        },
      };
    case 'infographic': {
      const tpl = BUILTIN_INFOGRAPHIC_TEMPLATES[0];
      return {
        ...base,
        name: tpl.name,
        type: 'infographic',
        widthMm: Math.min(170, project.dimensions.widthMm - 36),
        heightMm: 112,
        infographic: {
          ...structuredClone(tpl.defaultData),
          fontFamily: ds.typography.captionFont,
          backgroundColor: ds.colors.surface,
          textColor: ds.colors.ink,
          accentColor: ds.colors.primaryAccent,
          secondaryColor: ds.colors.secondaryAccent,
        },
      };
    }
  }
}

/* Fitting the zoom to the page or spread: engines/zoom.ts fitZoomFor (100% is real size on screen since the design
   team's feedback of 30 Nov 2026; the canvas scrolls, with a pasteboard and pinned rulers). */

export default function App() {
  const [user, setUser] = useState<SignedInUser | null>(null);
  /* this person's Books role (GET /api/books/me); until it is known, and if it cannot be read, nothing of the design
     is offered (fails closed) */
  const [me, setMe] = useState<BooksMe | null>(null);
  const [accessError, setAccessError] = useState('');
  const canDesign = me?.canDesign === true;
  const [view, setView] = useState<'studio' | 'dashboard'>('dashboard');
  const [projects, setProjects] = useState<BookProject[]>(() => [createInitialSampleProject()]);
  const [activeProjectId, setActiveProjectId] = useState<string>(PLACEHOLDER_ID);
  const [bookList, setBookList] = useState<BookSummary[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  /* what the busy book's card says ('' while it is being opened: its Open button says so) */
  const [busyText, setBusyText] = useState('');
  /* a backup being opened from the dashboard: how far it is */
  const [restoring, setRestoring] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  /* A notice sits under the top bar and its menus (the bar is z-[45], InDesignControlBar.tsx, and a flex item with a
     z-index is its own layer, so its menus are only as high as the bar) and under dialogs (z-50+): at z-40 it no longer
     covers Window › Template Library after a save (browser QA 30 Nov 2026). A plain note goes by itself after 6 s; a
     problem stays until it is dismissed. */
  useEffect(() => {
    if (!notice || notice.kind !== 'info') return;
    const shown = notice;
    const t = window.setTimeout(() => setNotice((n) => (n === shown ? null : n)), 6000);
    return () => window.clearTimeout(t);
  }, [notice]);
  const [activePageId, setActivePageId] = useState<string>('');
  const [selectedElementIds, setSelectedElementIds] = useState<string[]>([]);
  const [clipboardElements, setClipboardElements] = useState<BookElement[]>([]);

  const [customTemplates, setCustomTemplates] = useState<LibrarySavedTemplate[]>([]);
  /* this person's favourite templates and the last 8 they used (GET/PUT /api/books/prefs, each person's own) */
  const [templatePrefs, setTemplatePrefs] = useState<TemplatePrefs>({ favourites: [], recent: [] });
  const templatePrefsRef = useRef(templatePrefs);
  templatePrefsRef.current = templatePrefs;
  /* each answer from the server is applied only when no newer change of the same list was made meanwhile */
  const favSeqRef = useRef(0);
  const recentSeqRef = useRef(0);
  /* "Save page / spread / book as template": the dialog's kind while it is open */
  const [saveTemplateKind, setSaveTemplateKind] = useState<SavedKind | null>(null);
  const [fontCollection, setFontCollection] = useState<UserFontCollection>(DEFAULT_FONT_COLLECTION);

  // Workspace view states
  // 1 = real size on screen (engines/zoom.ts); fitted when a book opens
  const [zoom, setZoom] = useState(0.4);
  const [viewMode, setViewMode] = useState<'spread' | 'single'>('spread');
  const [previewMode, setPreviewMode] = useState(false);
  const [showGuides, setShowGuides] = useState(true);
  /* View › Show bleed: what runs into the bleed shows past the trim on the canvas, veiled (engines/spreadFrames.ts) */
  const [showBleed, setShowBleed] = useState(true);
  const [showRulers, setShowRulers] = useState(true);
  const [snapToGrid, setSnapToGrid] = useState(false);
  const [snapToObjects, setSnapToObjects] = useState(true);
  const [canvasViewRotation, setCanvasViewRotation] = useState<PageRotation>(0);
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [activeTool, setActiveTool] = useState<InDesignTool>('select');

  // Modals & AI prompt
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [historyTab, setHistoryTab] = useState<'versions' | 'deleted' | 'activity'>('versions');
  /* the word counts beside the canvas: not a modal, so the book stays editable and the counts follow every change */
  const [showEditorial, setShowEditorial] = useState(false);
  /* Phase 6: the design consistency check, a drawer beside the canvas like the word counts (one of the two at a time) */
  const [showDesignCheck, setShowDesignCheck] = useState(false);
  /* the Content manager opens on its manuscript, its word counts, or "Pour manuscript into frames" */
  const [contentView, setContentView] = useState<'manuscript' | 'analytics' | 'pour'>('manuscript');
  /* "Add page" (1) and "Insert spread" (2) first ask which of the book's layouts the new page is made from */
  const [pagePicker, setPagePicker] = useState<{ count: 1 | 2 } | null>(null);
  const [aiInitialPrompt, setAiInitialPrompt] = useState('');
  /* the frame menu a right-click on a frame opens (FrameContextMenu), and "Edit myself" asking the canvas to type a
     frame's words on the page (a new seq each time) */
  const [frameMenu, setFrameMenu] = useState<{ pageId: string; elementId: string; x: number; y: number } | null>(null);
  const [canvasTextRequest, setCanvasTextRequest] = useState<{ elementId: string; seq: number } | null>(null);

  // Save & History stacks
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'unsaved'>('saved');
  const [undoStack, setUndoStack] = useState<BookProject[]>([]);
  const [redoStack, setRedoStack] = useState<BookProject[]>([]);
  /* One undo step per canvas gesture (engines/gestureHistory.ts): the book as it was before a gesture's first
     unrecorded change; handleGestureEnd records it as one step. */
  const gestureBaseRef = useRef<BookProject | null>(null);
  const autosaveTimerRef = useRef<number | null>(null);
  const hydratedRef = useRef(false);

  // Who else has the open book (POST /api/books/presence every 30 s and on page change)
  const [presence, setPresence] = useState<PresenceEntry[]>([]);

  /* Putting two people's saves together (a save refused as stale): while the newest copy is read, autosave waits
     (mergingRef); while the person chooses between conflicting changes, edits wait too (editsBlockedRef), so what
     is saved is exactly what was put together. */
  const [mergeDialog, setMergeDialog] = useState<MergeDialogState | null>(null);
  const [mergeBusy, setMergeBusy] = useState(false);
  const mergingRef = useRef<string | null>(null);
  const editsBlockedRef = useRef(false);
  const pendingMergeRef = useRef<PendingMerge | null>(null);
  const mergeRunsRef = useRef(0);
  /** the save (and any merge it led to) still running, so a page restore can wait for it */
  const saveChainRef = useRef<Promise<boolean> | null>(null);

  // the newest values, for callbacks that run after an await
  const projectsRef = useRef(projects);
  projectsRef.current = projects;
  const activeProjectIdRef = useRef(activeProjectId);
  activeProjectIdRef.current = activeProjectId;
  const canDesignRef = useRef(canDesign);
  canDesignRef.current = canDesign;

  const activeProject = useMemo(
    () =>
      projects.find((p) => p.id === activeProjectId) ||
      projects.find((p) => p.id === PLACEHOLDER_ID) ||
      projects[0],
    [projects, activeProjectId]
  );
  const realBookOpen = activeProject.id !== PLACEHOLDER_ID;
  useEffect(() => {
    setNotice((n) => (n && n.kind === 'info' && n.openedBook !== activeProject.id ? null : n));
  }, [activeProject.id]);

  // the open book's id goes with its AI calls, so its AI use is counted against it
  useEffect(() => {
    setActiveBookId(realBookOpen ? activeProject.id : '');
  }, [activeProject.id, realBookOpen]);

  const upsertSummary = useCallback((p: BookProject, extra?: Partial<BookSummary>) => {
    if (p.id === PLACEHOLDER_ID) return;
    setBookList((list) => {
      const prev = list.find((b) => b.id === p.id);
      const next = summaryOf(p, { createdBy: prev?.createdBy || '', updatedBy: prev?.updatedBy || '', ...(extra || {}) });
      return [next, ...list.filter((b) => b.id !== p.id)];
    });
  }, []);

  /* something that changes a book needs a book open: from the dashboard with none open, it says so instead of
     changing the hidden sample */
  const requireBook = (what: string): boolean => {
    if (activeProject.id !== PLACEHOLDER_ID) return true;
    setNotice({ kind: 'info', text: `Open a book, or start a new one, to ${what}.` });
    return false;
  };

  /* what only a Designer may do (the server refuses it too, 403 'designer-only'): said plainly instead of tried */
  const requireDesigner = (sentence: string): boolean => {
    if (canDesignRef.current) return true;
    setNotice({ kind: 'info', text: sentence });
    return false;
  };

  const openModal = (m: OpenTarget) => {
    if (m === 'editorial') {
      setShowDesignCheck(false);
      setShowEditorial((o) => !o);
      return;
    }
    if (m === 'design_check') {
      setShowEditorial(false);
      setShowDesignCheck((o) => !o);
      return;
    }
    if (m === 'content') setContentView('manuscript');
    const locked = DESIGN_MODALS[m];
    if (locked && !canDesignRef.current) {
      setNotice({ kind: 'info', text: locked });
      return;
    }
    if (m === 'versions') setHistoryTab('versions');
    setActiveModal(m);
  };

  const activePageIndex = useMemo(() => {
    const idx = activeProject.pages.findIndex((p) => p.id === activePageId);
    return idx >= 0 ? idx : 0;
  }, [activeProject.pages, activePageId]);

  /* the cover's pages (Books batch 2): the outside wrap or an inside page is worked on like a page, found by its id; it
     is not one of the book's pages (no page number, no place among the spreads) */
  const activeCoverSlot = useMemo(
    () => coverSlotOf({ pages: activeProject.pages, cover: activeProject.cover }, activePageId),
    [activeProject.pages, activeProject.cover, activePageId]
  );
  const activePage = (activeCoverSlot ? findPage(activeProject, activePageId) : undefined) || activeProject.pages[activePageIndex] || activeProject.pages[0];
  /* the page a dialog that works on the book's pages starts from: the page open, or page 1 while the cover is open */
  const activeInnerPage = activeCoverSlot ? activeProject.pages[0] || activePage : activePage;

  const selectedElement = useMemo(() => {
    if (selectedElementIds.length !== 1) return null;
    return activePage.elements.find((e) => e.id === selectedElementIds[0]) || null;
  }, [activePage.elements, selectedElementIds]);

  /* the top bar's word count and "don't fit" count: the word counts' own figures (measured again when fonts load) */
  const fontsVersion = useFontsVersion();
  const analytics = useMemo(() => {
    void fontsVersion;
    return editorialCounts(activeProject, measureTextOverflow);
  }, [activeProject, fontsVersion]);

  // Ensure activePageId is always valid
  useEffect(() => {
    if (activeProject && (!activePageId || !findPage(activeProject, activePageId))) {
      setActivePageId(activeProject.pages[0]?.id || '');
    }
  }, [activeProject, activePageId]);

  // Load Google Fonts used in active project
  useEffect(() => {
    if (activeProject) {
      ensureProjectFontsLoaded(activeProject);
    }
  }, [activeProject]);

  // The team's books (summaries: a book is read whole when it is opened), saved templates and this person's fonts
  const hydrateFromStorage = useCallback(async () => {
    setListLoading(true);
    setListError('');
    try {
      setBookList(await loadBookList());
    } catch (err) {
      setListError(errorText(err, 'The books could not be loaded.'));
    } finally {
      setListLoading(false);
      hydratedRef.current = true;
    }
    try {
      const [loadedTemplates, loadedFonts] = await Promise.all([loadCustomTemplates(), loadFontCollections()]);
      setCustomTemplates(loadedTemplates);
      if (loadedFonts.length > 0) setFontCollection(loadedFonts[0]);
    } catch (err) {
      setNotice({ kind: 'error', text: errorText(err, 'Your saved templates and fonts could not be loaded.') });
    }
    /* favourites and recently used are a convenience: if they can't be read the library still works, with none shown */
    const favSeq = favSeqRef.current;
    const recentSeq = recentSeqRef.current;
    loadTemplatePrefs().then(
      (prefs) =>
        setTemplatePrefs((p) => ({
          favourites: favSeq === favSeqRef.current ? prefs.favourites : p.favourites,
          recent: recentSeq === recentSeqRef.current ? prefs.recent : p.recent,
        })),
      () => {}
    );
  }, []);

  // signed in (auth.js) -> this person's Books role -> the books; a person without Books sees why, and nothing else
  useEffect(() => {
    let active = true;
    const ready = window.RevampAuth ? window.RevampAuth.whenResolved() : Promise.resolve();
    ready.then(async () => {
      if (!active) return;
      setUser(currentUser());
      try {
        const who = await loadMe();
        if (!active) return;
        setMe(who);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.code === 'no-books') {
          setAccessError(err.message);
          setListLoading(false);
          return;
        }
        setMe({ role: 'content', email: currentUser()?.email || '', canDesign: false });
        setNotice({
          kind: 'error',
          text: errorText(err, 'Your Books role could not be read.') + ' Until you reload the page, only content can be changed.',
        });
      }
      void hydrateFromStorage();
    });
    return () => {
      active = false;
    };
  }, [hydrateFromStorage]);

  /* the person's role can be shown before any book is open, and a Content editor never sees a design tool selected */
  useEffect(() => {
    if (!canDesign && !['select', 'direct_select', 'hand', 'zoom'].includes(activeTool)) setActiveTool('select');
  }, [canDesign, activeTool]);

  const applyBookFromServer = useCallback(
    (prevBase: BookProject | null, book: BookProject) => {
      setProjects((list) => list.map((p) => (p.id === book.id ? book : p)));
      if (activeProjectIdRef.current === book.id) {
        if (prevBase) {
          setUndoStack((st) => st.map((s) => rebaseOnto(prevBase, s, book)));
          setRedoStack((st) => st.map((s) => rebaseOnto(prevBase, s, book)));
          if (gestureBaseRef.current?.id === book.id) gestureBaseRef.current = rebaseOnto(prevBase, gestureBaseRef.current, book);
        } else {
          setUndoStack([]);
          setRedoStack([]);
          gestureBaseRef.current = null;
        }
      }
      setSaveState('saved');
      upsertSummary(book);
    },
    [upsertSummary]
  );

  /* A save refused because someone else saved first: their newest copy is read and put together with this tab's
     book from the copy both started at. Nothing in conflict -> saved at once; otherwise the person chooses. */
  const mergeWithLatestRef = useRef<(bookId: string, updatedBy: string) => Promise<boolean>>(async () => false);

  // Schedule debounced autosave whenever active project mutates
  const persistProjectNow = useCallback(
    (proj: BookProject): Promise<boolean> => {
      const run = (async (): Promise<boolean> => {
        if (proj.id === PLACEHOLDER_ID) return true;
        if (mergingRef.current === proj.id) return false; // the merge under way saves when it is done
        setSaveState('saving');
        try {
          await saveProject(proj);
          mergeRunsRef.current = 0;
          // saved, unless something newer is already in the editor (its own autosave follows)
          const held = projectsRef.current.find((p) => p.id === proj.id);
          setSaveState(!held || held === proj || sameBook(held, proj) ? 'saved' : 'unsaved');
          upsertSummary(proj, { updatedBy: user?.email || me?.email || '' });
          setNotice((n) => (n && n.bookId === proj.id ? null : n));
          return true;
        } catch (err) {
          if (err instanceof ApiError && err.code === 'stale') {
            return mergeWithLatestRef.current(proj.id, String((err.data && err.data.updatedBy) || ''));
          }
          setSaveState('unsaved');
          if (err instanceof ApiError && err.code === 'design-only') {
            const changes = Array.isArray(err.data.changes) ? (err.data.changes as string[]) : [];
            pendingMergeRef.current = null;
            setMergeDialog({
              mode: 'cannot',
              bookId: proj.id,
              bookName: proj.name,
              updatedBy: '',
              conflicts: [],
              title: 'This change cannot be saved',
              reason: designRefusal(changes.length ? changes : [err.message]),
            });
            editsBlockedRef.current = true;
            return false;
          }
          setNotice({
            kind: 'error',
            bookId: proj.id,
            text: errorText(err, 'The book could not be saved.') + ' Your changes are still here; they will be saved with your next change.',
          });
          return false;
        }
      })();
      saveChainRef.current = run;
      const settle = () => {
        if (saveChainRef.current === run) saveChainRef.current = null;
      };
      run.then(settle, settle);
      return run;
    },
    [upsertSummary, user, me]
  );

  /** One autosave, 1.6 s after the newest change (each change moves it on); none while a merge is being made. */
  const scheduleAutosave = useCallback(
    (proj: BookProject) => {
      if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
      if (mergingRef.current === proj.id) return; // the merge saves the book when it is done
      autosaveTimerRef.current = window.setTimeout(() => void persistProjectNow(proj), 1600);
    },
    [persistProjectNow]
  );

  /* the merged book becomes this tab's book and its new base, history moves onto it, and it is saved */
  const finishMerge = useCallback(
    async (pm: PendingMerge, finalBook: BookProject): Promise<boolean> => {
      if (!canDesignRef.current) {
        const why = designChanges(pm.latest, finalBook);
        if (why.length) {
          pendingMergeRef.current = pm;
          editsBlockedRef.current = true;
          setMergeDialog({
            mode: 'cannot',
            bookId: pm.bookId,
            bookName: pm.mine.name,
            updatedBy: pm.updatedBy,
            conflicts: [],
            reason: `${personName(pm.updatedBy)} changed the design, and your changes still use the old one (${why[0].replace(/[.\s]+$/, '')}). Only a Designer can put those together.`,
          });
          setSaveState('unsaved');
          return false;
        }
      }
      setProjects((list) => list.map((p) => (p.id === pm.bookId ? finalBook : p)));
      if (activeProjectIdRef.current === pm.bookId) {
        setUndoStack((st) => st.map((s) => rebaseOnto(pm.base, s, pm.latest)));
        setRedoStack((st) => st.map((s) => rebaseOnto(pm.base, s, pm.latest)));
        if (gestureBaseRef.current?.id === pm.bookId) gestureBaseRef.current = rebaseOnto(pm.base, gestureBaseRef.current, pm.latest);
      }
      upsertSummary(finalBook);
      pendingMergeRef.current = null;
      editsBlockedRef.current = false;
      mergingRef.current = null;
      setMergeDialog(null);
      projectsRef.current = projectsRef.current.map((p) => (p.id === pm.bookId ? finalBook : p));
      const ok = await persistProjectNow(finalBook);
      if (ok) setNotice({ kind: 'info', text: `Merged with ${personName(pm.updatedBy)}'s changes.` });
      return ok;
    },
    [persistProjectNow, upsertSummary]
  );

  mergeWithLatestRef.current = async (bookId: string, updatedByHint: string): Promise<boolean> => {
    if (mergingRef.current || editsBlockedRef.current) return false;
    mergingRef.current = bookId;
    if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = null;
    mergeRunsRef.current += 1;
    setSaveState('saving');
    const base = knownBase(bookId);
    let latest: BookProject;
    let updatedBy = updatedByHint;
    try {
      const r = await loadLatest(bookId);
      latest = r.book;
      updatedBy = r.updatedBy || updatedByHint;
    } catch (err) {
      mergingRef.current = null;
      setSaveState('unsaved');
      setNotice({
        kind: 'error',
        bookId,
        text: 'Someone else saved this book, and their copy could not be read: ' + errorText(err, 'please try again.') + ' Your changes are still here.',
      });
      return false;
    }
    const mine = projectsRef.current.find((p) => p.id === bookId);
    if (!mine) {
      mergingRef.current = null;
      return false;
    }
    const cannot = (reason: string) => {
      pendingMergeRef.current = { bookId, base: base || latest, latest, mine, merged: latest, conflicts: [], updatedBy };
      editsBlockedRef.current = true;
      setMergeDialog({ mode: 'cannot', bookId, bookName: mine.name, updatedBy, conflicts: [], reason });
      setSaveState('unsaved');
      return false;
    };
    if (!base) return cannot('This tab has no record of the copy you started from, so your changes cannot be put together with the newer one automatically.');
    if (mergeRunsRef.current > 4) return cannot('The book keeps changing while your changes are saved, so they could not be put together.');
    let pm: PendingMerge;
    try {
      const { merged, conflicts } = mergeBooks(base, mine, latest);
      pm = { bookId, base, latest, mine, merged, conflicts, updatedBy };
    } catch (err) {
      return cannot('Your changes and the newer saved copy could not be compared (' + errorText(err, 'unexpected content') + ').');
    }
    const { merged, conflicts } = pm;
    if (conflicts.length) {
      pendingMergeRef.current = pm;
      editsBlockedRef.current = true;
      setMergeDialog({ mode: 'conflicts', bookId, bookName: mine.name, updatedBy, conflicts });
      setSaveState('unsaved');
      return false;
    }
    return finishMerge(pm, merged);
  };

  /* the person's choice for each conflict -> the book that is saved */
  const handleResolveMerge = async (choices: Record<string, ConflictChoice>) => {
    const pm = pendingMergeRef.current;
    if (!pm) return;
    setMergeBusy(true);
    try {
      await finishMerge(pm, resolveConflicts(pm.merged, pm.conflicts, choices));
    } finally {
      setMergeBusy(false);
    }
  };

  /* the way out that loses nothing saved: the newest copy is opened (this tab's unsaved changes are let go) */
  const handleUseLatest = async () => {
    const pm = pendingMergeRef.current;
    const bookId = mergeDialog?.bookId || pm?.bookId;
    if (!bookId) return;
    setMergeBusy(true);
    try {
      const latest = pm ? pm.latest : (await loadLatest(bookId)).book;
      setProjects((list) => list.map((p) => (p.id === bookId ? latest : p)));
      if (activeProjectIdRef.current === bookId) {
        setUndoStack([]);
        setRedoStack([]);
        gestureBaseRef.current = null;
      }
      setSaveState('saved');
      upsertSummary(latest);
      pendingMergeRef.current = null;
      editsBlockedRef.current = false;
      mergingRef.current = null;
      mergeRunsRef.current = 0;
      setMergeDialog(null);
      setNotice({ kind: 'info', text: 'The newest saved copy of the book is open.' });
    } catch (err) {
      setNotice({ kind: 'error', text: errorText(err, 'The newer copy could not be opened. Please try again.') });
    } finally {
      setMergeBusy(false);
    }
  };

  /* Designers only: this tab's version kept as a new book, and the shared book read again, so neither is lost */
  const handleKeepMineAsCopy = async () => {
    const pm = pendingMergeRef.current;
    const bookId = mergeDialog?.bookId || pm?.bookId;
    if (!bookId || !requireDesigner('Only Designers can start a new book.')) return;
    const mine = projectsRef.current.find((p) => p.id === bookId) || pm?.mine;
    if (!mine) return;
    setMergeBusy(true);
    const now = new Date().toISOString();
    const copy: BookProject = {
      ...structuredClone(mine),
      id: `proj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: `${mine.name} (my version)`,
      createdAt: now,
      updatedAt: now,
    };
    pendingMergeRef.current = null;
    editsBlockedRef.current = false;
    mergingRef.current = null;
    mergeRunsRef.current = 0;
    setMergeDialog(null);
    setProjects((prev) => [copy, ...prev]);
    setActiveProjectId(copy.id);
    setUndoStack([]);
    setRedoStack([]);
    gestureBaseRef.current = null;
    try {
      await persistProjectNow(copy);
      // the book that was saved elsewhere is read again, so this tab does not keep the refused version
      const latest = pm && pm.latest ? pm.latest : (await loadLatest(bookId)).book;
      setProjects((prev) => prev.map((p) => (p.id === bookId ? latest : p)));
    } catch {
      setProjects((prev) => prev.filter((p) => p.id !== bookId));
    } finally {
      setMergeBusy(false);
    }
  };

  // leaving with changes that have not reached the server asks first
  useEffect(() => {
    if (saveState === 'saved') return;
    const onLeave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [saveState]);

  /* Every change to the open book comes here. A Content editor's change that would alter the design (the shared
     rules' designChanges) is not applied, so the editor never sends a save the server refuses. `gesture`: an
     unrecorded change that is part of a canvas gesture (a drag, a resize, typing, arrow nudges), recorded as one undo
     step when the gesture ends. */
  const commitProjectUpdate = useCallback(
    (updater: (prev: BookProject) => BookProject, recordHistory = true, gesture = false) => {
      setProjects((prevList) => {
        const current = prevList.find((p) => p.id === activeProjectId);
        if (!current || current.id === PLACEHOLDER_ID) return prevList;
        if (editsBlockedRef.current) return prevList;
        const next = {
          ...updater(current),
          updatedAt: new Date().toISOString(),
        };
        if (!canDesignRef.current) {
          const why = designChanges(current, next);
          if (why.length) {
            setNotice({ kind: 'info', text: designRefusal(why) });
            return prevList;
          }
        }

        if (recordHistory) {
          setUndoStack((stack) => [...stack.slice(-39), structuredClone(current)]);
          setRedoStack([]);
        } else if (gesture) {
          gestureBaseRef.current = gestureBaseAfter(gestureBaseRef.current, current);
        }

        setSaveState('unsaved');
        scheduleAutosave(next);

        return prevList.map((p) => (p.id === current.id ? next : p));
      });
    },
    [activeProjectId, scheduleAutosave]
  );

  /* A canvas gesture has ended (BookCanvas onGestureEnd, or a pause after arrow-key nudges): its changes become one
     undo step, read after every change of the gesture has been applied (inside the state update). Nothing is
     recorded when the gesture changed nothing. */
  const handleGestureEnd = useCallback(() => {
    if (!gestureBaseRef.current) return;
    setProjects((list) => {
      const base = gestureBaseRef.current;
      if (!base) return list;
      gestureBaseRef.current = null;
      const stack = finishGesture(base, list.find((p) => p.id === base.id), [], UNDO_LIMIT);
      if (stack) {
        const step = structuredClone(stack[stack.length - 1]);
        setUndoStack((st) => [...st.slice(-(UNDO_LIMIT - 1)), step]);
        setRedoStack([]);
      }
      return list;
    });
  }, []);

  /* undo and redo put back a whole earlier state; for a Content editor only one that keeps the design as it is now */
  const applyHistoryState = useCallback(
    (state: BookProject) => {
      setProjects((list) => list.map((p) => (p.id === state.id ? state : p)));
      setSaveState('unsaved');
      // an undone change is saved like any other
      scheduleAutosave(state);
    },
    [scheduleAutosave]
  );

  const handleUndo = useCallback(() => {
    if (editsBlockedRef.current) return;
    /* a gesture still open (arrow nudges within their pause): undo takes it back as one step */
    const pending = gestureBaseRef.current;
    if (pending) {
      gestureBaseRef.current = null;
      if (finishGesture(pending, activeProject, [])) {
        if (!canDesignRef.current && designChanges(activeProject, pending).length) {
          gestureBaseRef.current = pending;
        } else {
          setRedoStack((r) => [...r.slice(-39), structuredClone(activeProject)]);
          applyHistoryState(pending);
          return;
        }
      }
    }
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    if (previous.id !== activeProject.id) return;
    if (!canDesignRef.current) {
      const why = designChanges(activeProject, previous);
      if (why.length) {
        setNotice({ kind: 'info', text: designRefusal(why) });
        return;
      }
    }
    setUndoStack(undoStack.slice(0, -1));
    setRedoStack((r) => [...r.slice(-39), structuredClone(activeProject)]);
    applyHistoryState(previous);
  }, [undoStack, activeProject, applyHistoryState]);

  const handleRedo = useCallback(() => {
    if (editsBlockedRef.current) return;
    /* a gesture still open is a new change: it is recorded, and there is nothing left to redo */
    if (gestureBaseRef.current) {
      handleGestureEnd();
      return;
    }
    if (redoStack.length === 0) return;
    const restored = redoStack[redoStack.length - 1];
    if (restored.id !== activeProject.id) return;
    if (!canDesignRef.current) {
      const why = designChanges(activeProject, restored);
      if (why.length) {
        setNotice({ kind: 'info', text: designRefusal(why) });
        return;
      }
    }
    setRedoStack(redoStack.slice(0, -1));
    setUndoStack((u) => [...u.slice(-39), structuredClone(activeProject)]);
    applyHistoryState(restored);
  }, [redoStack, activeProject, applyHistoryState, handleGestureEnd]);

  /* Who else is here: this tab says where it is every 30 s and when the page changes, and hears who else has the
     book open (seen in the last 70 s). Stops when the book is closed. */
  const presencePageRef = useRef('');
  presencePageRef.current = activePage?.id || '';
  const myEmail = (me?.email || user?.email || '').toLowerCase();
  const presenceBookId = view === 'studio' && realBookOpen && !accessError ? activeProject.id : '';
  useEffect(() => {
    if (!presenceBookId) {
      setPresence([]);
      return;
    }
    let stopped = false;
    const beat = () => {
      if (!presencePageRef.current) return;
      sendPresence(presenceBookId, presencePageRef.current).then(
        (here) => {
          if (!stopped) setPresence(here.filter((h) => h.email.toLowerCase() !== myEmail));
        },
        () => {
          /* the list keeps what it had; the server forgets people after 70 s anyway */
        }
      );
    };
    // the first beat is the page effect's below (it runs whenever the book or the page changes)
    const every = window.setInterval(beat, 30000);
    return () => {
      stopped = true;
      window.clearInterval(every);
    };
  }, [presenceBookId, myEmail]);
  useEffect(() => {
    if (!presenceBookId || !activePage?.id) return;
    const pageId = activePage.id;
    let stopped = false;
    const t = window.setTimeout(() => {
      sendPresence(presenceBookId, pageId).then(
        (here) => {
          if (!stopped) setPresence(here.filter((h) => h.email.toLowerCase() !== myEmail));
        },
        () => {}
      );
    }, 700);
    return () => {
      stopped = true;
      window.clearTimeout(t);
    };
  }, [presenceBookId, activePage?.id, myEmail]);

  const othersHere = useMemo(
    () =>
      presence.map((h) => {
        const idx = activeProject.pages.findIndex((p) => p.id === h.pageId);
        return { email: h.email, pageId: h.pageId, name: personName(h.email), pageNumber: idx >= 0 ? idx + 1 : 0 };
      }),
    [presence, activeProject.pages]
  );

  /* Before a deleted page is put back, everything this tab has is saved (and merged, if it crossed someone's save):
     the server restores on the revision this tab knows. */
  const flushSaves = async (bookId: string): Promise<'ok' | 'merging' | 'failed'> => {
    if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = null;
    for (let i = 0; i < 4 && saveChainRef.current; i++) await saveChainRef.current.catch(() => false);
    if (editsBlockedRef.current || mergingRef.current) return 'merging';
    const held = projectsRef.current.find((p) => p.id === bookId);
    const base = knownBase(bookId);
    if (held && (!base || !sameBook(held, base))) {
      const ok = await persistProjectNow(held);
      if (editsBlockedRef.current || mergingRef.current) return 'merging';
      return ok ? 'ok' : 'failed';
    }
    return 'ok';
  };

  const handleRestoreDeletedPage = async (p: DeletedPage): Promise<{ ok: boolean; text: string }> => {
    const bookId = activeProject.id;
    if (!realBookOpen) return { ok: false, text: 'Open the book first.' };
    const label = p.label ? `"${p.label}"` : 'The page';
    const flushed = await flushSaves(bookId);
    if (flushed === 'merging') return { ok: false, text: 'First choose between your changes and the other person\'s, then restore the page.' };
    if (flushed === 'failed') return { ok: false, text: 'Your latest changes could not be saved, so the page was not restored. Check the message at the top and try again.' };
    const place = (book: BookProject) => {
      const idx = book.pages.findIndex((x) => x.id === p.pageId);
      if (idx >= 0) {
        setActivePageId(p.pageId);
        setSelectedElementIds([]);
      }
      return idx;
    };
    let prevBase = knownBase(bookId);
    try {
      const book = await restoreDeletedPage(bookId, p.pageId);
      applyBookFromServer(prevBase, book);
      const idx = place(book);
      return { ok: true, text: `${label} is back${idx >= 0 ? ` as page ${idx + 1}` : ''}.` };
    } catch (err) {
      if (!(err instanceof ApiError && (err.code === 'stale' || err.code === 'exists'))) {
        return { ok: false, text: errorText(err, 'The page could not be restored. Please try again.') };
      }
      // someone saved in between (or put the page back already): read the newest copy, then try once more
      try {
        const latest = (await loadLatest(bookId)).book;
        applyBookFromServer(prevBase, latest);
        if (latest.pages.some((x) => x.id === p.pageId)) {
          const idx = place(latest);
          return { ok: true, text: `${label} is already back in the book${idx >= 0 ? `, as page ${idx + 1}` : ''}.` };
        }
        prevBase = knownBase(bookId);
        const book = await restoreDeletedPage(bookId, p.pageId);
        applyBookFromServer(prevBase, book);
        const idx = place(book);
        return { ok: true, text: `${label} is back${idx >= 0 ? ` as page ${idx + 1}` : ''}.` };
      } catch (err2) {
        return { ok: false, text: errorText(err2, 'The page could not be restored. Please try again.') };
      }
    }
  };

  // Compute visible pages for Facing-Page Spread vs Single-Page View
  /* each with where the reader meets it (engines/pageFaces.ts: today its page index; the cover's faces come first and
     keep every page's side) */
  /* Preview with a cover reads the book as a reader meets it (engines/coverWrap.ts): the front cover alone, the inside
     front cover facing page 1, … the inside back cover, the back cover alone; `readingAt` is where the reader is */
  const [readingAt, setReadingAt] = useState(0);
  const readingFaces = useMemo(() => (activeProject.cover ? readingSequence(activeProject) : null), [activeProject]);
  useEffect(() => {
    if (previewMode) setReadingAt(Math.max(0, readingIndexOf(activeProject, activePage.id)));
    // where the preview opens: the page being worked on when it is turned on
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewMode]);
  const visiblePages = useMemo((): VisiblePage[] => {
    const book = { pages: activeProject.pages, cover: activeProject.cover };
    const at = (page: BookPage) => readingIndexOf(book, page.id);
    if (previewMode && readingFaces) {
      const group = readingGroupAt(readingFaces.length, readingAt, viewMode !== 'single');
      const shown: VisiblePage[] = [];
      group.forEach((i) => {
        const d = drawnPage(activeProject, readingFaces[i]);
        if (d) shown.push({ page: d.page, pageNumber: d.number ?? 0, side: 'single', readingIndex: i, ref: readingFaces[i] });
      });
      if (shown.length === 2) {
        shown[0].side = 'left';
        shown[1].side = 'right';
      }
      if (shown.length) return shown;
    }
    if (activeCoverSlot) {
      return [{ page: activePage, pageNumber: 0, side: 'single' as const, readingIndex: Math.max(0, at(activePage)), ref: pageRef(activePage.id) }];
    }
    if (viewMode === 'single' || activePageIndex === 0) {
      return [{ page: activePage, pageNumber: activePageIndex + 1, side: 'single' as const, readingIndex: at(activePage) }];
    }
    const leftIdx = activePageIndex % 2 === 1 ? activePageIndex : activePageIndex - 1;
    const left = activeProject.pages[leftIdx];
    const right = activeProject.pages[leftIdx + 1];
    const list: VisiblePage[] = [];
    if (left) list.push({ page: left, pageNumber: leftIdx + 1, side: right ? 'left' : 'single', readingIndex: at(left) });
    if (right) list.push({ page: right, pageNumber: leftIdx + 2, side: 'right', readingIndex: at(right) });
    return list;
  }, [viewMode, activePage, activePageIndex, activeProject, previewMode, readingFaces, readingAt, activeCoverSlot]);

  /* The zoom: fitted so the page or spread is wholly visible when a book opens and when the view switches between
     single pages and spreads; while the person hasn't chosen a zoom it follows the canvas's size (a panel opened or
     closed, the window resized). Once they zoom in or out, their zoom is kept until the next book, a view switch or
     "Fit". In spread view the size fitted is at least a spread of the book's pages, so the zoom stays put from the cover
     to the spreads; a larger page (a fold-out) is fitted whole. */
  const [canvasArea, setCanvasArea] = useState<{ w: number; h: number } | null>(null);
  const canvasObserverRef = useRef<ResizeObserver | null>(null);
  const canvasAreaRef = useCallback((node: HTMLDivElement | null) => {
    canvasObserverRef.current?.disconnect();
    canvasObserverRef.current = null;
    if (!node) return;
    const measure = () => {
      const r = node.getBoundingClientRect();
      setCanvasArea((prev) =>
        prev && Math.abs(prev.w - r.width) < 1 && Math.abs(prev.h - r.height) < 1 ? prev : { w: r.width, h: r.height }
      );
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(node);
      canvasObserverRef.current = ro;
    }
  }, []);
  /* Fit Spread: the page or spread shown (at least a spread of the book's pages in spread view); Fit Page: the page being
     worked on. Each with its bleed, in a canvas with its pasteboard and rulers (engines/zoom.ts fitZoomFor). The zoom
     follows the canvas's size in the fit last chosen until the person zooms in or out. */
  const [fitMode, setFitMode] = useState<'spread' | 'page'>('spread');
  const fitZoomOf = useCallback(
    (mode: 'spread' | 'page'): number | null => {
      if (!canvasArea) return null;
      const book = activeProject.dimensions;
      let wMm = 0;
      let hMm = 0;
      let bleed = 0;
      const shown = mode === 'page' ? visiblePages.filter((vp) => vp.page.id === activePage.id) : visiblePages;
      for (const vp of shown.length ? shown : visiblePages) {
        const d = getEffectivePageDimensions(vp.page, book);
        wMm += d.widthMm;
        hMm = Math.max(hMm, d.heightMm);
        bleed = Math.max(bleed, Number(d.bleedMm) || 0);
      }
      const pagesAcross = mode === 'spread' && viewMode === 'spread' && activeProject.pages.length > 1 ? 2 : 1;
      wMm = Math.max(wMm, book.widthMm * pagesAcross) + bleed * 2;
      hMm = Math.max(hMm, book.heightMm) + bleed * 2;
      const turned = canvasViewRotation === 90 || canvasViewRotation === 270;
      return fitZoomFor(canvasArea.w, canvasArea.h, turned ? hMm : wMm, turned ? wMm : hMm, { rulers: showRulers && !previewMode });
    },
    [canvasArea, visiblePages, activePage.id, activeProject.dimensions, activeProject.pages.length, viewMode, canvasViewRotation, showRulers, previewMode]
  );
  const fitZoom = useMemo(() => fitZoomOf(fitMode), [fitZoomOf, fitMode]);
  /* true once the person has chosen a zoom in this book and view */
  const zoomChosenRef = useRef(false);
  const studioOpen = view === 'studio';
  useEffect(() => {
    zoomChosenRef.current = false;
    setFitMode('spread');
  }, [activeProjectId, studioOpen, viewMode]);
  useEffect(() => {
    if (!zoomChosenRef.current && fitZoom !== null) setZoom(fitZoom);
  }, [fitZoom, activeProjectId, studioOpen, viewMode]);
  const setZoomByPerson = useCallback((next: number | ((z: number) => number)) => {
    zoomChosenRef.current = true;
    setZoom((z) => clampZoom(typeof next === 'function' ? next(z) : next));
  }, []);
  /* after Fit Page or Fit Spread the canvas scrolls the page or spread to the middle (BookCanvas focusRequest) */
  const [canvasFocus, setCanvasFocus] = useState<{ seq: number; target: 'page' | 'spread'; zoom: number } | null>(null);
  const fitTo = (mode: 'spread' | 'page') => {
    const z = fitZoomOf(mode);
    zoomChosenRef.current = false;
    setFitMode(mode);
    if (z === null) return;
    setZoom(z);
    setCanvasFocus((f) => ({ seq: (f?.seq || 0) + 1, target: mode, zoom: z }));
  };
  const fitToScreen = () => fitTo('spread');
  const fitToPage = () => fitTo('page');
  const zoomActualSize = () => setZoomByPerson(1);
  const zoomStepBy = (dir: 1 | -1) => setZoomByPerson((z) => stepZoom(z, dir));

  /* Element CRUD Handlers: a page is changed by its id through mapPage and found with findPage (engines/pageFaces.ts),
     so a cover page is changed the same way as an inner page */
  const handleUpdateElement = useCallback(
    (pageId: string, elementId: string, patch: Partial<BookElement>, recordHistory = true) => {
      commitProjectUpdate(
        (proj) =>
          mapPage(proj, pageId, (p) => ({
            ...p,
            elements: p.elements.map((el) => (el.id === elementId ? { ...el, ...patch } : el)),
          })),
        recordHistory,
        // an unrecorded change is the canvas's, part of a gesture: one undo step when it ends (handleGestureEnd)
        !recordHistory
      );
    },
    [commitProjectUpdate]
  );
  /* several frames at once (a selection or a group moved together on the canvas): one change of the book */
  const handleUpdateElements = useCallback(
    (pageId: string, patches: Array<{ id: string; patch: Partial<BookElement> }>, recordHistory = true) => {
      if (!patches.length) return;
      const byId = new Map(patches.map((p) => [p.id, p.patch]));
      commitProjectUpdate(
        (proj) =>
          mapPage(proj, pageId, (p) => ({ ...p, elements: p.elements.map((el) => (byId.has(el.id) ? { ...el, ...byId.get(el.id) } : el)) })),
        recordHistory,
        !recordHistory
      );
    },
    [commitProjectUpdate]
  );

  const handleDeleteElements = useCallback(
    (pageId: string, ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      commitProjectUpdate((proj) =>
        // a group left with one frame is no group (engines/layerOrder)
        mapPage(proj, pageId, (p) => ({ ...p, elements: tidyGroups(p.elements.filter((el) => !idSet.has(el.id))) }))
      );
      setSelectedElementIds([]);
    },
    [commitProjectUpdate]
  );

  const handleDuplicateElements = useCallback(
    (pageId: string, ids: string[]) => {
      if (ids.length === 0) return;
      const newIds: string[] = [];
      commitProjectUpdate((proj) =>
        mapPage(proj, pageId, (p) => {
          const clones = regroupCopies(
            p.elements
              .filter((el) => ids.includes(el.id))
              .map((el, i) => {
                const nid = `el_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 5)}`;
                newIds.push(nid);
                return {
                  ...structuredClone(el),
                  id: nid,
                  name: `${el.name} Copy`,
                  xMm: Number((el.xMm + 6).toFixed(1)),
                  yMm: Number((el.yMm + 6).toFixed(1)),
                  zIndex: p.elements.length + i + 2,
                  masterElementId: undefined,
                };
              }),
            // copies of a group are a new group of their own; a copy of one member alone is not grouped
            () => `grp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
          );
          return { ...p, elements: [...p.elements, ...clones] };
        })
      );
      setSelectedElementIds(newIds);
    },
    [commitProjectUpdate]
  );

  /* ---------- layer order (design team feedback, 30 Nov 2026: frames overlap freely and their layers reorder) ----------
     Arrange (the Object menu, the frame's right-click menu, Cmd/Ctrl+[ and ]), the Layers panel's arrows and its drag:
     each is one undo step; the page's layers are numbered 1..N again; a group's frames move as one
     (engines/layerOrder.ts). The order is the design: a Content editor is told so (the server refuses it too). */
  const commitLayerOrder = (pageId: string, reorder: (elements: BookElement[]) => BookElement[] | null) => {
    if (!requireDesigner(LAYER_ORDER_REASON)) return;
    const page = findPage(activeProject, pageId);
    // already in that order: no change and no undo step
    if (!page || !reorder(page.elements)) return;
    commitProjectUpdate((proj) => mapPage(proj, pageId, (p) => ({ ...p, elements: reorder(p.elements) || p.elements })));
  };

  /** Bring to Front, Bring Forward, Send Backward, Send to Back: the selected frames (or `ids`) on the page shown */
  const handleArrange = (action: ArrangeAction, ids: string[] = selectedElementIds) => {
    if (ids.length === 0) return;
    commitLayerOrder(activePage.id, (els) => arrangeFrames(els, ids, action));
  };

  /** the Layers panel's arrows: one step forward (up) or backward (down) */
  const handleReorderLayer = (pageId: string, elementId: string, direction: 'up' | 'down') =>
    commitLayerOrder(pageId, (els) => arrangeFrames(els, [elementId], direction === 'up' ? 'forward' : 'backward'));

  /** the Layers panel's drag: a layer put in front of (above) or behind (below) another */
  const handleMoveLayer = (pageId: string, elementId: string, targetId: string, place: 'above' | 'below') =>
    commitLayerOrder(pageId, (els) => moveFrameTo(els, elementId, targetId, place));

  /* Group and Ungroup (engines/layerOrder): a group is two frames or more; ungrouping one member ungroups its whole
     group, and no change at all is no undo step */
  const handleGroupSelected = () => {
    if (!groupFrames(activePage.elements, selectedElementIds, 'grp')) return;
    const gid = `grp_${Date.now()}`;
    commitProjectUpdate((proj) =>
      mapPage(proj, activePage.id, (p) => ({ ...p, elements: groupFrames(p.elements, selectedElementIds, gid) || p.elements }))
    );
  };

  const handleUngroupSelected = () => {
    if (!ungroupFrames(activePage.elements, selectedElementIds)) return;
    commitProjectUpdate((proj) =>
      mapPage(proj, activePage.id, (p) => ({ ...p, elements: ungroupFrames(p.elements, selectedElementIds) || p.elements }))
    );
  };

  /** "Edit myself" and the frame menu's "Edit text on the page": the frame's words typed on the page, when it can be
      (a text frame shown and not locked for a Designer); false leaves the Properties panel's own box to it */
  const editTextOnCanvas = (elementId: string): boolean => {
    const el = activePage.elements.find((e) => e.id === elementId);
    if (!el || previewMode || el.hidden || !el.textStyle || !['text', 'header', 'footer', 'logo'].includes(el.type)) return false;
    if (el.locked && canDesign) return false;
    setCanvasTextRequest((r) => ({ elementId, seq: (r?.seq || 0) + 1 }));
    return true;
  };

  /* ---------- one photo across a spread (engines/spreadFrames.ts) ---------- */
  /** "Span the spread" on or off (the frame menu, Properties): on, a frame on a right-hand page moves to the left page,
      where it is drawn now, and stays selected there. The design's: a Content editor is told so. */
  const handleSetSpread = (pageId: string, elementId: string, on: boolean) => {
    if (!requireDesigner('Spanning the spread is part of the design: a Designer sets it.')) return;
    const r = setSpread(activeProject, pageId, elementId, on);
    if (!r) {
      setNotice({ kind: 'info', text: 'Only a photo, shape or line on a page with a page facing it can span the spread.' });
      return;
    }
    if (r.book === activeProject) return;
    commitProjectUpdate((proj) => setSpread(proj, pageId, elementId, on)?.book ?? proj);
    if (r.pageId !== pageId) {
      setActivePageId(r.pageId);
      setSelectedElementIds([elementId]);
    }
  };
  /** the canvas: frames dragged across the spine go to the facing page (part of the drag: one undo step at its end) */
  const handleMoveFrames = useCallback(
    (fromPageId: string, toPageId: string, ids: string[], dxMm: number) =>
      commitProjectUpdate((proj) => moveFramesToPage(proj, fromPageId, toPageId, ids, dxMm), false, true),
    [commitProjectUpdate]
  );
  /** "Span the spread" for the frame selected or right-clicked: on or not, and whether its page has a facing page */
  const spreadToggleOf = (pageId: string, el: BookElement | null | undefined) =>
    el && canSpan(el) ? { on: el.spread === true, available: !!spreadOf(activeProject, pageId) } : null;

  /** what the frame menu does, on the frames it was opened for */
  const handleFrameMenu = (action: FrameMenuAction, pageId: string, ids: string[]) => {
    const setOn = (patch: Partial<BookElement>) =>
      commitProjectUpdate((proj) =>
        mapPage(proj, pageId, (p) => ({ ...p, elements: p.elements.map((el) => (ids.includes(el.id) ? { ...el, ...patch } : el)) }))
      );
    if (action === 'edit_text') {
      editTextOnCanvas(ids[0]);
      return;
    }
    if (action === 'span' || action === 'unspan') {
      handleSetSpread(pageId, ids[0], action === 'span');
      return;
    }
    if (action === 'front' || action === 'forward' || action === 'backward' || action === 'back') {
      commitLayerOrder(pageId, (els) => arrangeFrames(els, ids, action));
      return;
    }
    if (!requireDesigner('Frames are part of the design: a Designer duplicates, deletes, locks, hides and groups them.')) return;
    if (action === 'duplicate') handleDuplicateElements(pageId, ids);
    else if (action === 'delete') handleDeleteElements(pageId, ids);
    else if (action === 'lock') setOn({ locked: true });
    else if (action === 'unlock') setOn({ locked: false });
    else if (action === 'hide') {
      setOn({ hidden: true });
      setSelectedElementIds([]);
    } else if (action === 'group') handleGroupSelected();
    else if (action === 'ungroup') handleUngroupSelected();
  };

  const handleAddComponent = (
    kind: ComponentDragKind,
    customPayload?: BookElement,
    dropPos?: { pageId: string; xMm: number; yMm: number }
  ) => {
    const targetPageId = dropPos?.pageId || activePage.id;
    const targetPage = findPage(activeProject, targetPageId) || activePage;
    const dim = getEffectivePageDimensions(targetPage, activeProject.dimensions);
    const xMm = dropPos ? dropPos.xMm : dim.margins.outer;
    const yMm = dropPos ? dropPos.yMm : dim.margins.top + 12;
    const newEl = createElementFromKind(
      kind,
      activeProject,
      xMm,
      yMm,
      targetPage.elements.length + 2,
      customPayload
    );

    commitProjectUpdate((proj) => mapPage(proj, targetPageId, (p) => ({ ...p, elements: [...p.elements, newEl] })));
    setActivePageId(targetPageId);
    setSelectedElementIds([newEl.id]);
  };

  // Non-destructive frame-preserving image replacement or insertion
  const handleDropImageOnPage = (
    pageId: string,
    asset: ImageAsset,
    xMm: number,
    yMm: number,
    targetElementId?: string,
    size?: { widthMm: number; heightMm: number }
  ): string | null => {
    // a Content editor puts photos into the frames the design has; a new frame is the design's
    if (!targetElementId && !canDesignRef.current) {
      setNotice({ kind: 'info', text: 'Drop the photo on a photo frame to put it in. Only a Designer can add new frames.' });
      return null;
    }
    const newFrameId = `el_img_${Date.now()}`;
    commitProjectUpdate((proj) =>
      mapPage(proj, pageId, (p) => {
        const target = targetElementId
          ? p.elements.find((e) => e.id === targetElementId && e.type === 'image')
          : null;
        if (target && target.image) {
          // Strictly preserve frame coordinates, width, height, rotation, fit, focal point & crop
          return {
            ...p,
            elements: p.elements.map((el) =>
              el.id === target.id
                ? {
                    ...el,
                    image: {
                      ...el.image!,
                      src: asset.url,
                      assetId: asset.id,
                      alt: asset.name,
                      naturalWidth: asset.widthPx,
                      naturalHeight: asset.heightPx,
                    },
                  }
                : el
            ),
          };
        }
        const newImgEl: BookElement = {
          id: newFrameId,
          name: asset.name,
          type: 'image',
          xMm: Number(xMm.toFixed(1)),
          yMm: Number(yMm.toFixed(1)),
          widthMm: size ? size.widthMm : 110,
          heightMm: size ? size.heightMm : 82,
          rotation: 0,
          opacity: 1,
          locked: false,
          hidden: false,
          zIndex: p.elements.length + 2,
          image: {
            src: asset.url,
            assetId: asset.id,
            alt: asset.name,
            fit: 'cover',
            zoom: 1,
            focalX: 50,
            focalY: 50,
            naturalWidth: asset.widthPx,
            naturalHeight: asset.heightPx,
            originalCrop: { zoom: 1, focalX: 50, focalY: 50, fit: 'cover' },
          },
        };
        return { ...p, elements: [...p.elements, newImgEl] };
      })
    );
    return targetElementId ? targetElementId : newFrameId;
  };

  /* a photo picked in the photo library: into the selected photo frame; with none selected, into the page's first
     empty photo frame, else (a Designer's) a new frame the photo's shape where the page has least under it, selected
     so it can be moved (engines/placePhoto.ts; before, it always landed at the top margin, over the text) */
  const handlePlaceOrReplaceImage = (asset: ImageAsset) => {
    if (selectedElement && selectedElement.type === 'image') {
      handleDropImageOnPage(activePage.id, asset, selectedElement.xMm, selectedElement.yMm, selectedElement.id);
      return;
    }
    const empty = emptyPhotoFrame(activePage);
    if (empty) {
      handleDropImageOnPage(activePage.id, asset, empty.xMm, empty.yMm, empty.id);
      setSelectedElementIds([empty.id]);
      setNotice({ kind: 'info', text: `The photo went into the empty photo frame "${empty.name || 'Photo'}".` });
      return;
    }
    if (!canDesignRef.current) {
      setNotice({ kind: 'info', text: 'Select a photo frame on the page first, then pick the photo to put in it.' });
      return;
    }
    const dim = getEffectivePageDimensions(activePage, activeProject.dimensions);
    const at = activeProject.pages.findIndex((p) => p.id === activePage.id);
    const spot = freeSpotForPhoto(activePage, dim, Math.max(0, at), asset.widthPx > 0 && asset.heightPx > 0 ? asset.widthPx / asset.heightPx : 0);
    const id = handleDropImageOnPage(activePage.id, asset, spot.xMm, spot.yMm, undefined, spot);
    if (id) setSelectedElementIds([id]);
  };

  const handleBulkUploadImages = async (files: FileList) => {
    if (!requireBook('upload photos')) return;
    const { assets, failed } = await uploadImageAssets(files, (done, total) =>
      setNotice(done < total ? { kind: 'info', text: `Uploading photo ${done + 1} of ${total}…` } : null)
    );
    if (assets.length) {
      commitProjectUpdate((proj) => ({
        ...proj,
        imageAssets: [...assets, ...proj.imageAssets],
      }));
    }
    if (failed.length) {
      setNotice({
        kind: 'error',
        text:
          failed.length === 1
            ? `${failed[0].name} was not added: ${failed[0].error}`
            : `${failed.length} photos were not added: ` + failed.map((f) => `${f.name} (${f.error})`).join('; '),
      });
    }
  };

  /* "Continue on the next page" (both roles; design team feedback, 30 Nov 2026): the words that don't fit go on into the
     next page's empty frame of the same kind, or onto a new page (two in a book of facing pages) laid out like this
     one. One change: one Undo, one save (engines/flowTools.ts). The canvas goes to the page the rest continues on with
     that frame selected, and what happened is said in the notice under the top bar (it goes after 6 s): the panel the
     button was in is gone by then (browser QA, 30 Nov 2026). Returns what happened; the panel says why when nothing
     did. */
  const handleContinueOverflowToNextPage = (pageId: string, elementId: string): ContinueResult => {
    const stamp = Date.now().toString(36);
    /* the same ids each time it is worked out, so the page opened is the page made */
    const ids = () => {
      let k = 0;
      return (prefix: string) => `${prefix}_cont_${stamp}_${++k}`;
    };
    const placeholders = collectPlaceholderTexts(activeProject, BUILTIN_BOOK_TEMPLATES);
    const run = (proj: BookProject) =>
      continueOnNextPage(proj, pageId, elementId, { split: splitOverflowTextForContinuation, placeholders, newId: ids() });
    const r = run(activeProject);
    if (!r.ok || !r.project) return r;
    commitProjectUpdate((proj) => run(proj).project || proj);
    if (r.pageId) setActivePageId(r.pageId);
    setSelectedElementIds(r.elementId ? [r.elementId] : []);
    setNotice({ kind: 'info', text: r.message });
    return r;
  };

  // Insert Infographic from 52-Template Library
  const handleInsertInfographic = (tpl: InfographicTemplate) => {
    if (!requireBook('add an infographic to it')) return;
    const dim = getEffectivePageDimensions(activePage, activeProject.dimensions);
    const ds = activeProject.designSystem;
    const maxW = Math.max(80, dim.widthMm - dim.margins.inner - dim.margins.outer);
    const el: BookElement = {
      id: `el_inf_${Date.now()}`,
      name: tpl.name,
      type: 'infographic',
      xMm: dim.margins.outer,
      yMm: dim.margins.top + 16,
      widthMm: Math.min(tpl.defaultWidthMm, maxW),
      heightMm: Math.min(tpl.defaultHeightMm, dim.heightMm - dim.margins.top - dim.margins.bottom - 24),
      rotation: 0,
      opacity: 1,
      locked: false,
      hidden: false,
      zIndex: activePage.elements.length + 3,
      infographic: {
        ...structuredClone(tpl.defaultData),
        fontFamily: ds.typography.captionFont,
        backgroundColor: ds.colors.surface,
        textColor: ds.colors.ink,
        accentColor: ds.colors.primaryAccent,
        secondaryColor: ds.colors.secondaryAccent,
      },
    };
    commitProjectUpdate((proj) => mapPage(proj, activePage.id, (p) => ({ ...p, elements: [...p.elements, el] })));
    setSelectedElementIds([el.id]);
    setView('studio');
  };

  // Save Selected Element or Infographic to Custom Reusable Templates
  const handleSaveCustomComponent = async (el?: BookElement) => {
    const target = el || selectedElement;
    if (!target || !requireDesigner('Only Designers can save templates.')) return;
    const tpl: CustomSavedTemplate = {
      id: `ctpl_${Date.now()}`,
      templateKind: target.type === 'infographic' ? 'infographic' : 'component',
      collectionName: 'My Studio Library',
      category: target.type === 'infographic' ? 'Saved Infographics' : 'Custom Components',
      title: target.name,
      description: `Saved from ${activeProject.name} (${activePage.label})`,
      tags: [target.type, activeProject.category],
      payload: { element: structuredClone(target) },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    try {
      await saveCustomTemplate(tpl);
      setCustomTemplates((prev) => [tpl, ...prev]);
    } catch (err) {
      setNotice({ kind: 'error', text: errorText(err, 'The template could not be saved.') });
    }
  };

  // InDesign Precision Align & Distribute
  const handleAlignElements = useCallback(
    (action: AlignAction) => {
      if (selectedElementIds.length === 0) return;
      const dim = getEffectivePageDimensions(activePage, activeProject.dimensions);
      commitProjectUpdate((proj) =>
        mapPage(proj, activePage.id, (p) => ({
          ...p,
          elements: alignAndDistributeElements(p.elements, selectedElementIds, action, dim),
        }))
      );
    },
    [activePage, activeProject.dimensions, selectedElementIds, commitProjectUpdate]
  );

  // InDesign Rubber-Band Draw-to-Create Frame on Page
  const handleCreateDrawnElement = useCallback(
    (
      pageId: string,
      tool: InDesignTool,
      rectMm: { xMm: number; yMm: number; widthMm: number; heightMm: number }
    ) => {
      const targetPage = findPage(activeProject, pageId) || activePage;
      const ds = activeProject.designSystem;
      const zIndex = targetPage.elements.length + 2;
      let newEl: BookElement;

      if (tool === 'frame_image') {
        // Authentic InDesign empty X-crossed image frame ready for drag-drop or link replacement
        newEl = {
          id: `el_imgf_${Date.now()}`,
          name: 'Image Frame',
          type: 'image',
          xMm: rectMm.xMm,
          yMm: rectMm.yMm,
          widthMm: rectMm.widthMm,
          heightMm: rectMm.heightMm,
          rotation: 0,
          opacity: 1,
          locked: false,
          hidden: false,
          zIndex,
          image: {
            src: '',
            alt: 'Empty image frame',
            fit: 'cover',
            zoom: 1,
            focalX: 50,
            focalY: 50,
            originalCrop: { zoom: 1, focalX: 50, focalY: 50, fit: 'cover' },
          },
        };
      } else {
        const kindMap: Partial<Record<InDesignTool, ComponentDragKind>> = {
          type: 'text_box',
          rect: 'shape_rect',
          ellipse: 'shape_ellipse',
          line: 'line',
          infographic: 'infographic',
        };
        const kind = kindMap[tool] || 'text_box';
        const base = createElementFromKind(kind, activeProject, rectMm.xMm, rectMm.yMm, zIndex);
        newEl = {
          ...base,
          xMm: rectMm.xMm,
          yMm: rectMm.yMm,
          widthMm: rectMm.widthMm,
          heightMm: tool === 'line' ? 2 : rectMm.heightMm,
        };
        if (tool === 'type' && newEl.textStyle) {
          newEl.textStyle = { ...newEl.textStyle, color: ds.colors.ink };
        }
      }

      commitProjectUpdate((proj) => mapPage(proj, pageId, (p) => ({ ...p, elements: [...p.elements, newEl] })));
      setActivePageId(pageId);
      setSelectedElementIds([newEl.id]);
    },
    [activeProject, activePage, commitProjectUpdate]
  );

  // Swap Fill & Stroke on Selected Shape Frame
  const handleSwapFillStroke = useCallback(() => {
    if (!selectedElement?.shape) return;
    handleUpdateElement(activePage.id, selectedElement.id, {
      shape: {
        ...selectedElement.shape,
        fill: selectedElement.shape.stroke || 'transparent',
        stroke: selectedElement.shape.fill || 'transparent',
        strokeWidthMm: Math.max(0.35, selectedElement.shape.strokeWidthMm),
      },
    });
  }, [selectedElement, activePage.id, handleUpdateElement]);

  // Open Any Procedural or AI-Generated Book/Report Template Directly
  const handleCreateBookFromTemplateObject = async (tpl: BookTemplate) => {
    if (!requireDesigner('Only Designers can start a new book.')) return;
    noteTemplateUsed(tpl.id);
    const newProj = createProjectFromBookTemplateObject(tpl);
    setProjects((prev) => [newProj, ...prev]);
    setActiveProjectId(newProj.id);
    setActivePageId(newProj.pages[0]?.id || '');
    setSelectedElementIds([]);
    setActiveModal(null);
    setView('studio');
    await persistProjectNow(newProj);
  };

  // Save Generated Book/Report Template to My Templates: kept as a complete book (its pages, master pages, design
  // system, size and print settings), like "Save Book as Template"
  const handleSaveCustomBookTemplate = async (tpl: BookTemplate) => {
    if (!requireDesigner('Only Designers can save templates.')) return;
    const payload = bookPayload(createProjectFromBookTemplateObject(tpl));
    const check = sizeCheck('book', payload);
    if (!check.ok) {
      setNotice({ kind: 'error', text: check.message });
      return;
    }
    const now = new Date().toISOString();
    const record = newTemplateRecord({
      id: newTemplateId('book'),
      kind: 'book',
      title: tpl.name,
      category: tpl.category,
      description: tpl.description,
      tags: tpl.tags,
      payload,
      now,
    });
    try {
      const saved = await saveCustomTemplate(record);
      setCustomTemplates((prev) => [saved, ...prev.filter((t) => t.id !== saved.id)]);
    } catch (err) {
      setNotice({ kind: 'error', text: errorText(err, 'The template could not be saved.') });
    }
  };

  // Save AI-Generated Infographic to My Templates
  const handleSaveCustomInfographicData = async (data: InfographicData) => {
    const el: BookElement = {
      id: `el_inf_saved_${Date.now()}`,
      name: data.title,
      type: 'infographic',
      xMm: 18,
      yMm: 28,
      widthMm: 176,
      heightMm: 112,
      rotation: 0,
      opacity: 1,
      locked: false,
      hidden: false,
      zIndex: 5,
      infographic: structuredClone(data),
    };
    await handleSaveCustomComponent(el);
  };

  /* ---------- the template library (Books Phase 5): favourites, recently used, saving and reusing templates ---------- */

  /** a template the library lists (built in, premium or saved by the team): only these go in Recently used */
  const isLibraryTemplate = (id: string) =>
    BUILTIN_BOOK_TEMPLATES.some((t) => t.id === id) || customTemplates.some((t) => t.id === id);

  /* a template just used goes first in this person's Recently used, here at once and on the server */
  const noteTemplateUsed = (id: string) => {
    if (!isLibraryTemplate(id)) return;
    const seq = ++recentSeqRef.current;
    setTemplatePrefs((p) => ({ ...p, recent: recordRecent(p.recent, id) }));
    recordTemplateUse(id).then(
      (prefs) => {
        if (seq === recentSeqRef.current) setTemplatePrefs((p) => ({ ...p, recent: prefs.recent }));
      },
      () => {
        /* kept in this tab; the server's list is brought up to date the next time a template is used */
      }
    );
  };

  /* the star: each person's own favourites, changed here at once and saved; put back if the save fails */
  const handleToggleFavourite = (id: string) => {
    const before = templatePrefsRef.current.favourites;
    const next = toggleFavourite(before, id);
    templatePrefsRef.current = { ...templatePrefsRef.current, favourites: next };
    const seq = ++favSeqRef.current;
    setTemplatePrefs((p) => ({ ...p, favourites: next }));
    saveTemplateFavourites(next).then(
      (prefs) => {
        if (seq === favSeqRef.current) setTemplatePrefs((p) => ({ ...p, favourites: prefs.favourites }));
      },
      (err) => {
        if (seq === favSeqRef.current) setTemplatePrefs((p) => ({ ...p, favourites: before }));
        setNotice({ kind: 'error', text: errorText(err, 'Your favourites could not be saved.') });
      }
    );
  };

  const makeId = (prefix: string) => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
  const newTemplateId = (kind: string) => makeId(`ctpl_${kind}`);

  /* the spread the current page is in (the cover and a last page alone have no facing page) */
  const spreadIdsHere = useMemo(() => spreadPageIds(activeProject.pages, activePage?.id || ''), [activeProject.pages, activePage?.id]);
  const canSaveSpread = spreadIdsHere.length === 2;

  /* "Save Page / Spread / Book as Template" (Layout menu and the page navigator): Designers only */
  const openSaveAsTemplate = (kind: SavedKind) => {
    if (!requireBook('save it as a template')) return;
    if (!requireDesigner('Only Designers can save templates.')) return;
    if (kind !== 'book' && activeCoverSlot) {
      setNotice({ kind: 'info', text: 'The cover is saved with the whole book: choose "The whole book".' });
      return;
    }
    if (kind === 'spread' && !canSaveSpread) {
      setNotice({ kind: 'info', text: 'This page has no facing page (the cover, or a last page on its own). Save it as a page instead.' });
      return;
    }
    setSaveTemplateKind(kind);
  };

  /* what the dialog would keep: the page(s) as they are, or the whole book; its size against the 900 KB a template holds */
  const saveTemplateInfo = useMemo(() => {
    if (!saveTemplateKind || !activePage) return null;
    const kind = saveTemplateKind;
    const idx = activeProject.pages.findIndex((p) => p.id === activePage.id);
    const ids = kind === 'spread' ? spreadIdsHere : [activePage.id];
    const nums = ids.map((id) => activeProject.pages.findIndex((p) => p.id === id) + 1);
    const payload = kind === 'book' ? bookPayload(activeProject) : pagesPayload(activeProject, ids);
    const check = sizeCheck(kind, payload);
    const name = activeProject.name;
    const what =
      kind === 'book'
        ? `The whole book "${name}": ${activeProject.pages.length} pages, ${activeProject.masterPages.length} master pages, its design system, page size (${sizeLabel(activeProject.dimensions.widthMm, activeProject.dimensions.heightMm)}) and print settings`
        : kind === 'spread'
          ? `Pages ${nums[0]}–${nums[nums.length - 1]} of "${name}", as they are`
          : `Page ${idx + 1} of "${name}", "${activePage.label}", as it is`;
    const labels = activeProject.pages.filter((p) => ids.includes(p.id)).map((p) => p.label);
    const defaultTitle = kind === 'book' ? name : kind === 'spread' ? labels.join(' and ') : activePage.label;
    const kb = Math.max(1, Math.round(check.bytes / 1024));
    return { payload, check, what, defaultTitle, sizeText: `About ${kb} KB of the ${Math.round(MAX_TEMPLATE_BYTES / 1024)} KB a template holds` };
  }, [saveTemplateKind, activeProject, activePage, spreadIdsHere]);

  const handleSaveAsTemplate = async (form: SaveTemplateForm): Promise<string | null> => {
    const kind = saveTemplateKind;
    if (!kind || !saveTemplateInfo) return 'There is nothing to save. Close this and try again.';
    if (!canDesignRef.current) return 'Only Designers can save templates.';
    if (!saveTemplateInfo.check.ok) return saveTemplateInfo.check.message;
    const record = newTemplateRecord({
      id: newTemplateId(kind),
      kind,
      title: form.title,
      category: form.category,
      description: form.description,
      tags: form.tags,
      payload: saveTemplateInfo.payload,
      now: new Date().toISOString(),
    });
    try {
      const saved = await saveCustomTemplate(record);
      setCustomTemplates((prev) => [saved, ...prev.filter((t) => t.id !== saved.id)]);
      setSaveTemplateKind(null);
      setNotice({ kind: 'info', text: `Saved "${saved.title}" to My Templates. It is in the template library for the whole team.` });
      return null;
    } catch (err) {
      return errorText(err, 'The template could not be saved. Please try again.');
    }
  };

  /* Pages from a template go in after the current page, as one change Undo takes back: every page, frame and group
     gets a new id; a master page link stays only where this book has that master page (templateLibrary.pagesForInsert) */
  const insertTemplatePages = (saved: BookPage[], from: { widthMm: number; heightMm: number }, templateId: string) => {
    if (!requireBook('add these pages to it')) return;
    if (!requireDesigner('Only Designers can use templates.')) return;
    const { pages, detached } = pagesForInsert(saved, activeProject, { newId: makeId, chapterId: activePage.chapterId });
    if (!pages.length) return;
    const after = activePageIndex + 1;
    commitProjectUpdate((proj) => insertPagesAfter(proj, activePage.id, pages));
    setActivePageId(pages[0].id);
    setSelectedElementIds([]);
    setActiveModal(null);
    setView('studio');
    noteTemplateUsed(templateId);
    const one = pages.length === 1;
    const said = [`${one ? 'The page went' : `${pages.length} pages went`} in after page ${after}. Undo takes ${one ? 'it' : 'them'} out again.`];
    if (!sameSize(from, activeProject.dimensions))
      said.push(
        `${one ? 'It was' : 'They were'} made for ${sizeLabel(from.widthMm, from.heightMm)} pages and this book's are ${sizeLabel(activeProject.dimensions.widthMm, activeProject.dimensions.heightMm)}: check that the frames sit inside the page.`
      );
    if (detached) said.push(`${detached === 1 ? 'One page is' : `${detached} pages are`} not linked to a master page, because this book doesn't have it.`);
    setNotice({ kind: 'info', text: said.join(' ') });
  };

  const handleInsertSavedPages = (ct: LibrarySavedTemplate) => {
    if (savedTemplateUse(ct) !== 'pages') {
      setNotice({ kind: 'error', text: 'This template could not be read. Ask the Designer who saved it to save it again.' });
      return;
    }
    const pp = ct.payload as { pages: BookPage[]; pageSize?: { widthMm: number; heightMm: number } };
    insertTemplatePages(pp.pages, pp.pageSize && pp.pageSize.widthMm > 0 ? pp.pageSize : activeProject.dimensions, ct.id);
  };

  /* "Use": a new book from a saved book, complete (its pages, master pages, design system, size and print settings) */
  const handleUseSavedBook = async (ct: LibrarySavedTemplate) => {
    if (!requireDesigner('Only Designers can start a new book.')) return;
    const use = savedTemplateUse(ct);
    if (use === 'legacy-book') {
      /* saved by the AI generator before Phase 5: its pages and design, with the studio's own master pages */
      const savedBook = ct.payload.bookTemplate as Omit<BookTemplate, 'buildPages'> & { pages: BookPage[] };
      noteTemplateUsed(ct.id);
      await handleCreateBookFromTemplateObject({ ...savedBook, buildPages: () => structuredClone(savedBook.pages || []) });
      return;
    }
    if (use !== 'book') {
      setNotice({ kind: 'error', text: 'This template could not be read. Ask the Designer who saved it to save it again.' });
      return;
    }
    const newProj = bookFromTemplate(ct.payload.book as SavedBook, {
      id: `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      now: new Date().toISOString(),
      name: ct.title,
    });
    noteTemplateUsed(ct.id);
    setProjects((prev) => [newProj, ...prev]);
    setActiveProjectId(newProj.id);
    setActivePageId(newProj.pages[0]?.id || '');
    setSelectedElementIds([]);
    setActiveModal(null);
    setView('studio');
    await persistProjectNow(newProj);
  };

  /* rename and change category: the template saved again under its own id (the server keeps who first saved it, and when) */
  const resaveTemplate = async (ct: LibrarySavedTemplate, patch: Partial<Pick<CustomSavedTemplate, 'title' | 'category'>>) => {
    if (!canDesignRef.current) throw new Error('Only Designers can change templates.');
    const { createdBy, updatedBy, ...rest } = ct;
    void createdBy;
    void updatedBy;
    const saved = await saveCustomTemplate({ ...rest, ...patch, updatedAt: new Date().toISOString() });
    setCustomTemplates((prev) => prev.map((t) => (t.id === saved.id ? saved : t)));
  };

  const handleDuplicateSavedTemplate = async (ct: LibrarySavedTemplate) => {
    if (!canDesignRef.current) throw new Error('Only Designers can copy templates.');
    const saved = await saveCustomTemplate(duplicateRecord(ct, newTemplateId(ct.templateKind), new Date().toISOString()));
    setCustomTemplates((prev) => [saved, ...prev.filter((t) => t.id !== saved.id)]);
  };

  const handleDeleteSavedTemplate = async (ct: LibrarySavedTemplate) => {
    if (!canDesignRef.current) throw new Error('Only Designers can delete templates.');
    await deleteCustomTemplate(ct.id);
    setCustomTemplates((prev) => prev.filter((t) => t.id !== ct.id));
  };

  // Apply User-Approved AI Editorial Assistant Suggestions
  const handleApplyAiSuggestion = (sug: AiEditorialSuggestion) => {
    const targetPageId = sug.targetPageId || activePage.id;
    const payload = sug.actionPayload || {};

    if (sug.actionType === 'adjust_typography' && sug.targetElementId) {
      const el = activePage.elements.find((e) => e.id === sug.targetElementId);
      if (!el?.textStyle) return;
      handleUpdateElement(targetPageId, el.id, {
        textStyle: {
          ...el.textStyle,
          fontSizePt:
            typeof payload.recommendedFontSizePt === 'number' && payload.recommendedFontSizePt >= 6
              ? payload.recommendedFontSizePt
              : el.textStyle.fontSizePt,
          lineHeight:
            typeof payload.recommendedLineHeight === 'number' && payload.recommendedLineHeight >= 1
              ? payload.recommendedLineHeight
              : el.textStyle.lineHeight,
        },
      });
    } else if (sug.actionType === 'update_text' && sug.targetElementId && typeof payload.rewrittenText === 'string') {
      handleUpdateElement(targetPageId, sug.targetElementId, { text: payload.rewrittenText });
    } else if (sug.actionType === 'resolve_overflow' && sug.targetElementId) {
      handleContinueOverflowToNextPage(targetPageId, sug.targetElementId);
    } else if (sug.actionType === 'insert_infographic') {
      const variant = String(payload.recommendedInfographicVariant || '');
      const match =
        BUILTIN_INFOGRAPHIC_TEMPLATES.find((t) => t.variant === variant) ||
        BUILTIN_INFOGRAPHIC_TEMPLATES[0];
      handleInsertInfographic(match);
    }
  };

  /* Moving between spreads (combined QA, 30 Nov 2026: Preview had no way to change spread, so it could never turn a
     page). Preview: → ↓ Page Down and Space go to the next spread, ← ↑ Page Up and Shift+Space to the previous one,
     Home and End to the first and last page, and the Previous / Next buttons below the book. While editing, Page Down
     and Page Up do the same (the arrows nudge the selected frame). Never while typing. The page turn follows. */
  const goSpread = useCallback(
    (step: 1 | -1 | 'first' | 'last') => {
      const pages = activeProject.pages;
      if (!pages.length) return;
      /* Preview with a cover: the reading order, the cover's faces included */
      if (previewMode && readingFaces) {
        const n = readingFaces.length;
        const group = readingGroupAt(n, readingAt, viewMode !== 'single');
        const target = step === 'first' ? 0 : step === 'last' ? n - 1 : step === 1 ? group[group.length - 1] + 1 : group[0] - 1;
        if (target < 0 || target >= n) return;
        setReadingAt(target);
        const ref = readingFaces[target];
        if (!ref.panel && pages.some((p) => p.id === ref.pageId)) setActivePageId(ref.pageId);
        setSelectedElementIds([]);
        return;
      }
      const shown = visiblePages.map((v) => v.pageNumber - 1);
      const first = Math.min(...shown), last = Math.max(...shown);
      const target = step === 'first' ? 0 : step === 'last' ? pages.length - 1 : step === 1 ? last + 1 : first - 1;
      if (target < 0 || target >= pages.length || shown.includes(target)) return;
      setActivePageId(pages[target].id);
      setSelectedElementIds([]);
    },
    [activeProject.pages, visiblePages, previewMode, readingFaces, readingAt, viewMode]
  );
  useEffect(() => {
    if (previewMode) setSelectedElementIds([]);
  }, [previewMode]);
  useEffect(() => {
    if (view !== 'studio' || activeModal !== null || mergeDialog !== null || pagePicker !== null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      let step: 1 | -1 | 'first' | 'last' | null = null;
      if (e.key === 'PageDown') step = 1;
      else if (e.key === 'PageUp') step = -1;
      else if (previewMode) {
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || (e.key === ' ' && !e.shiftKey)) step = 1;
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || (e.key === ' ' && e.shiftKey)) step = -1;
        else if (e.key === 'Home') step = 'first';
        else if (e.key === 'End') step = 'last';
      }
      if (step === null) return;
      e.preventDefault();
      goSpread(step);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, activeModal, mergeDialog, pagePicker, previewMode, goSpread]);

  // Keyboard shortcuts (Undo, Redo, Save, Copy, Paste, Delete, Nudge)
  useEffect(() => {
    if (view !== 'studio' || activeModal !== null || mergeDialog !== null || pagePicker !== null) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const isInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void persistProjectNow(activeProject);
        return;
      }
      // the File menu's "Export PDF, Images or Backup…" (both roles export)
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        setActiveModal('export');
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !isInput) {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (isInput) return;

      // pasting, deleting and nudging frames, and the frame-drawing tools, are the design's: not a Content editor's
      if (!canDesign) {
        if (!e.ctrlKey && !e.metaKey && !e.altKey) {
          const k = e.key.toLowerCase();
          if (k === 'v') setActiveTool('select');
          else if (k === 'a') setActiveTool('direct_select');
          else if (k === 'h') setActiveTool('hand');
          else if (k === 'z') setActiveTool('zoom');
          else if (k === 'w') setPreviewMode((p) => !p);
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && selectedElementIds.length > 0) {
        const els = activePage.elements.filter((el) => selectedElementIds.includes(el.id));
        setClipboardElements(structuredClone(els));
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && clipboardElements.length > 0) {
        e.preventDefault();
        const pastedIds = clipboardElements.map((_, i) => `el_paste_${Date.now()}_${i}`);
        /* a spread frame goes where it sat on its spread (spreadFrames.ts pasteFrames): pasted on a right-hand page, to
           the left page facing it, which is then the page worked on */
        const landed = pastedFramesPage(activeProject, activePage.id, clipboardElements);
        commitProjectUpdate((proj) => {
          const target = findPage(proj, activePage.id);
          if (!target) return proj;
          // copies of a group are a new group of their own; a copy of one member alone is not grouped
          const clones = regroupCopies(
            clipboardElements.map((el, i) => ({
              ...structuredClone(el),
              id: pastedIds[i],
              xMm: Number((el.xMm + 6).toFixed(1)),
              yMm: Number((el.yMm + 6).toFixed(1)),
              zIndex: target.elements.length + i + 2,
            })),
            () => `grp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
          );
          return pasteFrames(proj, activePage.id, clones.map((copy, i) => ({ copy, original: clipboardElements[i] })), mapPage);
        });
        if (landed !== activePage.id) setActivePageId(landed);
        setSelectedElementIds(pastedIds);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedElementIds.length > 0) {
        e.preventDefault();
        handleDeleteElements(activePage.id, selectedElementIds);
      } else if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) &&
        selectedElementIds.length > 0
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 5 : 1;
        const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
        const dy = e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0;
        // a burst of nudges is one undo step (canvasKeys below ends it)
        nudgeGestureRef.current();
        commitProjectUpdate((proj) => mapPage(proj, activePage.id, (p) => ({
          ...p,
          elements: p.elements.map((el) =>
            selectedElementIds.includes(el.id) && !el.locked
              ? {
                  ...el,
                  xMm: Number((el.xMm + dx).toFixed(1)),
                  yMm: Number((el.yMm + dy).toFixed(1)),
                }
              : el
          ),
        })), false, true);
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        // Adobe InDesign Single-Key Tool & Screen Mode Shortcuts
        const k = e.key.toLowerCase();
        if (k === 'v') setActiveTool('select');
        else if (k === 'a') setActiveTool('direct_select');
        else if (k === 't') setActiveTool('type');
        else if (k === 'f') setActiveTool('frame_image');
        else if (k === 'm') setActiveTool('rect');
        else if (k === 'o') setActiveTool('ellipse');
        else if (e.key === '\\') setActiveTool('line');
        else if (k === 'g') setActiveTool('infographic');
        else if (k === 'h') setActiveTool('hand');
        else if (k === 'z') setActiveTool('zoom');
        else if (k === 'w') setPreviewMode((p) => !p);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    view,
    activeModal,
    mergeDialog,
    pagePicker,
    canDesign,
    activeProject,
    activePage,
    selectedElementIds,
    clipboardElements,
    persistProjectNow,
    handleUndo,
    handleRedo,
    handleDeleteElements,
    commitProjectUpdate,
  ]);

  /* ---------- Canvas keys: zoom shortcuts and arrow-nudge bursts (design team feedback, 30 Nov 2026) ----------
     Zoom: Ctrl/Cmd + = in, Ctrl/Cmd + − out, Ctrl/Cmd + 0 Fit Page, Ctrl/Cmd + Alt + 0 Fit Spread, Ctrl/Cmd + 1 Actual
     Size (engines/zoom.ts zoomCommandOf; only with Cmd/Ctrl, so plain keys still type and page). The browser's own page
     zoom is stopped. Arrow nudges: a burst (keys held or tapped in quick succession) is one undo step, recorded
     450 ms after the last arrow key is let go (or 1.2 s after the last nudge, should the key's release be missed). */
  const NUDGE_PAUSE_MS = 450;
  const NUDGE_HELD_MS = 1200;
  const nudgeTimerRef = useRef<number | null>(null);
  const endNudgeBurstIn = (ms: number) => {
    if (nudgeTimerRef.current !== null) window.clearTimeout(nudgeTimerRef.current);
    nudgeTimerRef.current = window.setTimeout(() => {
      nudgeTimerRef.current = null;
      canvasKeysRef.current.handleGestureEnd();
    }, ms);
  };
  const endNudgeBurstInRef = useRef(endNudgeBurstIn);
  endNudgeBurstInRef.current = endNudgeBurstIn;
  const nudgeGestureRef = useRef<() => void>(() => {});
  nudgeGestureRef.current = () => endNudgeBurstIn(NUDGE_HELD_MS);
  const canvasKeysRef = useRef({ fitToPage, fitToScreen, zoomActualSize, zoomStepBy, handleGestureEnd });
  canvasKeysRef.current = { fitToPage, fitToScreen, zoomActualSize, zoomStepBy, handleGestureEnd };
  useEffect(() => {
    if (view !== 'studio' || activeModal !== null || mergeDialog !== null || pagePicker !== null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const cmd = zoomCommandOf(e);
      if (!cmd) return;
      e.preventDefault();
      const k = canvasKeysRef.current;
      if (cmd === 'in') k.zoomStepBy(1);
      else if (cmd === 'out') k.zoomStepBy(-1);
      else if (cmd === 'fit-page') k.fitToPage();
      else if (cmd === 'fit-spread') k.fitToScreen();
      else k.zoomActualSize();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key.startsWith('Arrow') && nudgeTimerRef.current !== null) endNudgeBurstInRef.current(NUDGE_PAUSE_MS);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [view, activeModal, mergeDialog, pagePicker]);
  /* a nudge burst still waiting for its pause is recorded when the canvas closes or a dialog opens */
  useEffect(() => {
    return () => {
      if (nudgeTimerRef.current !== null) {
        window.clearTimeout(nudgeTimerRef.current);
        nudgeTimerRef.current = null;
        canvasKeysRef.current.handleGestureEnd();
      }
    };
  }, [view, activeModal, mergeDialog, pagePicker]);
  /* ---------- end of canvas keys ---------- */
  /* ---------- Arrange keys (design team feedback, 30 Nov 2026), on the selected frames: Bring to Front Shift+Cmd/Ctrl+],
     Bring Forward Cmd/Ctrl+], Send Backward Cmd/Ctrl+[, Send to Back Shift+Cmd/Ctrl+[ (never while typing) ---------- */
  const arrangeRef = useRef(handleArrange);
  arrangeRef.current = handleArrange;
  useEffect(() => {
    if (view !== 'studio' || activeModal !== null || mergeDialog !== null || pagePicker !== null) return;
    // never while typing; Cmd+[ and Cmd+] (the browser's Back and Forward) are stopped everywhere (engines/layerOrder)
    const onArrangeKey = (e: KeyboardEvent) => {
      handleArrangeKey(e, (action) => arrangeRef.current(action));
    };
    window.addEventListener('keydown', onArrangeKey);
    return () => window.removeEventListener('keydown', onArrangeKey);
  }, [view, activeModal, mergeDialog, pagePicker]);
  /* the frame menu closes with the book, Preview or the dashboard */
  useEffect(() => {
    setFrameMenu(null);
  }, [view, previewMode, activeProject.id]);
  /* ---------- end of Arrange keys ---------- */

  // Dashboard Actions
  const handleCreateBookFromTemplate = async (templateId: string) => {
    if (!requireDesigner('Only Designers can start a new book.')) return;
    noteTemplateUsed(templateId);
    const newProj = createProjectFromBookTemplate(templateId);
    setProjects((prev) => [newProj, ...prev]);
    setActiveProjectId(newProj.id);
    setActivePageId(newProj.pages[0]?.id || '');
    setSelectedElementIds([]);
    setActiveModal(null);
    setView('studio');
    await persistProjectNow(newProj);
  };

  const handleCreateBlankBook = async () => {
    if (!requireDesigner('Only Designers can start a new book.')) return;
    /* the template's book, its own cover set aside: these pages are the new book's, moved onto the cover format once
       they are set (a front cover page becomes the softcover's outside wrap, a blank page 1 in its place) */
    const { cover: _tplCover, formatVersion: _tplFormat, ...tplBook } = createProjectFromBookTemplate('tpl_01_luxury_monograph', 'New Custom Coffee Table Book');
    void _tplCover;
    void _tplFormat;
    const draft: BookProject = { ...tplBook };
    draft.pages = [
      {
        id: `pg_blank_1_${Date.now()}`,
        orderIndex: 0,
        label: 'Front Cover',
        role: 'front_cover',
        backgroundColor: draft.designSystem.colors.paper,
        elements: [],
      },
      {
        id: `pg_blank_2_${Date.now()}`,
        orderIndex: 1,
        label: 'Page 2 (Verso)',
        role: 'editorial_text',
        masterPageId: draft.masterPages[0]?.id,
        backgroundColor: draft.designSystem.colors.paper,
        elements: structuredClone(draft.masterPages[0]?.elements || []),
      },
      {
        id: `pg_blank_3_${Date.now()}`,
        orderIndex: 2,
        label: 'Page 3 (Recto)',
        role: 'editorial_text',
        masterPageId: draft.masterPages[0]?.id,
        backgroundColor: draft.designSystem.colors.paper,
        elements: structuredClone(draft.masterPages[0]?.elements || []),
      },
    ];
    const base = migrateBook(draft);
    setProjects((prev) => [base, ...prev]);
    setActiveProjectId(base.id);
    setActivePageId(base.pages[0].id);
    setView('studio');
    setActiveModal('dimensions');
    await persistProjectNow(base);
  };

  /* a book this tab holds whole, else read from the server */
  const fullBook = async (projectId: string): Promise<BookProject> => {
    const held = projects.find((p) => p.id === projectId);
    if (held) return held;
    const book = await loadBook(projectId);
    setProjects((prev) => [book, ...prev.filter((p) => p.id !== book.id)]);
    return book;
  };

  const handleOpenProject = async (projectId: string) => {
    // back to the book already open: as it was left (its undo history and any save still on its way)
    if (projectId === activeProjectId && projects.some((p) => p.id === projectId)) {
      setView('studio');
      return;
    }
    setBusyId(projectId);
    try {
      const book = await fullBook(projectId);
      setActiveProjectId(book.id);
      setActivePageId(book.pages[0]?.id || '');
      setSelectedElementIds([]);
      setUndoStack([]);
      setRedoStack([]);
      gestureBaseRef.current = null;
      setSaveState('saved');
      setView('studio');
    } catch (err) {
      setNotice({ kind: 'error', text: errorText(err, 'This book could not be opened.') });
    } finally {
      setBusyId(null);
    }
  };

  const handleDuplicateProject = async (projectId: string) => {
    if (!requireDesigner('Only Designers can start a new book, so only a Designer can copy one.')) return;
    setBusyId(projectId);
    setBusyText('Copying the book…');
    try {
      const source = await fullBook(projectId);
      const now = new Date().toISOString();
      const copy: BookProject = {
        ...structuredClone(source),
        id: `proj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: `${source.name} (Copy)`,
        status: 'draft',
        createdAt: now,
        updatedAt: now,
      };
      setProjects((prev) => [copy, ...prev]);
      await persistProjectNow(copy);
    } catch (err) {
      setNotice({ kind: 'error', text: errorText(err, 'The book could not be copied.') });
    } finally {
      setBusyId(null);
      setBusyText('');
    }
  };

  /* the backup: the whole book with its photos (engines/backup.ts); a photo EventSphere no longer has is named, and
     that notice stays until it is closed */
  const handleDownloadBackup = async (projectId: string) => {
    if (busyId) return;
    setBusyId(projectId);
    setBusyText('Making the backup…');
    try {
      const r = await exportProjectBackupPackage(await fullBook(projectId), (done, total) => {
        if (total) setBusyText(`Making the backup: photo ${done} of ${total}…`);
      });
      setNotice({ kind: r.missing.length ? 'error' : 'info', text: backupDoneText(r) });
    } catch (err) {
      setNotice({ kind: 'error', text: errorText(err, 'The backup could not be made.') });
    } finally {
      setBusyId(null);
      setBusyText('');
    }
  };

  /* "Open a backup" (the owner, 4 Dec 2026): a .bookstudio.zip becomes a new book, a Draft, with its photos (each one
     EventSphere still holds keeps its link; any other is uploaded again from the backup), and opens in the studio.
     A Designer's, as every new book. */
  const handleOpenBackup = async (file: File) => {
    if (!requireDesigner('Only Designers can start a new book, so only a Designer can open a backup.')) return;
    if (restoring !== null) return;
    setRestoring('Reading the backup…');
    try {
      const read = await readBackup(file);
      const r = await restoreBackup(
        read,
        {
          hasPhoto: async (id) => (await fetchPhotoFile(id, 'thumb')).status === 200,
          upload: (blob, name) => uploadPhotoBlob(blob, name),
          newBookId: () => `proj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          now: () => new Date(),
        },
        {
          takenNames: bookList.map((b) => b.name),
          onProgress: (done, total) => {
            if (total) setRestoring(`Bringing back the photos: ${done} of ${total}…`);
          },
        }
      );
      setRestoring('Saving the book…');
      const book = migrateBook(r.project);
      await createBook(book);
      setProjects((prev) => [book, ...prev.filter((p) => p.id !== book.id)]);
      upsertSummary(book, { createdBy: user?.email || me?.email || '', updatedBy: user?.email || me?.email || '' });
      setActiveProjectId(book.id);
      setActivePageId(book.pages[0]?.id || '');
      setSelectedElementIds([]);
      setUndoStack([]);
      setRedoStack([]);
      gestureBaseRef.current = null;
      setSaveState('saved');
      setView('studio');
      const said = restoreDoneText(r);
      setNotice({ kind: said.problem ? 'error' : 'info', text: said.text, openedBook: book.id });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof BackupError ? err.message : errorText(err, 'The backup could not be opened.'),
      });
    } finally {
      setRestoring(null);
    }
  };

  const handleToggleArchiveProject = async (projectId: string) => {
    if (!requireDesigner('Only Designers can archive a book.')) return;
    const target = bookList.find((b) => b.id === projectId);
    if (!target) return;
    const status: BookProject['status'] = target.status === 'archived' ? 'draft' : 'archived';
    try {
      await setBookStatus(projectId, status);
      const now = new Date().toISOString();
      setBookList((list) => list.map((b) => (b.id === projectId ? { ...b, status, updatedAt: now, updatedBy: user?.email || '' } : b)));
      setProjects((prev) => prev.map((p) => (p.id === projectId ? { ...p, status, updatedAt: now } : p)));
    } catch (err) {
      setNotice({ kind: 'error', text: errorText(err, 'The book could not be changed.') });
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    if (!requireDesigner('Only Designers can delete a book.')) return;
    try {
      await deleteProjectById(projectId);
      setBookList((list) => list.filter((b) => b.id !== projectId));
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
      if (activeProjectId === projectId) {
        setActiveProjectId(PLACEHOLDER_ID);
        setView('dashboard');
      }
    } catch (err) {
      setNotice({ kind: 'error', text: errorText(err, 'The book could not be deleted.') });
    }
  };

  // Page Navigator Operations
  /* A new page is made from the book's own layouts (the owner, 26 Nov 2026), so a Content editor may add one too.
     "Add page" and "Insert spread" first ask which layout (NewPageLayoutPicker): a master page, or a copy of the current
     page (Designers also: an empty page like it); pourEngine.pageFromLayout makes it with new frame ids, and it goes in
     after the current page. */
  /* the cover holds no pages: pages are added after a page of the book */
  const COVER_HOLDS_NO_PAGES = 'New pages go after the page you are on, and the cover is not one of the book\'s pages. Open a page of the book first.';
  const handleAddPage = () => {
    if (!requireBook('add a page to it')) return;
    if (activeCoverSlot) {
      setNotice({ kind: 'info', text: COVER_HOLDS_NO_PAGES });
      return;
    }
    setPagePicker({ count: 1 });
  };

  const handleInsertSpread = () => {
    if (!requireBook('add pages to it')) return;
    if (activeCoverSlot) {
      setNotice({ kind: 'info', text: COVER_HOLDS_NO_PAGES });
      return;
    }
    setPagePicker({ count: 2 });
  };

  /* "Add a cover" (a Designer): an empty softcover, its spine dressed (engines/coverKit.ts), opened */
  const handleAddCover = () => {
    if (!requireBook('give it a cover')) return;
    if (!requireDesigner('Only a Designer can add a cover.')) return;
    if (activeProject.cover) return;
    const made = withCover(activeProject);
    commitProjectUpdate((proj) => withCover(proj));
    if (made.cover) setActivePageId(made.cover.outside.id);
    setSelectedElementIds([]);
  };

  const handleAddPagesFromLayout = (choiceId: string, count: 1 | 2) => {
    setPagePicker(null);
    const at = activeProject.pages.findIndex((p) => p.id === activePage.id);
    const made: BookPage[] = [];
    for (let i = 0; i < count; i++) {
      const page = pageFromLayout(activeProject, choiceId, {
        label: `Page ${at + 2 + i}`,
        chapterId: activePage.chapterId,
      });
      if (page) made.push(page);
    }
    if (!made.length) {
      setNotice({ kind: 'error', text: 'That layout is no longer in the book. Choose another one.' });
      return;
    }
    commitProjectUpdate((proj) => insertPagesAfter(proj, activePage.id, made));
    setActivePageId(made[0].id);
    setSelectedElementIds([]);
  };

  const handleDuplicatePage = (pageId: string) => {
    if (coverSlotOf(activeProject, pageId)) {
      setNotice({ kind: 'info', text: 'The cover is not one of the book\'s pages, so it can\'t be duplicated.' });
      return;
    }
    const idx = activeProject.pages.findIndex((p) => p.id === pageId);
    if (idx < 0) return;
    const copy: BookPage = {
      ...structuredClone(activeProject.pages[idx]),
      id: `pg_copy_${Date.now()}`,
      label: `${activeProject.pages[idx].label} Copy`,
      elements: activeProject.pages[idx].elements.map((e, i) => ({
        ...structuredClone(e),
        id: `el_cp_${Date.now()}_${i}`,
      })),
    };
    commitProjectUpdate((proj) => {
      const next = [...proj.pages];
      next.splice(idx + 1, 0, copy);
      return {
        ...proj,
        pages: next.map((p, i) => ({ ...p, orderIndex: i })),
      };
    });
    setActivePageId(copy.id);
  };

  const handleDeletePage = (pageId: string) => {
    if (coverSlotOf(activeProject, pageId)) {
      setNotice({ kind: 'info', text: 'The cover is not one of the book\'s pages, so it can\'t be deleted here.' });
      return;
    }
    if (activeProject.pages.length <= 1) return;
    const idx = activeProject.pages.findIndex((p) => p.id === pageId);
    commitProjectUpdate((proj) => {
      const next = proj.pages
        .filter((p) => p.id !== pageId)
        .map((p, i) => ({ ...p, orderIndex: i }));
      return { ...proj, pages: next };
    });
    const fallback = activeProject.pages[Math.max(0, idx - 1)];
    if (fallback && fallback.id !== pageId) setActivePageId(fallback.id);
  };

  const handleReorderPages = (fromIdx: number, toIdx: number) => {
    commitProjectUpdate((proj) => {
      const list = [...proj.pages];
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      return {
        ...proj,
        pages: list.map((p, i) => ({ ...p, orderIndex: i })),
      };
    });
  };

  const handleRotateCanvasView = (dir: 'cw' | 'ccw') => {
    setCanvasViewRotation((prev) => {
      const next = (prev + (dir === 'cw' ? 90 : 270)) % 360;
      return next as PageRotation;
    });
  };

  const customComponents = useMemo(
    () => customTemplates.filter((t) => t.templateKind === 'component' || t.templateKind === 'infographic'),
    [customTemplates]
  );

  return (
    <>
      {notice && (
        <div
          role={notice.kind === 'info' ? 'status' : 'alert'}
          className={`fixed top-20 left-1/2 -translate-x-1/2 z-40 max-w-[min(720px,calc(100vw-32px))] px-4 py-2.5 rounded-md shadow-2xl border text-xs flex items-center gap-3 ${
            notice.kind === 'info'
              ? 'bg-[#1F1F24] border-white/[0.14] text-[#ECEAE4]'
              : 'bg-[#3A1F1A] border-[#E07A5F]/50 text-[#F7D6CB]'
          }`}
        >
          <span className="flex-1">{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss" className="px-1.5 text-[#A19E95] hover:text-white cursor-pointer shrink-0">
            ✕
          </button>
        </div>
      )}
      {mergeDialog && (
        <MergeConflictsModal
          state={mergeDialog}
          canKeepCopy={canDesign}
          busy={mergeBusy}
          onResolve={(choices) => void handleResolveMerge(choices)}
          onUseLatest={() => void handleUseLatest()}
          onKeepCopy={() => void handleKeepMineAsCopy()}
        />
      )}
      {view === 'dashboard' ? (
        <DashboardView
          projects={bookList}
          activeProjectId={realBookOpen ? activeProject.id : null}
          user={user}
          role={me ? me.role : null}
          canDesign={canDesign}
          accessError={accessError}
          loading={listLoading || (!me && !accessError)}
          loadError={listError}
          onRetryLoad={() => void hydrateFromStorage()}
          busyId={busyId}
          busyText={busyText}
          restoring={restoring}
          onOpenBackup={(file) => void handleOpenBackup(file)}
          onDownloadBackup={(id) => void handleDownloadBackup(id)}
          onOpenProject={(id) => void handleOpenProject(id)}
          onCreateBlankBook={() => void handleCreateBlankBook()}
          onOpenTemplateUpload={() => openModal('upload_template')}
          onOpenBookTemplates={() => openModal('templates')}
          onOpenInfographicsLibrary={() => openModal('infographics')}
          onDuplicateProject={(id) => void handleDuplicateProject(id)}
          onToggleArchiveProject={(id) => void handleToggleArchiveProject(id)}
          onDeleteProject={(id) => void handleDeleteProject(id)}
        />
      ) : (
        <div className="h-screen w-screen overflow-hidden bg-[#121214] text-[#ECEAE4] flex flex-col">
          {/* ZONE 1: Adobe InDesign Menu Bar + Contextual Control Strip */}
          {!previewMode && (
            <InDesignControlBar
              project={activeProject}
              activePageId={activePage.id}
              activeTool={activeTool}
              selectedElement={selectedElement}
              selectedCount={selectedElementIds.length}
              saveState={saveState}
              canUndo={undoStack.length > 0}
              canRedo={redoStack.length > 0}
              zoom={zoom}
              viewMode={viewMode}
              previewMode={previewMode}
              showGuides={showGuides}
              showBleed={showBleed}
              showRulers={showRulers}
              totalWords={analytics.totalWords}
              overflowCount={analytics.overflowing.length}
              user={user}
              canDesign={canDesign}
              othersHere={othersHere}
              onBackToDashboard={() => setView('dashboard')}
              onRenameProject={(name) =>
                /* the half-title and spine title follow the name while they still show it (coverKit.ts renameBook) */
                commitProjectUpdate((proj) => renameBook(proj, name), false)
              }
              onManualSave={() => void persistProjectNow(activeProject)}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onZoomChange={setZoomByPerson}
              onFitToScreen={fitToScreen}
              onFitPage={fitToPage}
              onActualSize={zoomActualSize}
              onZoomStep={zoomStepBy}
              snapToGrid={snapToGrid}
              snapToObjects={snapToObjects}
              onToggleSnapGrid={() => setSnapToGrid((v) => !v)}
              onToggleSnapObjects={() => setSnapToObjects((v) => !v)}
              onViewModeChange={setViewMode}
              onTogglePreview={() => setPreviewMode((p) => !p)}
              onToggleGuides={() => setShowGuides((g) => !g)}
              onToggleBleed={() => setShowBleed((b) => !b)}
              onToggleRulers={() => setShowRulers((r) => !r)}
              onToggleLeftSidebar={() => setLeftCollapsed((c) => !c)}
              onAddPage={handleAddPage}
              onInsertSpread={handleInsertSpread}
              onDuplicateSelected={() => handleDuplicateElements(activePage.id, selectedElementIds)}
              onDeleteSelected={() => handleDeleteElements(activePage.id, selectedElementIds)}
              onGroupSelected={handleGroupSelected}
              onUngroupSelected={handleUngroupSelected}
              onArrange={(action) => handleArrange(action)}
              onAlignElements={handleAlignElements}
              onUpdateElement={(pageId, elId, patch) => handleUpdateElement(pageId, elId, patch)}
              onOpenModal={openModal}
              canSaveSpread={canSaveSpread}
              onSaveAsTemplate={openSaveAsTemplate}
            />
          )}

          {/* MIDDLE ROW: InDesign Tool Palette + Left Studio Rail + Central Spread Canvas + Right Docked Inspector */}
          <div className="relative flex-1 flex min-h-0 overflow-hidden">
            {!previewMode && (
              <InDesignToolPalette
                activeTool={activeTool}
                previewMode={previewMode}
                selectedElement={selectedElement}
                primaryAccent={activeProject.designSystem.colors.primaryAccent}
                inkColor={activeProject.designSystem.colors.ink}
                canDesign={canDesign}
                onSelectTool={setActiveTool}
                onTogglePreview={() => setPreviewMode((p) => !p)}
                onSwapFillStroke={handleSwapFillStroke}
              />
            )}

            {!previewMode && (
              <LeftSidebar
                project={activeProject}
                activePage={activePage}
                selectedElementIds={selectedElementIds}
                customComponents={customComponents}
                canDesign={canDesign}
                collapsed={leftCollapsed}
                onToggleCollapse={() => setLeftCollapsed((c) => !c)}
                onAddComponent={(kind, customPayload) => handleAddComponent(kind, customPayload)}
                onSelectElements={setSelectedElementIds}
                onUpdateElement={(pageId, elId, patch) => handleUpdateElement(pageId, elId, patch)}
                onDeleteElements={handleDeleteElements}
                onDuplicateElements={handleDuplicateElements}
                onReorderLayer={handleReorderLayer}
                onMoveLayer={handleMoveLayer}
                onGroupSelected={handleGroupSelected}
                onUngroupSelected={handleUngroupSelected}
                onSaveSelectedAsComponent={() => void handleSaveCustomComponent()}
                onUploadImages={handleBulkUploadImages}
                onPlaceOrReplaceImage={handlePlaceOrReplaceImage}
                onUpdateAssetMeta={(assetId, patch) =>
                  commitProjectUpdate((proj) => ({
                    ...proj,
                    imageAssets: proj.imageAssets.map((a) =>
                      a.id === assetId ? { ...a, ...patch } : a
                    ),
                  }))
                }
                onApplyMaster={(pageId, masterId) => {
                  const master = activeProject.masterPages.find((m) => m.id === masterId);
                  if (!master) return;
                  commitProjectUpdate((proj) =>
                    mapPage(proj, pageId, (p) => applyMasterToPage(p, master, false, { masters: proj.masterPages }))
                  );
                }}
                onCreateMasterFromPage={(name, desc) => {
                  const master = createMasterFromPage(activePage, name, desc);
                  commitProjectUpdate((proj) => ({
                    ...proj,
                    masterPages: [...proj.masterPages, master],
                  }));
                }}
                onEditMasterBackground={(masterId, bg) => {
                  const existing = activeProject.masterPages.find((m) => m.id === masterId);
                  if (!existing) return;
                  commitProjectUpdate((proj) =>
                    syncMasterChangesAcrossBook(proj, { ...existing, backgroundColor: bg })
                  );
                }}
                onDetachMaster={(pageId) => commitProjectUpdate((proj) => mapPage(proj, pageId, (p) => detachPageFromMaster(p)))}
                onSelectPage={(pageId) => {
                  setActivePageId(pageId);
                  setSelectedElementIds([]);
                }}
                onAddChapter={(title) =>
                  commitProjectUpdate((proj) => ({
                    ...proj,
                    chapters: [
                      ...proj.chapters,
                      {
                        id: `ch_${Date.now()}`,
                        number: proj.chapters.length + 1,
                        title,
                        orderIndex: proj.chapters.length,
                      },
                    ],
                  }))
                }
                onUpdatePageMeta={(pageId, patch) => commitProjectUpdate((proj) => mapPage(proj, pageId, (p) => ({ ...p, ...patch })))}
                onOpenInfographicsModal={() => openModal('infographics')}
              />
            )}

            {/* ZONE 3: Central Book Spread Canvas (its area is measured to fit the zoom) */}
            <div ref={canvasAreaRef} className="relative flex-1 min-w-0 min-h-0 flex">
              <BookCanvas
                project={activeProject}
                visiblePages={visiblePages}
                viewMode={viewMode}
                activePageId={activePage.id}
                selectedElementIds={selectedElementIds}
                zoom={zoom}
                canvasViewRotation={canvasViewRotation}
                showGuides={showGuides}
                showBleed={showBleed}
                showRulers={showRulers}
                snapToGrid={snapToGrid}
                snapToObjects={snapToObjects}
                previewMode={previewMode}
                activeTool={activeTool}
                canDesign={canDesign}
                onSelectPage={(pageId) => setActivePageId(pageId)}
                onSelectElements={(pageId, ids) => {
                  setActivePageId(pageId);
                  setSelectedElementIds(ids);
                }}
                onUpdateElement={handleUpdateElement}
                onUpdateElements={handleUpdateElements}
                onGestureEnd={handleGestureEnd}
                onDropComponent={(pageId, kind, xMm, yMm) =>
                  handleAddComponent(kind, undefined, { pageId, xMm, yMm })
                }
                onDropImageOnPage={handleDropImageOnPage}
                onCreateDrawnElement={handleCreateDrawnElement}
                onZoomStep={zoomStepBy}
                onZoomTo={setZoomByPerson}
                focusRequest={canvasFocus}
                onSelectTool={setActiveTool}
                onRotateCanvasView={handleRotateCanvasView}
                onToggleSnapGrid={() => setSnapToGrid((s) => !s)}
                onToggleSnapObjects={() => setSnapToObjects((s) => !s)}
                onExitPreview={() => setPreviewMode(false)}
                editTextRequest={canvasTextRequest}
                onFrameContextMenu={setFrameMenu}
                onMoveFrames={handleMoveFrames}
              />
            </div>

            {/* ZONE 4: Right Docked InDesign Inspector (Properties · Styles · Swatches · Align · Links) */}
            {!previewMode && (
              <RightPropertiesPanel
                project={activeProject}
                activePage={activePage}
                selectedElement={selectedElement}
                selectedCount={selectedElementIds.length}
                canDesign={canDesign}
                onUpdateElement={(pageId, elId, patch) => handleUpdateElement(pageId, elId, patch)}
                onUpdatePage={(pageId, patch) => commitProjectUpdate((proj) => mapPage(proj, pageId, (p) => ({ ...p, ...patch })))}
                onAlignElements={handleAlignElements}
                onJumpToElement={(pageId, elId) => {
                  setActivePageId(pageId);
                  setSelectedElementIds([elId]);
                }}
                onContinueOverflowToNextPage={handleContinueOverflowToNextPage}
                onOpenTypographyModal={() => openModal('typography')}
                onOpenDimensionsModal={() => openModal('dimensions')}
                onOpenInfographicsModal={() => openModal('infographics')}
                onSaveInfographicAsTemplate={(el) => void handleSaveCustomComponent(el)}
                onEditTextOnCanvas={editTextOnCanvas}
                spreadToggle={spreadToggleOf(activePage.id, selectedElement)}
                onToggleSpread={(on) => selectedElement && handleSetSpread(activePage.id, selectedElement.id, on)}
                onRequestAiTextFit={(el) => {
                  setAiInitialPrompt(
                    `The text frame "${el.name}" is overflowing its frame. Suggest a concise editorial rewrite that fits without altering our approved typography or layout.`
                  );
                  setActiveModal('ai_assistant');
                }}
              />
            )}

            {/* Word counts: editorial information beside the canvas, never on a page or in an export */}
            {!previewMode && showEditorial && (
              <EditorialDashboard
                project={activeProject}
                onGoTo={(pageId, elId) => {
                  setActivePageId(pageId);
                  setSelectedElementIds(elId ? [elId] : []);
                }}
                onOpenPour={() => {
                  setContentView('pour');
                  setActiveModal('content');
                }}
                onClose={() => setShowEditorial(false)}
              />
            )}
            {/* Design check: fonts, sizes, colours, alignment, running heads and spacing against the design system (no AI);
                both roles see it, only a Designer's fixes apply (commitProjectUpdate refuses a Content editor's design change) */}
            {!previewMode && showDesignCheck && (
              <DesignCheckPanel
                project={activeProject}
                canDesign={canDesign}
                onGoTo={(pageId, elId) => {
                  setActivePageId(pageId);
                  setSelectedElementIds(elId ? [elId] : []);
                }}
                onApply={(next) => commitProjectUpdate(() => next)}
                onClose={() => setShowDesignCheck(false)}
              />
            )}
          </div>

          {/* ZONE 5: Bottom Spread & Page Navigator */}
          {previewMode && realBookOpen && (
            <PreviewSpreadNav
              shown={visiblePages.map((v) => v.pageNumber)}
              total={activeProject.pages.length}
              faces={
                readingFaces
                  ? {
                      names: visiblePages.map((v) => faceName(activeProject, v.ref || pageRef(v.page.id))),
                      first: visiblePages.length ? visiblePages[0].readingIndex : 0,
                      last: visiblePages.length ? visiblePages[visiblePages.length - 1].readingIndex : 0,
                      count: readingFaces.length,
                    }
                  : null
              }
              onPrevious={() => goSpread(-1)}
              onNext={() => goSpread(1)}
            />
          )}
          {!previewMode && (
            <BottomPageNavigator
              project={activeProject}
              activePageId={activePage.id}
              onSelectPage={(pageId) => {
                setActivePageId(pageId);
                setSelectedElementIds([]);
              }}
              onAddPage={handleAddPage}
              onInsertSpread={handleInsertSpread}
              layoutPickerOpen={pagePicker !== null}
              onDuplicatePage={handleDuplicatePage}
              onDeletePage={handleDeletePage}
              onReorderPages={handleReorderPages}
              othersHere={othersHere}
              onOpenDeletedPages={() => {
                setHistoryTab('deleted');
                setActiveModal('versions');
              }}
              canDesign={canDesign}
              canSaveSpread={canSaveSpread}
              onSaveAsTemplate={openSaveAsTemplate}
              onAddCover={handleAddCover}
            />
          )}

          {/* the frame menu (a right-click on a frame): on the selected frames, or the frame clicked */}
          {frameMenu &&
            !previewMode &&
            (() => {
              const page = findPage(activeProject, frameMenu.pageId);
              const frame = page?.elements.find((e) => e.id === frameMenu.elementId);
              if (!page || !frame) return null;
              const ids = selectedElementIds.includes(frame.id) ? selectedElementIds : [frame.id];
              const frames = page.elements.filter((e) => ids.includes(e.id));
              return (
                <FrameContextMenu
                  key={`${frameMenu.elementId}_${frameMenu.x}_${frameMenu.y}`}
                  x={frameMenu.x}
                  y={frameMenu.y}
                  canDesign={canDesign}
                  count={frames.length}
                  canEditText={
                    frames.length === 1 &&
                    !!frame.textStyle &&
                    ['text', 'header', 'footer', 'logo'].includes(frame.type) &&
                    !(frame.locked && canDesign)
                  }
                  allLocked={frames.length > 0 && frames.every((e) => e.locked)}
                  canGroup={frames.length > 1}
                  canUngroup={frames.some((e) => !!e.groupId)}
                  spread={frames.length === 1 ? spreadToggleOf(page.id, frame) : null}
                  onAction={(action) => handleFrameMenu(action, page.id, ids)}
                  onClose={() => setFrameMenu(null)}
                />
              );
            })()}
        </div>
      )}

      {/* MODALS & DRAWERS */}
      {activeModal === 'upload_template' && canDesign && (
        <TemplateUploadModal
          onClose={() => setActiveModal(null)}
          onCreateProjectFromApprovedReport={async (made) => {
            if (!requireDesigner('Only Designers can start a new book.')) return;
            /* a book made from an uploaded template: in the current format, its cover dressed where it is bare */
            const newProj = dressTemplateCover(migrateBook(softcoverBinding(made)));
            setProjects((prev) => [newProj, ...prev]);
            setActiveProjectId(newProj.id);
            setActivePageId(newProj.pages[0]?.id || '');
            setSelectedElementIds([]);
            setActiveModal(null);
            setView('studio');
            await persistProjectNow(newProj);
          }}
        />
      )}

      {/* the template library: a Content editor looks through it read-only; the infographics are a Designer's */}
      {(activeModal === 'templates' || (activeModal === 'infographics' && canDesign)) && (
        <TemplateLibraryModal
          initialTab={activeModal === 'infographics' ? 'infographics' : 'books'}
          currentProject={activeProject}
          bookOpen={realBookOpen}
          currentPageNumber={activePageIndex + 1}
          canDesign={canDesign}
          customTemplates={customTemplates}
          favourites={templatePrefs.favourites}
          recent={templatePrefs.recent}
          onToggleFavourite={handleToggleFavourite}
          onClose={() => setActiveModal(null)}
          onCreateBookFromTemplate={(tplId) => void handleCreateBookFromTemplate(tplId)}
          onCreateBookFromTemplateObject={(tpl) => void handleCreateBookFromTemplateObject(tpl)}
          onInsertTemplatePages={(pages, from) => insertTemplatePages(pages, from, from.templateId)}
          onInsertInfographic={handleInsertInfographic}
          onSaveCustomBookTemplate={(tpl) => void handleSaveCustomBookTemplate(tpl)}
          onSaveCustomInfographicData={(data) => void handleSaveCustomInfographicData(data)}
          onInsertCustomTemplate={(ct) => {
            if (!ct.payload?.element) return;
            if (!requireBook('add this frame to it')) return;
            handleAddComponent('text_box', ct.payload.element as BookElement);
            setView('studio');
          }}
          onInsertSavedPages={handleInsertSavedPages}
          onUseSavedBook={(ct) => void handleUseSavedBook(ct)}
          onRenameSavedTemplate={(ct, title) => resaveTemplate(ct, { title })}
          onChangeSavedCategory={(ct, category) => resaveTemplate(ct, { category })}
          onDuplicateSavedTemplate={handleDuplicateSavedTemplate}
          onDeleteSavedTemplate={handleDeleteSavedTemplate}
        />
      )}

      {/* "Save Page / Spread / Book as Template": Designers only (the server refuses anyone else) */}
      {saveTemplateKind && saveTemplateInfo && canDesign && (
        <SaveTemplateDialog
          key={saveTemplateKind}
          kind={saveTemplateKind}
          what={saveTemplateInfo.what}
          defaultTitle={saveTemplateInfo.defaultTitle}
          categories={categoryChoices(customTemplates)}
          sizeProblem={saveTemplateInfo.check.ok ? null : saveTemplateInfo.check.message}
          sizeText={saveTemplateInfo.sizeText}
          onSave={handleSaveAsTemplate}
          onSaveSpreadInstead={saveTemplateKind === 'book' && canSaveSpread ? () => setSaveTemplateKind('spread') : undefined}
          onClose={() => setSaveTemplateKind(null)}
        />
      )}

      {activeModal === 'typography' && canDesign && (
        <TypographyStudioModal
          project={activeProject}
          fontCollection={fontCollection}
          onUpdateProject={(updated) => commitProjectUpdate(() => updated)}
          onSaveFontCollection={(col) => {
            setFontCollection(col);
            void saveFontCollection(col);
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'dimensions' && canDesign && (
        <PageDimensionsModal
          project={activeProject}
          activePage={activeInnerPage}
          canvasViewRotation={canvasViewRotation}
          onRotateCanvasView={handleRotateCanvasView}
          onUpdateProject={(updated) => commitProjectUpdate(() => updated)}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'content' && (
        <ContentManagerModal
          project={activeProject}
          activePageId={activePage.id}
          canDesign={canDesign}
          initialView={contentView}
          onUpdateProject={(updated) => commitProjectUpdate(() => updated)}
          onJumpToPage={(pageId, elId) => {
            setActivePageId(pageId);
            setSelectedElementIds(elId ? [elId] : []);
          }}
          onUndo={handleUndo}
          onClose={() => setActiveModal(null)}
        />
      )}

      {pagePicker && view === 'studio' && realBookOpen && (
        <NewPageLayoutPicker
          project={activeProject}
          currentPage={activePage}
          count={pagePicker.count}
          canDesign={canDesign}
          onChoose={(choiceId) => handleAddPagesFromLayout(choiceId, pagePicker.count)}
          onClose={() => setPagePicker(null)}
        />
      )}

      {activeModal === 'design_system' && canDesign && (
        <GlobalDesignSystemModal
          project={activeProject}
          onUpdateProject={(updated) => commitProjectUpdate(() => updated)}
          onJumpToPage={(pageId, elId) => {
            setActivePageId(pageId);
            setSelectedElementIds(elId ? [elId] : []);
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'export' && (
        <ExportPreflightModal
          project={activeProject}
          canDesign={canDesign}
          activePage={activeInnerPage}
          activePageIndex={activeCoverSlot ? 0 : activePageIndex}
          onJumpToPage={(pageId, elId) => {
            setActivePageId(pageId);
            setSelectedElementIds(elId ? [elId] : []);
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {/* Phase 6: ETB2B AI suggests up to 3 arrangements of this page's own frames (positions and sizes only), each checked
          (margins, grid, text fits, nothing locked moved); nothing changes until a Designer applies one. One undoable step. */}
      {activeModal === 'layout_suggestions' && canDesign && realBookOpen && (
        <LayoutSuggestionsModal
          project={activeProject}
          pageId={activePageId}
          canDesign={canDesign}
          onApply={(updated) => {
            commitProjectUpdate(() => updated);
            setActiveModal(null);
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {/* Phase 6: an approved reference design (a new analysis, or the book's own) applied to the open book, Designer only:
          colours and fonts by role, optionally margins and size; never words, photos or chart data. One undoable step. */}
      {activeModal === 'match_reference' && canDesign && realBookOpen && (
        <MatchReferenceModal
          project={activeProject}
          onApply={(update) => commitProjectUpdate(update)}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'versions' && (
        <VersionHistoryModal
          project={activeProject}
          canRestoreVersion={canDesign}
          initialTab={historyTab}
          onRestorePage={handleRestoreDeletedPage}
          onRestoreVersion={(ver: ProjectVersion) => {
            if (!requireDesigner('Only a Designer can restore a whole version, because it brings back its design too.')) return;
            commitProjectUpdate((proj) => {
              const restored: BookProject = {
                ...proj,
                dimensions: structuredClone(ver.snapshot.dimensions),
                designSystem: structuredClone(ver.snapshot.designSystem),
                pages: structuredClone(ver.snapshot.pages),
                masterPages: structuredClone(ver.snapshot.masterPages),
                chapters: structuredClone(ver.snapshot.chapters),
                contentSections: structuredClone(ver.snapshot.contentSections),
              };
              /* the version's cover; one kept before the cover existed has none, and its pages are moved on as a stored
                 book's are (services/bookCover.ts migrateBook) */
              if (ver.snapshot.cover !== undefined) restored.cover = structuredClone(ver.snapshot.cover);
              else delete restored.cover;
              return migrateBook(restored);
            });
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'auto_flow' && (
        <AiAutoFlowModal
          project={activeProject}
          canDesign={canDesign}
          onApplyFlowedProject={(updated) => {
            commitProjectUpdate(() => updated, true);
            setActivePageId(updated.pages[0]?.id || activePage.id);
            setSelectedElementIds([]);
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'ai_assistant' && (
        <AiAssistantDrawer
          project={activeProject}
          activePage={activePage}
          selectedElement={selectedElement}
          initialPrompt={aiInitialPrompt}
          canDesign={canDesign}
          onApplySuggestion={handleApplyAiSuggestion}
          onClose={() => {
            setAiInitialPrompt('');
            setActiveModal(null);
          }}
        />
      )}
    </>
  );
}

/** Preview's way between spreads: Previous, which pages are shown, Next (the keys do the same; see goSpread) */
function PreviewSpreadNav({
  shown,
  total,
  faces,
  onPrevious,
  onNext,
}: {
  shown: number[];
  total: number;
  /** a book with a cover: the faces shown, by name, and where they are in the reading order */
  faces: { names: string[]; first: number; last: number; count: number } | null;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const inner = faces ? shown.every((n) => n > 0) : true;
  const first = faces && !inner ? faces.first + 1 : Math.min(...shown);
  const last = faces && !inner ? faces.last + 1 : Math.max(...shown);
  const atEnd = faces ? faces.last >= faces.count - 1 : last >= total;
  const label = faces && !inner
    ? faces.names.join(' · ')
    : first === last
      ? `Page ${first} of ${total}`
      : `Pages ${first}–${last} of ${total}`;
  const btn =
    'px-3 py-1.5 text-xs rounded border border-white/[0.15] bg-[#18181B]/90 text-[#ECEAE4] hover:bg-[#232328] disabled:opacity-40 disabled:cursor-default cursor-pointer';
  return (
    <nav aria-label="Move between spreads" className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3">
      <button type="button" className={btn} onClick={onPrevious} disabled={faces ? faces.first <= 0 : first <= 1} title="Previous spread (← or Page Up)">
        ‹ Previous
      </button>
      <span className="text-xs text-[#D7D4CC] tabular-nums" aria-live="polite">
        {label}
      </span>
      <button type="button" className={btn} onClick={onNext} disabled={atEnd} title="Next spread (→ or Page Down)">
        Next ›
      </button>
    </nav>
  );
}

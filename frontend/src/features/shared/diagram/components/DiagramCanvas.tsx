import toast from 'react-hot-toast';
import DiagramTableNode from './DiagramTableNode';
import { colorMenuItems } from '../functions/ColorMenu';
import DiagramRelationLabel from './DiagramRelationLabel';
import { useTranslation } from '../../../i18n/useTranslation';
import { accentClasses } from '../../constants/AccentClasses';
import { Themes, useTheme } from '../../../../hooks/use-theme';
import { moduleByConfigName } from '../../constants/AppModules';
import DiagramNoteItem, { type NoteDragAction } from './DiagramNoteItem';
import {
  noteColorOptions,
  buildDiagramPalette,
  type DiagramPalette,
} from '../constants/DiagramPalette';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import CardinalityGlyph, { GLYPH_HEIGHT, GLYPH_WIDTH } from './CardinalityGlyph';
import { useGeneralConfigsStore } from '../../../settings/store/GeneralConfigsStore';
import type { ConfigurableModule } from '../../../../interfaces/GeneralConfigsInterfaces';
import AccentContextMenu, { type ContextMenuItem } from '../../components/menus/AccentContextMenu';
import type {
  DiagramNote,
  DatabaseDiagram,
  DiagramRelation,
  DiagramLineStyle,
  SavedDiagramLayout,
  DiagramEdgeAnchors,
  DiagramRelationLabel as DiagramRelationLabelOffset,
} from '../../../../interfaces/DiagramInterfaces';
import {
  Tag,
  Plus,
  Minus,
  Slash,
  Wand2,
  Undo2,
  Pencil,
  Eraser,
  Search,
  Spline,
  Trash2,
  Palette,
  KeyRound,
  StickyNote,
  RotateCcw,
  Download,
  Maximize,
  CirclePlus,
  CircleMinus,
  CornerDownRight,
} from 'lucide-react';
import {
  relationKey,
  edgeMidpoint,
  edgeGeometry,
  EdgeGeometry,
  followWeights,
  snapToNeighbors,
  anchorFromPointer,
  nearestSegmentIndex,
  RelationEndKind,
  relationCardinality,
  RelationCardinality,
} from '../functions/DiagramEdges';
import {
  Point,
  tableKey,
  roundEdges,
  DiagramNode,
  roundAnchors,
  layoutDiagram,
  diagramBadges,
  roundPositions,
  buildDiagramNodes,
  mergeSavedPositions,
} from '../functions/DiagramLayout';

interface EdgeFollower {
  edgeKey: string;
  origin: Point[];
  weights: number[];
}

type EdgeEnd = 'source' | 'target';

type DragState =
  | { mode: 'pan'; startX: number; startY: number; origin: Point }
  | {
      key: string;
      mode: 'node';
      origin: Point;
      moved: boolean;
      startX: number;
      startY: number;
      followers: EdgeFollower[];
    }
  | {
      mode: 'waypoint';
      index: number;
      startX: number;
      startY: number;
      origin: Point;
      edgeKey: string;
      moved: boolean;
    }
  | {
      mode: 'anchor';
      edgeKey: string;
      end: EdgeEnd;
      startX: number;
      startY: number;
      moved: boolean;
    }
  | {
      mode: 'note';
      moved: boolean;
      action: NoteDragAction;
      startX: number;
      startY: number;
      origin: DiagramNote;
      current: DiagramNote;
    }
  | {
      mode: 'label';
      action: 'move' | 'rotate';
      origin: DiagramRelationLabelOffset;
      current: DiagramRelationLabelOffset;
      center: Point;
      moved: boolean;
      startX: number;
      startY: number;
      edgeKey: string;
    };

interface CanvasMenu {
  x: number;
  y: number;
  title: string;
  items: ContextMenuItem[];
}

interface Viewport {
  x: number;
  y: number;
  scale: number;
}

export interface DiagramCanvasProps {
  canvasId: string;
  helpText: string;
  emptyText: string;
  diagram: DatabaseDiagram;
  refitOnChange?: boolean;
  layoutDelayMs?: number;
  toolbarEnd?: React.ReactNode;
  toolbarStart?: React.ReactNode;
  moduleName: ConfigurableModule;
  selectedTableKey?: string | null;
  placements?: Record<string, Point>;
  initialLayout: SavedDiagramLayout | null;
  onExportSvg: (markup: string) => void;
  onOpenTable?: (node: DiagramNode) => void;
  onCanvasDoubleClick?: (point: Point) => void;
  onSelectTable?: (key: string | null) => void;
  linkHint?: string;
  canvasMenuTitle?: string;
  linkSourceKey?: string | null;
  onLinkCancel?: () => void;
  onLinkTarget?: (node: DiagramNode) => void;
  onEdgeDoubleClick?: (relation: DiagramRelation) => void;
  onEdgeDelete?: (relation: DiagramRelation) => void;
  onLayoutChange: (layout: SavedDiagramLayout) => void;
  canvasMenuItems?: (point: Point) => ContextMenuItem[];
  tableMenuItems?: (node: DiagramNode) => ContextMenuItem[];
  edgeMenuItems?: (relation: DiagramRelation) => ContextMenuItem[];
  notes?: DiagramNote[];
  onNotesChange?: (notes: DiagramNote[]) => void;
  onRelationLabelChange?: (
    relation: DiagramRelation,
    label: DiagramRelationLabelOffset | null
  ) => void;
  onRelationColorChange?: (relation: DiagramRelation, color: string | null) => void;
  paletteOverrides?: Partial<DiagramPalette>;
}

const lineStyleOptions: { style: DiagramLineStyle; icon: React.ElementType }[] = [
  { style: 'curved', icon: Spline },
  { style: 'straight', icon: Slash },
  { style: 'orthogonal', icon: CornerDownRight },
];

const MIN_SCALE = 0.1;
const MAX_SCALE = 2.5;
const FIT_PADDING = 60;
const DRAG_THRESHOLD = 3;
const EXPORT_PADDING = 40;
const DEFAULT_LAYOUT_DELAY_MS = 600;

const RELATION_END_KINDS: RelationEndKind[] = ['one', 'zeroOrOne', 'zeroOrMany'];

const NOTE_WIDTH = 200;
const NOTE_HEIGHT = 90;
const NOTE_MIN_WIDTH = 120;
const NOTE_MIN_HEIGHT = 60;
const NO_NOTES: DiagramNote[] = [];

const clampScale = (scale: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

const createNoteId = () =>
  `note-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

const isTypingTarget = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

const DiagramCanvas: React.FC<DiagramCanvasProps> = ({
  diagram,
  canvasId,
  helpText,
  emptyText,
  moduleName,
  placements,
  toolbarEnd,
  toolbarStart,
  initialLayout,
  selectedTableKey,
  refitOnChange = true,
  layoutDelayMs = DEFAULT_LAYOUT_DELAY_MS,
  onOpenTable,
  onExportSvg,
  onSelectTable,
  onLayoutChange,
  edgeMenuItems,
  tableMenuItems,
  linkHint,
  linkSourceKey,
  onLinkCancel,
  onLinkTarget,
  canvasMenuTitle,
  canvasMenuItems,
  onEdgeDelete,
  onEdgeDoubleClick,
  onCanvasDoubleClick,
  notes = NO_NOTES,
  onNotesChange,
  onRelationLabelChange,
  onRelationColorChange,
  paletteOverrides,
}) => {
  const { dictionary, formatMessage } = useTranslation();
  const diagramTexts = dictionary.diagram;
  const cardinalityLabel = (cardinality: RelationCardinality) => {
    const kindLabel = cardinality.oneToOne ? diagramTexts.oneToOne : diagramTexts.manyToOne;
    return cardinality.optionalTarget
      ? formatMessage(diagramTexts.optionalForeignKey, { kind: kindLabel })
      : kindLabel;
  };
  const { theme } = useTheme();
  const pendingFitRef = useRef(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [canvasElement, setCanvasElement] = useState<HTMLDivElement | null>(null);
  const attachCanvas = useCallback((element: HTMLDivElement | null) => {
    containerRef.current = element;
    setCanvasElement(element);
  }, []);
  const [search, setSearch] = useState('');
  const [menu, setMenu] = useState<CanvasMenu | null>(null);
  const [keysOnly, setKeysOnly] = useState(initialLayout?.keysOnly ?? false);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [positions, setPositions] = useState<Record<string, Point>>({});
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);
  const [linkPointer, setLinkPointer] = useState<Point | null>(null);
  const [lineStyle, setLineStyle] = useState<DiagramLineStyle>(
    initialLayout?.lineStyle ?? 'curved'
  );
  const [viewport, setViewport] = useState<Viewport>({ x: 0, y: 0, scale: 1 });
  const [noteDraft, setNoteDraft] = useState<DiagramNote | null>(null);
  const [labelDraft, setLabelDraft] = useState<{
    key: string;
    offset: DiagramRelationLabelOffset;
  } | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [edgeWaypoints, setEdgeWaypoints] = useState<Record<string, Point[]>>(
    initialLayout?.edges ?? {}
  );
  const [edgeAnchors, setEdgeAnchors] = useState<Record<string, DiagramEdgeAnchors>>(
    initialLayout?.anchors ?? {}
  );
  const keysOnlyRef = useRef(keysOnly);
  const viewportRef = useRef(viewport);
  const lineStyleRef = useRef(lineStyle);
  const positionsRef = useRef(positions);
  const placementsRef = useRef(placements);
  const edgeAnchorsRef = useRef(edgeAnchors);
  const edgeWaypointsRef = useRef(edgeWaypoints);
  const onLayoutChangeRef = useRef(onLayoutChange);
  const layoutTimerRef = useRef<number | null>(null);
  const relationKeysRef = useRef<Set<string>>(new Set());
  const geometryRef = useRef<Record<string, EdgeGeometry>>({});
  const initializedDiagramRef = useRef<DatabaseDiagram | null>(null);
  keysOnlyRef.current = keysOnly;
  viewportRef.current = viewport;
  lineStyleRef.current = lineStyle;
  positionsRef.current = positions;
  placementsRef.current = placements;
  edgeAnchorsRef.current = edgeAnchors;
  edgeWaypointsRef.current = edgeWaypoints;
  onLayoutChangeRef.current = onLayoutChange;
  const notesRef = useRef(notes);
  const onNotesChangeRef = useRef(onNotesChange);
  const onRelationLabelChangeRef = useRef(onRelationLabelChange);
  const onRelationColorChangeRef = useRef(onRelationColorChange);
  notesRef.current = notes;
  onNotesChangeRef.current = onNotesChange;
  onRelationLabelChangeRef.current = onRelationLabelChange;
  onRelationColorChangeRef.current = onRelationColorChange;
  const linkingRef = useRef({ linkSourceKey, onLinkTarget, onLinkCancel });
  linkingRef.current = { linkSourceKey, onLinkTarget, onLinkCancel };

  const accent = moduleByConfigName[moduleName].accentFamily;
  const accentStyle = accentClasses[accent];
  const moduleConfig = useGeneralConfigsStore((state) => state.modules[moduleName]);
  const customTheme = moduleConfig.theme === 'custom' ? moduleConfig.customTheme : null;
  const palette = useMemo(
    () => ({
      ...buildDiagramPalette(theme === Themes.DARK, customTheme, accent),
      ...paletteOverrides,
    }),
    [theme, customTheme, accent, paletteOverrides]
  );
  const markerId = `diagram-cardinality-${canvasId}`;
  const markerOf = (kind: RelationEndKind, active: boolean, color?: string | null) =>
    `${markerId}-${kind}${active ? '-highlight' : color ? `-${color.slice(1)}` : ''}`;
  const patternId = `diagram-dots-${canvasId}`;

  const emitLayout = useCallback(() => {
    layoutTimerRef.current = null;
    onLayoutChangeRef.current({
      keysOnly: keysOnlyRef.current,
      lineStyle: lineStyleRef.current,
      positions: roundPositions(positionsRef.current),
      edges: roundEdges(edgeWaypointsRef.current, relationKeysRef.current),
      anchors: roundAnchors(edgeAnchorsRef.current, relationKeysRef.current),
    });
  }, []);

  const scheduleLayoutChange = useCallback(() => {
    if (layoutTimerRef.current) window.clearTimeout(layoutTimerRef.current);
    layoutTimerRef.current = window.setTimeout(emitLayout, layoutDelayMs);
  }, [emitLayout, layoutDelayMs]);

  const scheduleLayoutChangeRef = useRef(scheduleLayoutChange);
  scheduleLayoutChangeRef.current = scheduleLayoutChange;

  useEffect(
    () => () => {
      if (!layoutTimerRef.current) return;
      window.clearTimeout(layoutTimerRef.current);
      emitLayout();
    },
    [emitLayout]
  );

  useEffect(() => {
    if (selectedTableKey !== undefined) setSelectedKey(selectedTableKey);
  }, [selectedTableKey]);

  const selectTable = (key: string | null) => {
    setSelectedKey(key);
    onSelectTable?.(key);
  };

  const nodes = useMemo(() => buildDiagramNodes(diagram, keysOnly), [diagram, keysOnly]);
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;

  useEffect(() => {
    if (!linkSourceKey) {
      setLinkPointer(null);
      return;
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') linkingRef.current.onLinkCancel?.();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [linkSourceKey]);

  const relations = useMemo(
    () =>
      diagram.relations
        .map((relation) => ({
          relation,
          source: nodes[tableKey(relation.sourceSchema, relation.sourceTable)],
          target: nodes[tableKey(relation.targetSchema, relation.targetTable)],
        }))
        .filter((item): item is typeof item & { source: DiagramNode; target: DiagramNode } =>
          Boolean(item.source && item.target)
        )
        .map((item) => ({
          ...item,
          key: relationKey(item.relation),
          cardinality: relationCardinality(item.relation, item.source.table),
        })),
    [diagram, nodes]
  );
  relationKeysRef.current = new Set(relations.map((item) => item.key));
  const relationsByKeyRef = useRef<Record<string, (typeof relations)[number]>>({});
  relationsByKeyRef.current = Object.fromEntries(relations.map((item) => [item.key, item]));

  useEffect(() => {
    if (initializedDiagramRef.current === diagram) return;
    const isFirstDiagram = !initializedDiagramRef.current;
    initializedDiagramRef.current = diagram;
    pendingFitRef.current = isFirstDiagram || refitOnChange;
    const knownPositions = isFirstDiagram ? (initialLayout?.positions ?? {}) : positionsRef.current;
    const requestedPositions = { ...knownPositions, ...(placementsRef.current ?? {}) };
    setPositions(mergeSavedPositions(layoutDiagram(diagram, nodes), requestedPositions, nodes));
  }, [diagram, nodes, initialLayout, refitOnChange]);

  const reorganize = () => {
    pendingFitRef.current = true;
    setEdgeAnchors({});
    setEdgeWaypoints({});
    setSelectedEdge(null);
    setPositions(layoutDiagram(diagram, nodes));
    scheduleLayoutChange();
  };

  const changeLineStyle = (style: DiagramLineStyle) => {
    setLineStyle(style);
    scheduleLayoutChange();
  };

  const restoreAllEdges = () => {
    setEdgeAnchors({});
    setEdgeWaypoints({});
    scheduleLayoutChange();
  };

  const updateAnchor = (edgeKey: string, end: EdgeEnd, anchor: DiagramEdgeAnchors[EdgeEnd]) =>
    setEdgeAnchors((current) => {
      const { [edgeKey]: previous = {}, ...others } = current;
      const next: DiagramEdgeAnchors = { ...previous, [end]: anchor };
      if (!anchor) delete next[end];
      return next.source || next.target ? { ...others, [edgeKey]: next } : others;
    });

  const handleAnchorMouseDown = (event: React.MouseEvent, edgeKey: string, end: EdgeEnd) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    startDragging({
      mode: 'anchor',
      edgeKey,
      end,
      moved: false,
      startX: event.clientX,
      startY: event.clientY,
    });
  };

  const resetAnchor = (edgeKey: string, end: EdgeEnd) => {
    updateAnchor(edgeKey, end, undefined);
    scheduleLayoutChange();
  };

  const updateEdge = (edgeKey: string, change: (points: Point[]) => Point[]) =>
    setEdgeWaypoints((current) => {
      const points = change(current[edgeKey] ?? []);
      const { [edgeKey]: _previous, ...others } = current;
      return points.length ? { ...others, [edgeKey]: points } : others;
    });

  const toDiagramPoint = (clientX: number, clientY: number): Point => {
    const bounds = containerRef.current?.getBoundingClientRect();
    const { x, y, scale } = viewportRef.current;
    return {
      x: (clientX - (bounds?.left ?? 0) - x) / scale,
      y: (clientY - (bounds?.top ?? 0) - y) / scale,
    };
  };

  const handleEdgeMouseDown = (event: React.MouseEvent, edgeKey: string) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    setSelectedEdge(edgeKey);
    setSelectedNoteId(null);
    selectTable(null);
  };

  const handleWaypointMouseDown = (event: React.MouseEvent, edgeKey: string, index: number) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    startDragging({
      mode: 'waypoint',
      index,
      edgeKey,
      moved: false,
      startX: event.clientX,
      startY: event.clientY,
      origin: edgeWaypointsRef.current[edgeKey][index],
    });
  };

  const addWaypoint = (edgeKey: string, point: Point) => {
    const controlPoints = geometryRef.current[edgeKey]?.controlPoints;
    if (!controlPoints) return;
    const insertAt = nearestSegmentIndex(controlPoints, point);
    updateEdge(edgeKey, (points) => [
      ...points.slice(0, insertAt),
      point,
      ...points.slice(insertAt),
    ]);
    scheduleLayoutChange();
  };

  const removeWaypoint = (edgeKey: string, index: number) => {
    updateEdge(edgeKey, (points) => points.filter((_point, pointIndex) => pointIndex !== index));
    scheduleLayoutChange();
  };

  const straightenEdge = (edgeKey: string) => {
    updateEdge(edgeKey, () => []);
    scheduleLayoutChange();
  };

  const restoreEdgeAnchors = (edgeKey: string) => {
    setEdgeAnchors(({ [edgeKey]: _removed, ...others }) => others);
    scheduleLayoutChange();
  };

  const openEdgeMenu = (event: React.MouseEvent, edgeKey: string) => {
    event.preventDefault();
    event.stopPropagation();
    setSelectedEdge(edgeKey);
    const point = toDiagramPoint(event.clientX, event.clientY);
    const item = relationsByKeyRef.current[edgeKey];
    const relationItems = item ? (edgeMenuItems?.(item.relation) ?? []) : [];
    setMenu({
      x: event.clientX,
      y: event.clientY,
      title: item ? `${item.source.title} → ${item.target.title}` : diagramTexts.line,
      items: [
        ...relationItems,
        ...(relationItems.length ? [{ separator: true }] : []),
        ...(item ? relationAppearanceItems(item.relation) : []),
        {
          label: diagramTexts.addPoint,
          icon: CirclePlus,
          onClick: () => addWaypoint(edgeKey, point),
        },
        { separator: true },
        {
          label: diagramTexts.straighten,
          icon: Eraser,
          disabled: !edgeWaypointsRef.current[edgeKey]?.length,
          onClick: () => straightenEdge(edgeKey),
        },
        {
          label: diagramTexts.restoreArrows,
          icon: Undo2,
          disabled: !edgeAnchorsRef.current[edgeKey],
          onClick: () => restoreEdgeAnchors(edgeKey),
        },
      ],
    });
  };

  const relationAppearanceItems = (relation: DiagramRelation): ContextMenuItem[] => {
    const items: ContextMenuItem[] = [];
    if (onRelationLabelChange) {
      items.push({
        icon: Tag,
        label: relation.label ? diagramTexts.relationLabel.hide : diagramTexts.relationLabel.show,
        onClick: () => onRelationLabelChange(relation, relation.label ? null : { x: 0, y: 0 }),
      });
    }
    if (onRelationColorChange) {
      items.push({
        icon: Palette,
        label: diagramTexts.relationColor.title,
        items: colorMenuItems({
          selected: relation.color,
          initialColor: palette.edge,
          texts: diagramTexts.relationColor,
          resetLabel: diagramTexts.relationColor.default,
          onChange: (color) => onRelationColorChangeRef.current?.(relation, color),
        }),
      });
    }
    return items.length ? [...items, { separator: true }] : [];
  };

  const openWaypointMenu = (event: React.MouseEvent, edgeKey: string, index: number) => {
    event.preventDefault();
    event.stopPropagation();
    setMenu({
      x: event.clientX,
      y: event.clientY,
      title: diagramTexts.linePoint,
      items: [
        {
          label: diagramTexts.removePoint,
          icon: CircleMinus,
          danger: true,
          onClick: () => removeWaypoint(edgeKey, index),
        },
      ],
    });
  };

  const openAnchorMenu = (event: React.MouseEvent, edgeKey: string, end: EdgeEnd) => {
    event.preventDefault();
    event.stopPropagation();
    setMenu({
      x: event.clientX,
      y: event.clientY,
      title: end === 'source' ? diagramTexts.lineStart : diagramTexts.arrow,
      items: [
        {
          label: diagramTexts.resetAnchor,
          icon: Undo2,
          disabled: !edgeAnchorsRef.current[edgeKey]?.[end],
          onClick: () => resetAnchor(edgeKey, end),
        },
      ],
    });
  };

  const openTableMenu = useCallback(
    (event: React.MouseEvent, node: DiagramNode) => {
      event.preventDefault();
      event.stopPropagation();
      if (linkingRef.current.linkSourceKey) {
        linkingRef.current.onLinkCancel?.();
        return;
      }
      const items = tableMenuItems?.(node) ?? [];
      if (!items.length) return;
      setSelectedKey(node.key);
      onSelectTable?.(node.key);
      setMenu({ x: event.clientX, y: event.clientY, title: node.title, items });
    },
    [tableMenuItems, onSelectTable]
  );

  const openCanvasMenu = (event: React.MouseEvent) => {
    if (linkSourceKey) {
      event.preventDefault();
      onLinkCancel?.();
      return;
    }
    if (!canvasMenuItems && !onNotesChange) return;
    event.preventDefault();
    const point = toDiagramPoint(event.clientX, event.clientY);
    const modelItems = canvasMenuItems?.(point) ?? [];
    const noteItems: ContextMenuItem[] = onNotesChange
      ? [{ icon: StickyNote, label: diagramTexts.notes.create, onClick: () => addNote(point) }]
      : [];
    const items = [
      ...modelItems,
      ...(modelItems.length && noteItems.length ? [{ separator: true }] : []),
      ...noteItems,
    ];
    if (items.length)
      setMenu({ x: event.clientX, y: event.clientY, title: canvasMenuTitle ?? '', items });
  };

  const commitNotes = (nextNotes: DiagramNote[]) => onNotesChangeRef.current?.(nextNotes);

  const replaceNote = (note: DiagramNote) =>
    commitNotes(notesRef.current.map((candidate) => (candidate.id === note.id ? note : candidate)));

  const removeNote = (noteId: string) => {
    commitNotes(notesRef.current.filter((note) => note.id !== noteId));
    setSelectedNoteId((current) => (current === noteId ? null : current));
    setEditingNoteId((current) => (current === noteId ? null : current));
  };

  const addNote = (center: Point) => {
    const note: DiagramNote = {
      id: createNoteId(),
      text: '',
      color: 'yellow',
      width: NOTE_WIDTH,
      height: NOTE_HEIGHT,
      x: Math.round(center.x - NOTE_WIDTH / 2),
      y: Math.round(center.y - NOTE_HEIGHT / 2),
    };
    commitNotes([...notesRef.current, note]);
    setSelectedNoteId(note.id);
    setEditingNoteId(note.id);
  };

  const addNoteAtCenter = () => {
    const bounds = containerRef.current?.getBoundingClientRect();
    if (!bounds) return;
    addNote(toDiagramPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2));
  };

  const commitNoteText = (note: DiagramNote, text: string) => {
    setEditingNoteId(null);
    if (text !== note.text) replaceNote({ ...note, text });
  };

  const handleNoteDragStart = (event: React.MouseEvent, note: DiagramNote, action: NoteDragAction) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    setSelectedNoteId(note.id);
    setSelectedEdge(null);
    selectTable(null);
    startDragging({
      mode: 'note',
      action,
      moved: false,
      origin: note,
      current: note,
      startX: event.clientX,
      startY: event.clientY,
    });
  };

  const openNoteMenu = (event: React.MouseEvent, note: DiagramNote) => {
    event.preventDefault();
    event.stopPropagation();
    setSelectedNoteId(note.id);
    setMenu({
      x: event.clientX,
      y: event.clientY,
      title: diagramTexts.notes.title,
      items: [
        { icon: Pencil, label: diagramTexts.notes.edit, onClick: () => setEditingNoteId(note.id) },
        {
          icon: RotateCcw,
          label: diagramTexts.notes.resetRotation,
          disabled: !(note.rotation),
          onClick: () => replaceNote({ ...note, rotation: 0 }),
        },
        {
          icon: Palette,
          label: diagramTexts.notes.color,
          items: noteColorOptions.map((color) => ({
            label: diagramTexts.notes.colors[color],
            disabled: note.color === color,
            onClick: () => replaceNote({ ...note, color }),
          })),
        },
        { separator: true },
        {
          icon: Trash2,
          danger: true,
          label: diagramTexts.notes.remove,
          onClick: () => removeNote(note.id),
        },
      ],
    });
  };

  const handleLabelMouseDown = (
    event: React.MouseEvent,
    edgeKey: string,
    offset: DiagramRelationLabelOffset,
    center: Point,
    action: 'move' | 'rotate' = 'move'
  ) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    setSelectedEdge(edgeKey);
    setSelectedNoteId(null);
    startDragging({
      mode: 'label',
      action,
      edgeKey,
      center,
      moved: false,
      origin: offset,
      current: offset,
      startX: event.clientX,
      startY: event.clientY,
    });
  };

  const openLabelMenu = (event: React.MouseEvent, relation: DiagramRelation) => {
    event.preventDefault();
    event.stopPropagation();
    setMenu({
      x: event.clientX,
      y: event.clientY,
      title: relation.name,
      items: [
        {
          icon: Undo2,
          label: diagramTexts.relationLabel.resetPosition,
          disabled: !relation.label?.x && !relation.label?.y,
          onClick: () =>
            onRelationLabelChange?.(relation, {
              x: 0,
              y: 0,
              rotation: relation.label?.rotation,
            }),
        },
        {
          icon: RotateCcw,
          label: diagramTexts.relationLabel.resetRotation,
          disabled: !(relation.label?.rotation),
          onClick: () =>
            relation.label &&
            onRelationLabelChange?.(relation, { ...relation.label, rotation: 0 }),
        },
        { separator: true },
        {
          icon: Trash2,
          danger: true,
          label: diagramTexts.relationLabel.remove,
          onClick: () => onRelationLabelChange?.(relation, null),
        },
      ],
    });
  };

  useEffect(() => {
    if (!selectedNoteId || editingNoteId) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key !== 'Delete' || isTypingTarget(event.target)) return;
      event.preventDefault();
      onNotesChangeRef.current?.(notesRef.current.filter((note) => note.id !== selectedNoteId));
      setSelectedNoteId(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [selectedNoteId, editingNoteId]);

  useEffect(() => {
    if (!selectedEdge || !onEdgeDelete) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key !== 'Delete' || isTypingTarget(event.target)) return;
      const item = relationsByKeyRef.current[selectedEdge];
      if (!item) return;
      event.preventDefault();
      setSelectedEdge(null);
      onEdgeDelete(item.relation);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [selectedEdge, onEdgeDelete]);

  const toggleKeysOnly = () => {
    setKeysOnly((current) => !current);
    scheduleLayoutChange();
  };

  const contentBounds = useCallback(() => {
    const boxes = [
      ...Object.keys(nodes)
        .filter((key) => positions[key])
        .map((key) => ({ ...positions[key], width: nodes[key].width, height: nodes[key].height })),
      ...notes,
    ];
    if (!boxes.length) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const { x, y, width, height } of boxes) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x + width);
      maxY = Math.max(maxY, y + height);
    }
    return { minX, minY, width: maxX - minX, height: maxY - minY };
  }, [nodes, positions, notes]);

  const fitView = useCallback(() => {
    const container = containerRef.current;
    const bounds = contentBounds();
    if (!container || !bounds || !container.clientWidth || !container.clientHeight) return false;
    const scale = clampScale(
      Math.min(
        (container.clientWidth - FIT_PADDING * 2) / bounds.width,
        (container.clientHeight - FIT_PADDING * 2) / bounds.height,
        1
      )
    );
    setViewport({
      scale,
      x: (container.clientWidth - bounds.width * scale) / 2 - bounds.minX * scale,
      y: (container.clientHeight - bounds.height * scale) / 2 - bounds.minY * scale,
    });
    return true;
  }, [contentBounds]);

  useEffect(() => {
    if (pendingFitRef.current && fitView()) pendingFitRef.current = false;
  }, [positions, fitView]);

  useEffect(() => {
    const container = canvasElement;
    if (!container) return;
    const observer = new ResizeObserver(() => {
      if (pendingFitRef.current && fitView()) pendingFitRef.current = false;
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [fitView, canvasElement]);

  const zoomAt = useCallback((factor: number, clientX?: number, clientY?: number) => {
    const container = containerRef.current;
    if (!container) return;
    const bounds = container.getBoundingClientRect();
    const pointX = (clientX ?? bounds.left + bounds.width / 2) - bounds.left;
    const pointY = (clientY ?? bounds.top + bounds.height / 2) - bounds.top;
    setViewport((current) => {
      const scale = clampScale(current.scale * factor);
      const ratio = scale / current.scale;
      return {
        scale,
        x: pointX - (pointX - current.x) * ratio,
        y: pointY - (pointY - current.y) * ratio,
      };
    });
  }, []);

  useEffect(() => {
    const container = canvasElement;
    if (!container) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        zoomAt(Math.exp(-event.deltaY * 0.0015), event.clientX, event.clientY);
        return;
      }
      const lineScale = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
      const horizontal = event.shiftKey ? event.deltaY || event.deltaX : event.deltaX;
      const vertical = event.shiftKey ? 0 : event.deltaY;
      setViewport((current) => ({
        ...current,
        x: current.x - horizontal * lineScale,
        y: current.y - vertical * lineScale,
      }));
    };
    container.addEventListener('wheel', handleWheel, { passive: false });
    return () => container.removeEventListener('wheel', handleWheel);
  }, [zoomAt, canvasElement]);

  const startDragging = (state: DragState) => {
    dragRef.current = state;
    const handleMove = (event: MouseEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const deltaX = event.clientX - drag.startX;
      const deltaY = event.clientY - drag.startY;
      const beyondThreshold = Math.abs(deltaX) + Math.abs(deltaY) > DRAG_THRESHOLD;
      if (drag.mode === 'pan') {
        setViewport((current) => ({
          ...current,
          x: drag.origin.x + deltaX,
          y: drag.origin.y + deltaY,
        }));
        return;
      }
      if (drag.mode === 'anchor') {
        if (!drag.moved && !beyondThreshold) return;
        drag.moved = true;
        const item = relationsByKeyRef.current[drag.edgeKey];
        const node = drag.end === 'source' ? item?.source : item?.target;
        const position = node && positionsRef.current[node.key];
        if (!item || !node || !position) return;
        const column =
          drag.end === 'source' ? item.relation.sourceColumns[0] : item.relation.targetColumns[0];
        const pointer = toDiagramPoint(event.clientX, event.clientY);
        updateAnchor(
          drag.edgeKey,
          drag.end,
          anchorFromPointer(node, position, pointer, column, viewportRef.current.scale)
        );
        return;
      }
      if (drag.mode === 'note') {
        if (!drag.moved && !beyondThreshold) return;
        drag.moved = true;
        if (drag.action === 'rotate') {
          const pointer = toDiagramPoint(event.clientX, event.clientY);
          const centerX = drag.origin.x + drag.origin.width / 2;
          const centerY = drag.origin.y + drag.origin.height / 2;
          const rawDegrees = (Math.atan2(pointer.y - centerY, pointer.x - centerX) * 180) / Math.PI + 90;
          const normalized = ((rawDegrees % 360) + 360) % 360;
          const snapped = event.shiftKey ? Math.round(normalized / 15) * 15 : Math.round(normalized);
          drag.current = { ...drag.origin, rotation: snapped % 360 };
        } else if (drag.action === 'resize') {
          const { scale } = viewportRef.current;
          const radians = ((drag.origin.rotation ?? 0) * Math.PI) / 180;
          const cos = Math.cos(radians);
          const sin = Math.sin(radians);
          const dx = deltaX / scale;
          const dy = deltaY / scale;
          const localDeltaX = cos * dx + sin * dy;
          const localDeltaY = -sin * dx + cos * dy;
          drag.current = {
            ...drag.origin,
            width: Math.round(Math.max(NOTE_MIN_WIDTH, drag.origin.width + localDeltaX)),
            height: Math.round(Math.max(NOTE_MIN_HEIGHT, drag.origin.height + localDeltaY)),
          };
        } else {
          const { scale } = viewportRef.current;
          drag.current = {
            ...drag.origin,
            x: Math.round(drag.origin.x + deltaX / scale),
            y: Math.round(drag.origin.y + deltaY / scale),
          };
        }
        setNoteDraft(drag.current);
        return;
      }
      if (drag.mode === 'label') {
        if (!drag.moved && !beyondThreshold) return;
        drag.moved = true;
        if (drag.action === 'rotate') {
          const pointer = toDiagramPoint(event.clientX, event.clientY);
          const rawDegrees =
            (Math.atan2(pointer.y - drag.center.y, pointer.x - drag.center.x) * 180) / Math.PI + 90;
          const normalized = ((rawDegrees % 360) + 360) % 360;
          const snapped = event.shiftKey ? Math.round(normalized / 15) * 15 : Math.round(normalized);
          drag.current = { ...drag.origin, rotation: snapped % 360 };
        } else {
          const { scale } = viewportRef.current;
          drag.current = {
            ...drag.origin,
            x: Math.round(drag.origin.x + deltaX / scale),
            y: Math.round(drag.origin.y + deltaY / scale),
          };
        }
        setLabelDraft({ key: drag.edgeKey, offset: drag.current });
        return;
      }
      if (drag.mode === 'waypoint') {
        if (!drag.moved && !beyondThreshold) return;
        drag.moved = true;
        const { scale } = viewportRef.current;
        const point = { x: drag.origin.x + deltaX / scale, y: drag.origin.y + deltaY / scale };
        const controlPoints = geometryRef.current[drag.edgeKey]?.controlPoints ?? [];
        const neighbors = [controlPoints[drag.index], controlPoints[drag.index + 2]].filter(
          Boolean
        );
        const snapped = snapToNeighbors(point, neighbors, scale);
        updateEdge(drag.edgeKey, (points) =>
          points.map((existing, index) => (index === drag.index ? snapped : existing))
        );
        return;
      }
      if (!drag.moved && beyondThreshold) {
        drag.moved = true;
        setDraggingKey(drag.key);
      }
      const { scale } = viewportRef.current;
      const moveX = deltaX / scale;
      const moveY = deltaY / scale;
      setPositions((previous) => ({
        ...previous,
        [drag.key]: { x: drag.origin.x + moveX, y: drag.origin.y + moveY },
      }));
      if (!drag.followers.length) return;
      setEdgeWaypoints((current) => {
        const next = { ...current };
        for (const follower of drag.followers) {
          next[follower.edgeKey] = follower.origin.map((point, index) => ({
            x: point.x + moveX * follower.weights[index],
            y: point.y + moveY * follower.weights[index],
          }));
        }
        return next;
      });
    };
    const handleUp = () => {
      const drag = dragRef.current;
      if (drag?.mode === 'note' && drag.moved) {
        const moved = drag.current;
        onNotesChangeRef.current?.(
          notesRef.current.map((note) => (note.id === moved.id ? moved : note))
        );
        setNoteDraft(null);
      } else if (drag?.mode === 'label' && drag.moved) {
        const relation = relationsByKeyRef.current[drag.edgeKey]?.relation;
        if (relation) onRelationLabelChangeRef.current?.(relation, drag.current);
        setLabelDraft(null);
      } else if (drag && drag.mode !== 'pan' && drag.moved) scheduleLayoutChangeRef.current();
      setDraggingKey(null);
      dragRef.current = null;
      document.body.style.cursor = '';
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
    document.body.style.cursor =
      state.mode === 'pan'
        ? 'grabbing'
        : state.mode === 'waypoint'
          ? 'crosshair'
          : state.mode === 'note' && state.action === 'resize'
            ? 'nwse-resize'
            : (state.mode === 'note' || state.mode === 'label') && state.action === 'rotate'
              ? 'grabbing'
              : 'move';
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
  };

  const onSelectTableRef = useRef(onSelectTable);
  onSelectTableRef.current = onSelectTable;

  const handleNodeDragStart = useCallback((event: React.MouseEvent, key: string) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    const linking = linkingRef.current;
    if (linking.linkSourceKey) {
      const targetNode = nodesRef.current[key];
      if (targetNode) linking.onLinkTarget?.(targetNode);
      return;
    }
    setSelectedKey(key);
    setSelectedEdge(null);
    onSelectTableRef.current?.(key);
    const origin = positionsRef.current[key];
    const followers: EdgeFollower[] = Object.values(relationsByKeyRef.current)
      .filter(
        (item) =>
          (item.source.key === key || item.target.key === key) &&
          edgeWaypointsRef.current[item.key]?.length
      )
      .map((item) => {
        const movedEnd =
          item.source.key === item.target.key
            ? 'both'
            : item.source.key === key
              ? 'source'
              : 'target';
        const controlPoints = geometryRef.current[item.key]?.controlPoints ?? [];
        return {
          edgeKey: item.key,
          origin: edgeWaypointsRef.current[item.key],
          weights: followWeights(controlPoints, movedEnd),
        };
      })
      .filter((follower) => follower.weights.length === follower.origin.length);
    startDragging({
      mode: 'node',
      key,
      origin,
      followers,
      moved: false,
      startX: event.clientX,
      startY: event.clientY,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openTable = useCallback((node: DiagramNode) => onOpenTable?.(node), [onOpenTable]);

  const centerOn = (key: string) => {
    const container = containerRef.current;
    const position = positions[key];
    if (!container || !position) return;
    const node = nodes[key];
    const scale = Math.max(viewport.scale, 0.8);
    selectTable(key);
    setViewport({
      scale,
      x: container.clientWidth / 2 - (position.x + node.width / 2) * scale,
      y: container.clientHeight / 2 - (position.y + node.height / 2) * scale,
    });
  };

  const findTable = () => {
    const query = search.trim().toLowerCase();
    if (!query) return;
    const match =
      Object.keys(nodes).find((key) => nodes[key].table.name.toLowerCase() === query) ??
      Object.keys(nodes).find((key) => key.toLowerCase().includes(query));
    if (match) centerOn(match);
    else toast(formatMessage(diagramTexts.noTableMatch, { search: search.trim() }));
  };

  const exportSvg = () => {
    const svg = svgRef.current;
    const bounds = contentBounds();
    if (!svg || !bounds) return;
    const width = Math.ceil(bounds.width + EXPORT_PADDING * 2);
    const height = Math.ceil(bounds.height + EXPORT_PADDING * 2);
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(width));
    clone.setAttribute('height', String(height));
    clone.setAttribute('viewBox', `0 0 ${width} ${height}`);
    clone.removeAttribute('class');
    clone.querySelector('[data-background]')?.setAttribute('fill', palette.canvas);
    clone
      .querySelector('[data-viewport]')
      ?.setAttribute(
        'transform',
        `translate(${EXPORT_PADDING - bounds.minX} ${EXPORT_PADDING - bounds.minY})`
      );
    clone.querySelectorAll('[opacity]').forEach((element) => element.removeAttribute('opacity'));
    clone.querySelectorAll('[data-export-ignore]').forEach((element) => element.remove());
    clone.querySelectorAll('[data-edge-path]').forEach((element) => {
      element.setAttribute('stroke', element.getAttribute('data-stroke') ?? palette.edge);
      element.setAttribute('stroke-width', '1.4');
      element.setAttribute('marker-start', `url(#${element.getAttribute('data-marker-start')})`);
      element.setAttribute('marker-end', `url(#${element.getAttribute('data-marker-end')})`);
    });
    onExportSvg(new XMLSerializer().serializeToString(clone));
  };

  const geometries = useMemo(() => {
    const computed: Record<string, EdgeGeometry> = {};
    for (const { key, relation, source, target } of relations) {
      const sourcePosition = positions[source.key];
      const targetPosition = positions[target.key];
      if (!sourcePosition || !targetPosition) continue;
      computed[key] = edgeGeometry({
        source,
        target,
        sourcePosition,
        targetPosition,
        style: lineStyle,
        waypoints: edgeWaypoints[key] ?? [],
        anchors: edgeAnchors[key],
        sourceColumn: relation.sourceColumns[0],
        targetColumn: relation.targetColumns[0],
      });
    }
    return computed;
  }, [relations, positions, edgeWaypoints, edgeAnchors, lineStyle]);
  geometryRef.current = geometries;

  const labelMidpoints = useMemo(() => {
    const midpoints: Record<string, Point> = {};
    for (const { key, relation } of relations) {
      if (relation.label && geometries[key]) midpoints[key] = edgeMidpoint(geometries[key]);
    }
    return midpoints;
  }, [relations, geometries]);

  const customEdgeColors = useMemo(
    () => [
      ...new Set(
        relations
          .map(({ relation }) => relation.color)
          .filter((color): color is string => Boolean(color))
      ),
    ],
    [relations]
  );

  const displayedNotes = noteDraft
    ? notes.map((note) => (note.id === noteDraft.id ? noteDraft : note))
    : notes;

  const highlighted = useMemo(() => {
    const focusKey = draggingKey;
    if (!focusKey) return null;
    const keys = new Set([focusKey]);
    for (const { source, target } of relations) {
      if (source.key === focusKey) keys.add(target.key);
      if (target.key === focusKey) keys.add(source.key);
    }
    return { focusKey, keys };
  }, [draggingKey, relations]);

  const linkPreview = useMemo(() => {
    if (!linkSourceKey) return null;
    const sourceNode = nodes[linkSourceKey];
    const sourcePosition = positions[linkSourceKey];
    if (!sourceNode || !sourcePosition) return null;
    const hoveredKey = linkPointer
      ? Object.keys(nodes).find((key) => {
          const position = positions[key];
          const node = nodes[key];
          return (
            position &&
            linkPointer.x >= position.x &&
            linkPointer.x <= position.x + node.width &&
            linkPointer.y >= position.y &&
            linkPointer.y <= position.y + node.height
          );
        })
      : undefined;
    const hovered = hoveredKey
      ? {
          ...positions[hoveredKey],
          width: nodes[hoveredKey].width,
          height: nodes[hoveredKey].height,
        }
      : null;
    const source = {
      x: sourcePosition.x + sourceNode.width / 2,
      y: sourcePosition.y + sourceNode.height / 2,
    };
    const target = hovered
      ? { x: hovered.x + hovered.width / 2, y: hovered.y + hovered.height / 2 }
      : (linkPointer ?? source);
    return { source, target, hovered };
  }, [linkSourceKey, linkPointer, nodes, positions]);

  const toolButton =
    'h-8 flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-semibold text-gray-600 dark:text-zinc-300 hover:bg-gray-100 dark:hover:bg-white/10 transition-colors disabled:opacity-40';

  const tableCount = diagram.tables.length;

  return (
    <div className="h-full flex flex-col">
      <div className="flex flex-wrap items-center gap-1 px-3 py-2 border-b border-gray-200 dark:border-white/5 bg-gray-50/80 dark:bg-zinc-950/40 flex-shrink-0">
        <span className="px-2 text-xs text-gray-500 dark:text-zinc-400">
          {formatMessage(tableCount === 1 ? diagramTexts.tablesOne : diagramTexts.tablesOther, {
            count: tableCount,
          })}{' '}
          ·{' '}
          {formatMessage(
            relations.length === 1 ? diagramTexts.relationsOne : diagramTexts.relationsOther,
            { count: relations.length }
          )}
        </span>
        {toolbarStart}
        <div className="relative ml-2">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => event.key === 'Enter' && findTable()}
            placeholder={diagramTexts.searchPlaceholder}
            className={`h-8 w-48 pl-8 pr-2 rounded-lg text-xs outline-none border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 text-gray-800 dark:text-zinc-200 placeholder:text-gray-400 ${accentStyle.focusBorder}`}
          />
        </div>
        <button
          onClick={toggleKeysOnly}
          title={diagramTexts.keysOnlyHint}
          className={`${toolButton} ${keysOnly ? accentStyle.toggleActive : ''}`}
        >
          <KeyRound className="w-3.5 h-3.5" /> {diagramTexts.keysOnly}
        </button>
        <div className="flex items-center gap-0.5 ml-1 p-0.5 rounded-lg bg-gray-100 dark:bg-white/5">
          {lineStyleOptions.map(({ style, icon: Icon }) => (
            <button
              key={style}
              title={diagramTexts.lineStyles[style]}
              onClick={() => changeLineStyle(style)}
              className={`h-7 w-8 flex items-center justify-center rounded-md transition-colors ${
                lineStyle === style
                  ? `bg-white dark:bg-zinc-800 shadow-sm ${accentStyle.segmentActive}`
                  : 'text-gray-500 hover:text-gray-800 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
            </button>
          ))}
        </div>
        {onNotesChange && (
          <button
            onClick={addNoteAtCenter}
            title={diagramTexts.notes.addHint}
            className={toolButton}
          >
            <StickyNote className="w-3.5 h-3.5" /> {diagramTexts.notes.add}
          </button>
        )}
        <button
          onClick={restoreAllEdges}
          disabled={!Object.keys(edgeWaypoints).length && !Object.keys(edgeAnchors).length}
          title={diagramTexts.restoreLinesHint}
          className={toolButton}
        >
          <Eraser className="w-3.5 h-3.5" /> {diagramTexts.restoreLines}
        </button>
        <div className="ml-auto flex items-center gap-1">
          <button
            onClick={reorganize}
            disabled={!tableCount}
            className={toolButton}
            title={diagramTexts.reorganizeHint}
          >
            <Wand2 className="w-3.5 h-3.5" /> {diagramTexts.reorganize}
          </button>
          <button
            onClick={() => zoomAt(1 / 1.2)}
            className={toolButton}
            title={diagramTexts.zoomOut}
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <span className="w-12 text-center text-xs tabular-nums text-gray-500 dark:text-zinc-400">
            {Math.round(viewport.scale * 100)}%
          </span>
          <button onClick={() => zoomAt(1.2)} className={toolButton} title={diagramTexts.zoomIn}>
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button onClick={fitView} className={toolButton} title={diagramTexts.fitHint}>
            <Maximize className="w-3.5 h-3.5" /> {diagramTexts.fit}
          </button>
          <button
            onClick={exportSvg}
            disabled={!tableCount}
            className={toolButton}
            title={diagramTexts.exportSvg}
          >
            <Download className="w-3.5 h-3.5" /> SVG
          </button>
          {toolbarEnd}
        </div>
      </div>

      <div ref={attachCanvas} className="flex-1 min-h-0 relative overflow-hidden select-none">
        <svg
          ref={svgRef}
          className="w-full h-full"
          onMouseMove={(event) => {
            if (linkSourceKey) setLinkPointer(toDiagramPoint(event.clientX, event.clientY));
          }}
          onMouseDown={(event) => {
            if (event.button !== 0) return;
            if (linkSourceKey) {
              onLinkCancel?.();
              return;
            }
            selectTable(null);
            setSelectedEdge(null);
            setSelectedNoteId(null);
            startDragging({
              mode: 'pan',
              startX: event.clientX,
              startY: event.clientY,
              origin: { x: viewport.x, y: viewport.y },
            });
          }}
          onContextMenu={openCanvasMenu}
          onDoubleClick={(event) =>
            onCanvasDoubleClick?.(toDiagramPoint(event.clientX, event.clientY))
          }
          style={{ cursor: linkSourceKey ? 'crosshair' : 'grab' }}
        >
          <defs>
            <pattern
              id={patternId}
              width={24 * viewport.scale}
              height={24 * viewport.scale}
              patternUnits="userSpaceOnUse"
              x={viewport.x}
              y={viewport.y}
            >
              <circle cx={1} cy={1} r={1} fill={palette.dot} />
            </pattern>
            {RELATION_END_KINDS.flatMap((kind) =>
              [false, true].map((active) => (
                <marker
                  key={markerOf(kind, active)}
                  id={markerOf(kind, active)}
                  viewBox={`0 0 ${GLYPH_WIDTH} ${GLYPH_HEIGHT}`}
                  refX={GLYPH_WIDTH}
                  refY={GLYPH_HEIGHT / 2}
                  markerWidth={GLYPH_WIDTH}
                  markerHeight={GLYPH_HEIGHT}
                  markerUnits="userSpaceOnUse"
                  orient="auto-start-reverse"
                  overflow="visible"
                >
                  <CardinalityGlyph
                    kind={kind}
                    color={active ? palette.accent : palette.edge}
                    background={palette.canvas}
                  />
                </marker>
              ))
            )}
            {customEdgeColors.flatMap((color) =>
              RELATION_END_KINDS.map((kind) => (
                <marker
                  key={markerOf(kind, false, color)}
                  id={markerOf(kind, false, color)}
                  viewBox={`0 0 ${GLYPH_WIDTH} ${GLYPH_HEIGHT}`}
                  refX={GLYPH_WIDTH}
                  refY={GLYPH_HEIGHT / 2}
                  markerWidth={GLYPH_WIDTH}
                  markerHeight={GLYPH_HEIGHT}
                  markerUnits="userSpaceOnUse"
                  orient="auto-start-reverse"
                  overflow="visible"
                >
                  <CardinalityGlyph kind={kind} color={color} background={palette.canvas} />
                </marker>
              ))
            )}
          </defs>
          <rect data-background width="100%" height="100%" fill={`url(#${patternId})`} />

          <g
            data-viewport
            transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.scale})`}
          >
            {relations.map(({ key, relation, source, target, cardinality }) => {
              const geometry = geometries[key];
              if (!geometry) return null;
              const selected = selectedEdge === key;
              const related = Boolean(
                highlighted &&
                  (source.key === highlighted.focusKey || target.key === highlighted.focusKey)
              );
              const active = selected || related;
              return (
                <g key={key}>
                  <path
                    data-edge-path
                    d={geometry.path}
                    fill="none"
                    data-stroke={relation.color || palette.edge}
                    stroke={active ? palette.accent : relation.color || palette.edge}
                    strokeWidth={selected ? 2.5 : related ? 2.25 : 1.4}
                    opacity={highlighted && !active ? 0.15 : active ? 1 : 0.7}
                    data-marker-start={markerOf(cardinality.source, false, relation.color)}
                    data-marker-end={markerOf(cardinality.target, false, relation.color)}
                    markerStart={`url(#${markerOf(cardinality.source, active, relation.color)})`}
                    markerEnd={`url(#${markerOf(cardinality.target, active, relation.color)})`}
                  />
                  <path
                    data-export-ignore
                    d={geometry.path}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={14 / viewport.scale}
                    style={{ cursor: 'pointer' }}
                    onMouseDown={(event) => handleEdgeMouseDown(event, key)}
                    onContextMenu={(event) => openEdgeMenu(event, key)}
                    onDoubleClick={(event) => {
                      event.stopPropagation();
                      onEdgeDoubleClick?.(relation);
                    }}
                  >
                    <title>
                      {[
                        `${relation.name} · ${cardinalityLabel(cardinality)}`,
                        `${source.title} (${relation.sourceColumns.join(', ')}): ${diagramTexts.cardinality[cardinality.source]}`,
                        `${target.title} (${relation.targetColumns.join(', ')}): ${diagramTexts.cardinality[cardinality.target]}`,
                        diagramTexts.edgeHint,
                      ].join('\n')}
                    </title>
                  </path>
                </g>
              );
            })}

            {Object.values(nodes).map((node) =>
              positions[node.key] ? (
                <DiagramTableNode
                  key={node.key}
                  node={node}
                  palette={palette}
                  position={positions[node.key]}
                  selected={selectedKey === node.key}
                  dimmed={Boolean(highlighted && !highlighted.keys.has(node.key))}
                  onOpen={openTable}
                  onContextMenu={openTableMenu}
                  onDragStart={handleNodeDragStart}
                />
              ) : null
            )}

            {relations.map(({ key, relation, source, target }) => {
              const midpoint = labelMidpoints[key];
              if (!relation.label || !midpoint) return null;
              const offset = labelDraft?.key === key ? labelDraft.offset : relation.label;
              const related = Boolean(
                highlighted &&
                  (source.key === highlighted.focusKey || target.key === highlighted.focusKey)
              );
              const center = { x: midpoint.x + offset.x, y: midpoint.y + offset.y };
              return (
                <DiagramRelationLabel
                  key={`label:${key}`}
                  text={relation.name}
                  scale={viewport.scale}
                  accent={palette.accent}
                  colors={{
                    fill: palette.labelFill,
                    text: palette.labelText,
                    border: relation.color || palette.labelBorder,
                  }}
                  rotation={offset.rotation}
                  hint={diagramTexts.relationLabel.hint}
                  rotateHint={diagramTexts.relationLabel.rotateHint}
                  selected={selectedEdge === key}
                  active={selectedEdge === key || related}
                  dimmed={Boolean(highlighted && !related)}
                  position={center}
                  onDoubleClick={() => onEdgeDoubleClick?.(relation)}
                  onContextMenu={(event) => openLabelMenu(event, relation)}
                  onMouseDown={(event) => handleLabelMouseDown(event, key, offset, center, 'move')}
                  onRotateMouseDown={(event) =>
                    handleLabelMouseDown(event, key, offset, center, 'rotate')
                  }
                />
              );
            })}

            {displayedNotes.map((note) => (
              <DiagramNoteItem
                key={note.id}
                note={note}
                scale={viewport.scale}
                accent={palette.accent}
                hint={diagramTexts.notes.hint}
                editing={editingNoteId === note.id}
                selected={selectedNoteId === note.id}
                resizeHint={diagramTexts.notes.resizeHint}
                rotateHint={diagramTexts.notes.rotateHint}
                placeholder={diagramTexts.notes.placeholder}
                onCommit={commitNoteText}
                onContextMenu={openNoteMenu}
                onDragStart={handleNoteDragStart}
                onCancelEdit={() => setEditingNoteId(null)}
                onOpen={(openedNote) => {
                  setSelectedNoteId(openedNote.id);
                  setEditingNoteId(openedNote.id);
                }}
              />
            ))}

            {linkSourceKey &&
              linkPreview &&
              (() => {
                const { source, target, hovered } = linkPreview;
                return (
                  <g data-export-ignore pointerEvents="none">
                    {hovered && (
                      <rect
                        x={hovered.x - 4}
                        y={hovered.y - 4}
                        width={hovered.width + 8}
                        height={hovered.height + 8}
                        rx={10}
                        fill="none"
                        stroke={palette.accent}
                        strokeWidth={2 / viewport.scale}
                        strokeDasharray={`${6 / viewport.scale} ${4 / viewport.scale}`}
                      />
                    )}
                    <line
                      x1={source.x}
                      y1={source.y}
                      x2={target.x}
                      y2={target.y}
                      stroke={palette.accent}
                      strokeWidth={2 / viewport.scale}
                      strokeDasharray={`${8 / viewport.scale} ${5 / viewport.scale}`}
                    />
                    <circle
                      cx={source.x}
                      cy={source.y}
                      r={4 / viewport.scale}
                      fill={palette.accent}
                    />
                    <circle
                      cx={target.x}
                      cy={target.y}
                      r={4 / viewport.scale}
                      fill={palette.accent}
                    />
                  </g>
                );
              })()}

            {selectedEdge &&
              (edgeWaypoints[selectedEdge] ?? []).map((point, index) => (
                <circle
                  data-export-ignore
                  key={`${selectedEdge}:${index}`}
                  cx={point.x}
                  cy={point.y}
                  r={5.5 / viewport.scale}
                  fill={palette.accent}
                  stroke={palette.node}
                  strokeWidth={2 / viewport.scale}
                  style={{ cursor: 'move' }}
                  onMouseDown={(event) => handleWaypointMouseDown(event, selectedEdge, index)}
                  onContextMenu={(event) => openWaypointMenu(event, selectedEdge, index)}
                >
                  <title>{diagramTexts.pointHint}</title>
                </circle>
              ))}

            {selectedEdge &&
              geometries[selectedEdge] &&
              (['source', 'target'] as EdgeEnd[]).map((end) => {
                const controlPoints = geometries[selectedEdge].controlPoints;
                const point =
                  end === 'source' ? controlPoints[0] : controlPoints[controlPoints.length - 1];
                const size = 10 / viewport.scale;
                const custom = Boolean(edgeAnchors[selectedEdge]?.[end]);
                return (
                  <rect
                    data-export-ignore
                    key={`${selectedEdge}:${end}`}
                    x={point.x - size / 2}
                    y={point.y - size / 2}
                    width={size}
                    height={size}
                    rx={2 / viewport.scale}
                    fill={custom ? palette.accent : palette.node}
                    stroke={palette.accent}
                    strokeWidth={2 / viewport.scale}
                    style={{ cursor: 'move' }}
                    onMouseDown={(event) => handleAnchorMouseDown(event, selectedEdge, end)}
                    onContextMenu={(event) => openAnchorMenu(event, selectedEdge, end)}
                  >
                    <title>
                      {`${end === 'source' ? diagramTexts.sourceAnchorHint : diagramTexts.targetAnchorHint}${custom ? diagramTexts.customAnchorSuffix : ''}`}
                    </title>
                  </rect>
                );
              })}
          </g>
        </svg>
        {tableCount === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-8 text-center text-sm text-gray-400 dark:text-zinc-500">
            {emptyText}
          </div>
        )}
        {menu && (
          <AccentContextMenu
            x={menu.x}
            y={menu.y}
            accent={accent}
            title={menu.title}
            items={menu.items}
            onClose={() => setMenu(null)}
          />
        )}
        <p className="pointer-events-none absolute bottom-3 left-3 text-[11px] text-gray-400 dark:text-zinc-500">
          {linkSourceKey && linkHint
            ? linkHint
            : selectedEdge
              ? diagramTexts.selectedEdgeHelp
              : helpText}
        </p>
        {tableCount > 0 && (
          <div className="pointer-events-none absolute bottom-3 right-3 flex items-center gap-3 rounded-lg border border-gray-200 dark:border-white/10 bg-white/90 dark:bg-zinc-900/90 px-3 py-1.5 text-[11px] text-gray-500 dark:text-zinc-400">
            {diagramBadges.map((badge) => (
              <span key={badge} className="flex items-center gap-1.5">
                <span
                  style={{
                    backgroundColor: palette.badges[badge].fill,
                    color: palette.badges[badge].text,
                  }}
                  className="w-5 h-3.5 rounded-[3px] text-[9px] font-bold flex items-center justify-center"
                >
                  {badge}
                </span>
                {diagramTexts.badges[badge]}
              </span>
            ))}
            <span className="h-3.5 w-px bg-gray-200 dark:bg-white/10" />
            {RELATION_END_KINDS.map((kind) => (
              <span key={kind} className="flex items-center gap-1">
                <svg
                  width={GLYPH_WIDTH + 6}
                  height={GLYPH_HEIGHT}
                  viewBox={`-6 0 ${GLYPH_WIDTH + 6} ${GLYPH_HEIGHT}`}
                >
                  <line
                    x1={-6}
                    y1={GLYPH_HEIGHT / 2}
                    x2={GLYPH_WIDTH}
                    y2={GLYPH_HEIGHT / 2}
                    stroke={palette.edge}
                    strokeWidth={1.4}
                  />
                  <CardinalityGlyph kind={kind} color={palette.edge} background={palette.node} />
                </svg>
                {diagramTexts.cardinality[kind]}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default DiagramCanvas;

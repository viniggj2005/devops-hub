export interface DiagramColumn {
  name: string;
  notNull: boolean;
  isUnique: boolean;
  dataType: string;
  isPrimaryKey: boolean;
  isForeignKey: boolean;
}

export interface DiagramTable {
  name: string;
  kind: string;
  schema: string;
  comment: string | null;
  columns: DiagramColumn[];
}

export interface DiagramRelationLabel extends DiagramPoint {
  rotation?: number;
}

export interface DiagramRelation {
  name: string;
  color?: string | null;
  label?: DiagramRelationLabel | null;
  sourceTable: string;
  targetTable: string;
  sourceSchema: string;
  targetSchema: string;
  sourceColumns: string[];
  targetColumns: string[];
}

export type DiagramLineStyle = 'curved' | 'straight' | 'orthogonal';

export type DiagramNoteColor = 'gray' | 'blue' | 'pink' | 'green' | 'yellow';

export interface DiagramNote {
  x: number;
  y: number;
  id: string;
  text: string;
  width: number;
  height: number;
  rotation?: number;
  color: DiagramNoteColor;
}

export interface DiagramPoint {
  x: number;
  y: number;
}

export type DiagramAnchorSide = 'left' | 'right' | 'top' | 'bottom';

export interface DiagramEdgeAnchor {
  side: DiagramAnchorSide;
  offset: number | null;
}

export interface DiagramEdgeAnchors {
  source?: DiagramEdgeAnchor;
  target?: DiagramEdgeAnchor;
}

export interface SavedDiagramLayout {
  keysOnly: boolean;
  lineStyle: DiagramLineStyle;
  edges: Record<string, DiagramPoint[]>;
  positions: Record<string, DiagramPoint>;
  anchors: Record<string, DiagramEdgeAnchors>;
}

export interface DatabaseDiagram {
  truncated: boolean;
  tables: DiagramTable[];
  relations: DiagramRelation[];
}

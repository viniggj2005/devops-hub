import type { Dictionary } from '../features/i18n/Languages';
import type {
  DiagramNote,
  DiagramPoint,
  DiagramLineStyle,
  DiagramEdgeAnchors,
  DiagramRelationLabel,
} from './DiagramInterfaces';

export type LynxView = 'home' | 'workspace';

export type LynxDialect = 'mysql' | 'oracle' | 'postgres';

export type ModelExportFormat = 'sql' | 'dbm' | 'lynx' | 'html';

export type DataDictionaryLabels = Dictionary['lynxmodeler']['dataDictionary'] & {
  language: string;
  dialectName: string;
};

export type IssueSeverity = 'error' | 'warning';

export type DataTypeLength = 'none' | 'optional' | 'required';

export type UserTypeKind = 'enum' | 'domain' | 'composite';

export type RuleEvent = 'INSERT' | 'UPDATE' | 'DELETE';

export type TriggerForEach = 'ROW' | 'STATEMENT';

export type TriggerTiming = 'AFTER' | 'BEFORE' | 'INSTEAD OF';

export type TriggerEvent = 'INSERT' | 'UPDATE' | 'DELETE' | 'TRUNCATE';

export type RelationKind = 'oneToOne' | 'oneToMany' | 'manyToMany';

export type DiffAction = 'added' | 'removed' | 'changed' | 'renamed';

export type DiffObject =
  | 'rule'
  | 'type'
  | 'exclude'
  | 'index'
  | 'check'
  | 'table'
  | 'column'
  | 'schema'
  | 'unique'
  | 'trigger'
  | 'sequence'
  | 'primaryKey'
  | 'foreignKey';

export type ReferentialAction =
  | ''
  | 'CASCADE'
  | 'SET NULL'
  | 'RESTRICT'
  | 'NO ACTION'
  | 'SET DEFAULT';

export interface ModelColumn {
  id: string;
  name: string;
  scale?: number | null;
  length?: number | null;
  notNull: boolean;
  comment?: string;
  identity: boolean;
  dataType: string;
  dimensions?: number;
  defaultValue?: string;
}

export interface ConstraintDeferral {
  deferrable?: boolean;
  initiallyDeferred?: boolean;
}

export interface ModelPrimaryKey extends ConstraintDeferral {
  name: string;
  comment?: string;
  columns: string[];
}

export interface ModelUniqueConstraint extends ConstraintDeferral {
  name: string;
  comment?: string;
  columns: string[];
}

export interface ModelCheckConstraint {
  name: string;
  comment?: string;
  expression: string;
}

export interface ModelExcludeElement {
  operator: string;
  expression: string;
}

export interface ModelExcludeConstraint extends ConstraintDeferral {
  name: string;
  where?: string;
  method?: string;
  comment?: string;
  elements: ModelExcludeElement[];
}

export interface ModelForeignKey extends ConstraintDeferral {
  name: string;
  color?: string;
  match?: string;
  label?: DiagramRelationLabel | null;
  columns: string[];
  comment?: string;
  onDelete?: string;
  onUpdate?: string;
  referencedTableId: string;
  referencedColumns: string[];
}

export interface ModelIndex {
  name: string;
  where?: string;
  method?: string;
  unique: boolean;
  columns: string[];
  definition?: string;
}

export interface ModelTrigger extends ConstraintDeferral {
  name: string;
  body?: string;
  events: TriggerEvent[];
  timing: TriggerTiming;
  forEach: TriggerForEach;
  columns: string[];
  comment?: string;
  oldTable?: string;
  newTable?: string;
  function?: string;
  arguments: string[];
  condition?: string;
  constraint?: boolean;
  referencedTableId?: string;
}

export interface ModelRule {
  name: string;
  event: RuleEvent;
  instead: boolean;
  comment?: string;
  commands: string[];
  condition?: string;
}

export interface ModelTable {
  id: string;
  name: string;
  schema: string;
  comment?: string;
  rules: ModelRule[];
  columns: ModelColumn[];
  indexes: ModelIndex[];
  triggers: ModelTrigger[];
  checks: ModelCheckConstraint[];
  excludes: ModelExcludeConstraint[];
  uniques: ModelUniqueConstraint[];
  foreignKeys: ModelForeignKey[];
  primaryKey?: ModelPrimaryKey | null;
}

export interface ModelSequence {
  id: string;
  name: string;
  cycle: boolean;
  cache?: number;
  start: number;
  schema: string;
  minValue?: string;
  maxValue?: string;
  increment: number;
}

export interface TypeAttribute {
  id: string;
  name: string;
  scale?: number | null;
  length?: number | null;
  dataType: string;
}

export interface UserType {
  id: string;
  kind: UserTypeKind;
  name: string;
  check?: string;
  scale?: number | null;
  length?: number | null;
  schema: string;
  values: string[];
  notNull: boolean;
  comment?: string;
  baseType?: string;
  attributes: TypeAttribute[];
  defaultValue?: string;
}

export interface PreservedObject {
  kind: string;
  name: string;
  schema?: string;
  definition?: string;
}

export interface ModelLayout {
  keysOnly: boolean;
  lineStyle: DiagramLineStyle;
  edges: Record<string, DiagramPoint[]>;
  positions: Record<string, DiagramPoint>;
  anchors: Record<string, DiagramEdgeAnchors>;
}

export interface LynxModel {
  name: string;
  format: string;
  version: number;
  edgeColor?: string;
  layout: ModelLayout;
  types: UserType[];
  dialect: LynxDialect;
  notes: DiagramNote[];
  schemas: string[];
  tables: ModelTable[];
  sequences: ModelSequence[];
  preserved: PreservedObject[];
}

export interface ModelIssue {
  code: string;
  table?: string;
  column?: string;
  severity: IssueSeverity;
  params?: Record<string, string>;
}

export interface OpenedModel {
  path: string;
  model: LynxModel;
}

export interface ImportResult {
  model: LynxModel;
  sourcePath: string;
  issues: ModelIssue[];
}

export interface ConversionResult {
  model: LynxModel;
  issues: ModelIssue[];
}

export interface DdlResult {
  sql: string;
  issues: ModelIssue[];
}

export type TableWindowTab =
  | 'rules'
  | 'columns'
  | 'indexes'
  | 'triggers'
  | 'relations'
  | 'constraints';

export interface DraftSeed {
  key: string;
  ids: string[];
  mutate: (model: LynxModel) => LynxModel;
}

export type EditorWindowContent =
  | { id: string; kind: 'diff' }
  | { id: string; kind: 'export' }
  | { id: string; kind: 'schemas' }
  | { id: string; kind: 'types'; typeId: string | null; seed?: DraftSeed }
  | { id: string; kind: 'table'; tableId: string; tab: TableWindowTab; seed?: DraftSeed }
  | { id: string; kind: 'foreignKey'; tableId: string; foreignKeyName: string }
  | {
      id: string;
      kind: 'relation';
      sourceTableId: string;
      relationKind: RelationKind;
      targetTableId?: string;
    };

export interface LinkingState {
  kind: RelationKind;
  sourceTableId: string;
}

export type EditorWindow = EditorWindowContent & { layer: number };

export interface DiffChange {
  to?: string;
  name: string;
  from?: string;
  action: DiffAction;
  object: DiffObject;
  property?: string;
}

export interface DiffResult {
  sql: string;
  issues: ModelIssue[];
  changes: DiffChange[];
}

export interface DataTypeOption {
  name: string;
  scale: boolean;
  category: string;
  length: DataTypeLength;
}

export interface DatabaseTarget {
  schemas: string[];
  database: string;
  connectionId: number;
}

export interface DatabaseDiffOptions {
  keepMissing: boolean;
  dropMissingColumns: boolean;
}

export interface DatabaseDiffResult extends DiffResult {
  schemas: string[];
}

export interface ApplyResult {
  error?: string;
  executed: number;
  failedSql?: string;
  statements: number;
  transactional: boolean;
}

export type ModelFileKind = 'lynx' | 'dbm';

export interface ModelFile {
  name: string;
  path: string;
  kind: ModelFileKind;
  tables: number;
  folder: string;
  invalid: boolean;
  dialect?: LynxDialect;
  sizeBytes: number;
  modifiedAt: string;
}

export interface ModelFolder {
  id: number;
  path: string;
  files: ModelFile[];
  exists: boolean;
  truncated: boolean;
}

export interface RecentModel {
  id: number;
  name: string;
  path: string;
  exists: boolean;
  openedAt: string;
  dialect: LynxDialect;
}

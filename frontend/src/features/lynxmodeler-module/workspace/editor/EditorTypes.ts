import type {
  LynxModel,
  ModelTable,
  DataTypeOption,
} from '../../../../interfaces/LynxModelerInterfaces';

export type ModelChange = (mutator: (model: LynxModel) => LynxModel, coalesceKey?: string) => void;

export type TableChange = (
  mutator: (table: ModelTable) => ModelTable,
  coalesceKey?: string
) => void;

export interface TabProps {
  model: LynxModel;
  table: ModelTable;
  change: ModelChange;
  updateTable: TableChange;
  catalog: DataTypeOption[];
}

export const typeListId = (dialect: string) => `lynx-types-${dialect}`;

export const baseTypeListId = (dialect: string) => `lynx-base-types-${dialect}`;

export const parseOptionalNumber = (value: string) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
};

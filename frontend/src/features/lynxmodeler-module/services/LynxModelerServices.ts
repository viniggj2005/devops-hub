import * as lynxmodelerDtos from '../../../../bindings/docker-manager-go/src/lynxmodeler/dtos/models';
import * as LynxModelerApi from '../../../../bindings/docker-manager-go/src/lynxmodeler/handlers/lynxmodelerhandlerstruct';
import type {
  DdlResult,
  LynxModel,
  ModelIndex,
  ModelTable,
  DiffResult,
  ModelIssue,
  LynxDialect,
  ModelFolder,
  OpenedModel,
  RecentModel,
  ApplyResult,
  ImportResult,
  DataTypeOption,
  DatabaseTarget,
  ConversionResult,
  DatabaseDiffResult,
  ModelExportFormat,
  DatabaseDiffOptions,
  DataDictionaryLabels,
} from '../../../interfaces/LynxModelerInterfaces';

const toModelDto = (model: LynxModel) => lynxmodelerDtos.ModelDto.createFrom(model);

const toTargetDto = (target: DatabaseTarget) =>
  lynxmodelerDtos.DatabaseTargetDto.createFrom(target);

export const LynxModelerServices = {
  async getTypeCatalog(token: string, dialect: LynxDialect): Promise<DataTypeOption[]> {
    const catalog = await LynxModelerApi.GetTypeCatalog(token, dialect);
    return (catalog ?? []) as DataTypeOption[];
  },

  async openModel(token: string): Promise<OpenedModel | null> {
    return (await LynxModelerApi.OpenModel(token)) as OpenedModel | null;
  },

  async openModelPath(token: string, path: string): Promise<OpenedModel> {
    return (await LynxModelerApi.OpenModelPath(token, path)) as OpenedModel;
  },

  async saveModel(token: string, path: string, model: LynxModel): Promise<string> {
    return LynxModelerApi.SaveModel(token, path, toModelDto(model));
  },

  async importPgModeler(token: string): Promise<ImportResult | null> {
    return (await LynxModelerApi.ImportPgModeler(token)) as ImportResult | null;
  },

  async validateModel(token: string, model: LynxModel): Promise<ModelIssue[]> {
    return ((await LynxModelerApi.ValidateModel(token, toModelDto(model))) ?? []) as ModelIssue[];
  },

  async generateDdl(token: string, model: LynxModel): Promise<DdlResult> {
    return (await LynxModelerApi.GenerateDdl(token, toModelDto(model))) as DdlResult;
  },

  async previewIndex(
    token: string,
    dialect: LynxDialect,
    table: ModelTable,
    index: ModelIndex
  ): Promise<string> {
    return LynxModelerApi.PreviewIndex(
      token,
      dialect,
      lynxmodelerDtos.TableDto.createFrom(table),
      lynxmodelerDtos.IndexDto.createFrom(index)
    );
  },

  async convertModel(
    token: string,
    model: LynxModel,
    dialect: LynxDialect
  ): Promise<ConversionResult> {
    return (await LynxModelerApi.ConvertModel(
      token,
      toModelDto(model),
      dialect
    )) as ConversionResult;
  },

  async diffModels(token: string, base: LynxModel, current: LynxModel): Promise<DiffResult> {
    return (await LynxModelerApi.DiffModels(
      token,
      toModelDto(base),
      toModelDto(current)
    )) as DiffResult;
  },

  async chooseModelFile(token: string): Promise<OpenedModel | null> {
    return (await LynxModelerApi.ChooseModelFile(token)) as OpenedModel | null;
  },

  async saveTextFile(token: string, defaultFilename: string, content: string): Promise<string> {
    return LynxModelerApi.SaveTextFile(token, defaultFilename, content);
  },

  async exportModelFile(
    token: string,
    model: LynxModel,
    format: ModelExportFormat
  ): Promise<string> {
    return LynxModelerApi.ExportModelFile(token, toModelDto(model), format);
  },

  async exportDataDictionary(
    token: string,
    model: LynxModel,
    labels: DataDictionaryLabels
  ): Promise<string> {
    const labelsDto = lynxmodelerDtos.DataDictionaryLabelsDto.createFrom(labels);
    return LynxModelerApi.ExportDataDictionary(token, toModelDto(model), labelsDto);
  },

  async listRecentModels(token: string): Promise<RecentModel[]> {
    return ((await LynxModelerApi.ListRecentModels(token)) ?? []) as RecentModel[];
  },

  async removeRecentModel(token: string, recentId: number): Promise<void> {
    return LynxModelerApi.RemoveRecentModel(token, recentId);
  },

  async listDatabaseSchemas(token: string, target: DatabaseTarget): Promise<string[]> {
    return (await LynxModelerApi.ListDatabaseSchemas(token, toTargetDto(target))) ?? [];
  },

  async diffWithDatabase(
    token: string,
    model: LynxModel,
    target: DatabaseTarget,
    options: DatabaseDiffOptions
  ): Promise<DatabaseDiffResult> {
    return (await LynxModelerApi.DiffWithDatabase(
      token,
      toModelDto(model),
      toTargetDto(target),
      lynxmodelerDtos.DatabaseDiffOptionsDto.createFrom(options)
    )) as DatabaseDiffResult;
  },

  async applyToDatabase(token: string, target: DatabaseTarget, sql: string): Promise<ApplyResult> {
    return (await LynxModelerApi.ApplyToDatabase(token, toTargetDto(target), sql)) as ApplyResult;
  },

  async importFromDatabase(token: string, target: DatabaseTarget): Promise<ImportResult> {
    return (await LynxModelerApi.ImportFromDatabase(token, toTargetDto(target))) as ImportResult;
  },

  async listModelFolders(token: string): Promise<ModelFolder[]> {
    return ((await LynxModelerApi.ListModelFolders(token)) ?? []) as ModelFolder[];
  },

  async addModelFolder(token: string): Promise<ModelFolder | null> {
    return (await LynxModelerApi.AddModelFolder(token)) as ModelFolder | null;
  },

  async removeModelFolder(token: string, folderId: number): Promise<void> {
    return LynxModelerApi.RemoveModelFolder(token, folderId);
  },

  async locateModelFolder(token: string, folderId: number): Promise<ModelFolder | null> {
    return (await LynxModelerApi.LocateModelFolder(token, folderId)) as ModelFolder | null;
  },

  async importPgModelerPath(token: string, path: string): Promise<ImportResult> {
    return (await LynxModelerApi.ImportPgModelerPath(token, path)) as ImportResult;
  },

  async createModelInFolder(token: string, folder: string, model: LynxModel): Promise<string> {
    return LynxModelerApi.CreateModelInFolder(token, folder, toModelDto(model));
  },
};

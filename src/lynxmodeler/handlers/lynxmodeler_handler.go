package lynxmodelerHandlers

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"docker-manager-go/src/appErrors"
	auth "docker-manager-go/src/auth/functions"
	"docker-manager-go/src/desktop"
	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
	lynxmodelerFunctions "docker-manager-go/src/lynxmodeler/functions"
	machinePathsFunctions "docker-manager-go/src/machinePaths/functions"
	"docker-manager-go/src/models"
	talpadbHandlers "docker-manager-go/src/talpadb/handlers"
)

const (
	pgModelerDefaultDatabase = "new_database"
	recentModelsLimit        = 20
	modelExtension           = ".lynx"
	backupExtension          = ".bak"
	maxModelFileSize         = 32 << 20
)

var (
	errFileTooLarge      = appErrors.New("lynxmodeler.fileTooLarge", "arquivo muito grande ({size} MB); o limite é 32 MB")
	errModelFileNotFound = appErrors.New("lynxmodeler.modelFileNotFound", "arquivo não encontrado: {path}")
)

var (
	allFilesFilter   = desktop.FileFilter{DisplayName: "Todos os arquivos (*.*)", Pattern: "*.*"}
	modelFileFilter  = desktop.FileFilter{DisplayName: "Modelos LynxModeler (*.lynx)", Pattern: "*.lynx"}
	pgModelerFilter  = desktop.FileFilter{DisplayName: "Modelos pgModeler (*.dbm)", Pattern: "*.dbm"}
	exportFileFilter = map[string]desktop.FileFilter{
		".sql": {DisplayName: "Arquivos SQL (*.sql)", Pattern: "*.sql"},
		".svg": {DisplayName: "Imagem SVG (*.svg)", Pattern: "*.svg"},
	}
)

type LynxModelerHandlerStruct struct {
	Session     *auth.ManagerStruct
	context     context.Context
	DataBase    *gorm.DB
	connections *talpadbHandlers.ConnectionResolver
}

func NewLynxModelerHandler(dataBase *gorm.DB, sessionManager *auth.ManagerStruct, connections *talpadbHandlers.ConnectionResolver) *LynxModelerHandlerStruct {
	return &LynxModelerHandlerStruct{DataBase: dataBase, Session: sessionManager, connections: connections}
}

func (handlerStruct *LynxModelerHandlerStruct) ServiceStartup(context context.Context, _ application.ServiceOptions) error {
	handlerStruct.context = context
	return nil
}

func (handlerStruct *LynxModelerHandlerStruct) authenticate(token string) (uint, error) {
	session, err := handlerStruct.Session.Validate(token)
	if err != nil {
		return 0, err
	}
	return session.UserID, nil
}

func (handlerStruct *LynxModelerHandlerStruct) database() *gorm.DB {
	databaseContext := handlerStruct.context
	if databaseContext == nil {
		databaseContext = context.Background()
	}
	return handlerStruct.DataBase.WithContext(databaseContext)
}

func readLimitedFile(path string) ([]byte, error) {
	info, err := os.Stat(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil, errModelFileNotFound.With("path", path)
	}
	if err != nil {
		return nil, err
	}
	if info.Size() > maxModelFileSize {
		return nil, errFileTooLarge.With("size", info.Size()/1024/1024)
	}
	return os.ReadFile(path)
}

func modelNameFromPath(path string) string {
	return strings.TrimSuffix(filepath.Base(path), filepath.Ext(path))
}

func (handlerStruct *LynxModelerHandlerStruct) rememberModel(userID uint, path string, model lynxmodelerDtos.ModelDto) error {
	existing, err := handlerStruct.recentForPath(userID, path)
	if err != nil {
		return err
	}
	if existing != nil {
		if err := handlerStruct.database().Model(existing).Updates(map[string]any{
			"name":      model.Name,
			"dialect":   model.Dialect,
			"opened_at": time.Now(),
		}).Error; err != nil {
			return err
		}
		if samePath(existing.FilePath, path) && pathExists(path) {
			return machinePathsFunctions.Remember(handlerStruct.database(), userID, machinePathsFunctions.KindLynxModelerRecent, existing.ID, path)
		}
		return nil
	}
	recent := models.LynxModelerRecentModel{
		Name:     model.Name,
		UserID:   userID,
		Dialect:  model.Dialect,
		FilePath: path,
		OpenedAt: time.Now(),
	}
	return handlerStruct.database().Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "user_id"}, {Name: "file_path"}},
		DoUpdates: clause.AssignmentColumns([]string{"name", "dialect", "opened_at"}),
	}).Create(&recent).Error
}

func isPgModelerPath(path string) bool {
	return strings.EqualFold(filepath.Ext(path), pgModelerExtension)
}

func encodeModelFile(path string, model lynxmodelerDtos.ModelDto) ([]byte, error) {
	if !isPgModelerPath(path) {
		return lynxmodelerFunctions.MarshalModelFile(model)
	}
	original, err := os.ReadFile(path)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	return lynxmodelerFunctions.ExportPgModeler(model, original)
}

func backupOriginal(path string) error {
	if !isPgModelerPath(path) {
		return nil
	}
	backupPath := path + backupExtension
	if _, err := os.Stat(backupPath); err == nil {
		return nil
	}
	original, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	return os.WriteFile(backupPath, original, 0o644)
}

func (handlerStruct *LynxModelerHandlerStruct) openModelFile(userID uint, path string) (*lynxmodelerDtos.OpenedModelDto, error) {
	if isPgModelerPath(path) {
		imported, err := handlerStruct.importPgModelerFile(path)
		if err != nil {
			return nil, err
		}
		if err := handlerStruct.rememberModel(userID, path, imported.Model); err != nil {
			return nil, err
		}
		return &lynxmodelerDtos.OpenedModelDto{Path: path, Model: imported.Model}, nil
	}
	content, err := readLimitedFile(path)
	if err != nil {
		return nil, err
	}
	model, err := lynxmodelerFunctions.ParseModelFile(content)
	if err != nil {
		return nil, err
	}
	if err := handlerStruct.rememberModel(userID, path, model); err != nil {
		return nil, err
	}
	return &lynxmodelerDtos.OpenedModelDto{Path: path, Model: model}, nil
}

func (handlerStruct *LynxModelerHandlerStruct) GetTypeCatalog(token string, dialectName string) ([]lynxmodelerDtos.DataTypeDto, error) {
	if _, err := handlerStruct.authenticate(token); err != nil {
		return nil, err
	}
	return lynxmodelerFunctions.TypeCatalog(dialectName)
}

func (handlerStruct *LynxModelerHandlerStruct) OpenModel(callContext context.Context, token string) (*lynxmodelerDtos.OpenedModelDto, error) {
	userID, err := handlerStruct.authenticate(token)
	if err != nil {
		return nil, err
	}
	path, err := desktop.ChooseFile(callContext, desktop.FileDialogOptions{
		Title:   "Abrir modelo",
		Filters: []desktop.FileFilter{modelFileFilter, pgModelerFilter, allFilesFilter},
	})
	if err != nil || path == "" {
		return nil, err
	}
	return handlerStruct.openModelFile(userID, path)
}

func (handlerStruct *LynxModelerHandlerStruct) OpenModelPath(token string, path string) (*lynxmodelerDtos.OpenedModelDto, error) {
	userID, err := handlerStruct.authenticate(token)
	if err != nil {
		return nil, err
	}
	return handlerStruct.openModelFile(userID, path)
}

func (handlerStruct *LynxModelerHandlerStruct) SaveModel(callContext context.Context, token string, path string, model lynxmodelerDtos.ModelDto) (string, error) {
	userID, err := handlerStruct.authenticate(token)
	if err != nil {
		return "", err
	}
	directory := ""
	if info, statErr := os.Stat(path); path != "" && statErr == nil && info.IsDir() {
		directory, path = path, ""
	}
	if path == "" {
		path, err = desktop.ChooseSaveLocation(callContext, desktop.FileDialogOptions{
			Title:           "Salvar modelo",
			Directory:       directory,
			DefaultFilename: model.Name + modelExtension,
			Filters:         []desktop.FileFilter{modelFileFilter, pgModelerFilter, allFilesFilter},
		})
		if err != nil || path == "" {
			return "", err
		}
		if filepath.Ext(path) == "" {
			path += modelExtension
		}
	}
	content, err := encodeModelFile(path, model)
	if err != nil {
		return "", err
	}
	if err := backupOriginal(path); err != nil {
		return "", err
	}
	if err := os.WriteFile(path, content, 0o644); err != nil {
		return "", err
	}
	if err := handlerStruct.rememberModel(userID, path, model); err != nil {
		return "", err
	}
	return path, nil
}

func (handlerStruct *LynxModelerHandlerStruct) importPgModelerFile(path string) (*lynxmodelerDtos.ImportResultDto, error) {
	content, err := readLimitedFile(path)
	if err != nil {
		return nil, err
	}
	model, issues, err := lynxmodelerFunctions.ImportPgModeler(content, "")
	if err != nil {
		return nil, err
	}
	if model.Name == "" || model.Name == "pgmodeler" || model.Name == pgModelerDefaultDatabase {
		model.Name = modelNameFromPath(path)
	}
	return &lynxmodelerDtos.ImportResultDto{Model: model, Issues: issues, SourcePath: path}, nil
}

func (handlerStruct *LynxModelerHandlerStruct) ImportPgModeler(callContext context.Context, token string) (*lynxmodelerDtos.ImportResultDto, error) {
	if _, err := handlerStruct.authenticate(token); err != nil {
		return nil, err
	}
	path, err := desktop.ChooseFile(callContext, desktop.FileDialogOptions{
		Title:   "Importar modelo do pgModeler",
		Filters: []desktop.FileFilter{pgModelerFilter, allFilesFilter},
	})
	if err != nil || path == "" {
		return nil, err
	}
	return handlerStruct.importPgModelerFile(path)
}

func (handlerStruct *LynxModelerHandlerStruct) ValidateModel(token string, model lynxmodelerDtos.ModelDto) ([]lynxmodelerDtos.IssueDto, error) {
	if _, err := handlerStruct.authenticate(token); err != nil {
		return nil, err
	}
	return lynxmodelerFunctions.ValidateModel(model)
}

func (handlerStruct *LynxModelerHandlerStruct) GenerateDdl(token string, model lynxmodelerDtos.ModelDto) (*lynxmodelerDtos.DdlResultDto, error) {
	if _, err := handlerStruct.authenticate(token); err != nil {
		return nil, err
	}
	issues, err := lynxmodelerFunctions.ValidateModel(model)
	if err != nil {
		return nil, err
	}
	sql, err := lynxmodelerFunctions.GenerateDdl(model)
	if err != nil {
		return nil, err
	}
	return &lynxmodelerDtos.DdlResultDto{Sql: sql, Issues: issues}, nil
}

func (handlerStruct *LynxModelerHandlerStruct) PreviewIndex(token string, dialect string, table lynxmodelerDtos.TableDto, index lynxmodelerDtos.IndexDto) (string, error) {
	if _, err := handlerStruct.authenticate(token); err != nil {
		return "", err
	}
	return lynxmodelerFunctions.IndexStatement(dialect, table, index)
}

func (handlerStruct *LynxModelerHandlerStruct) ConvertModel(token string, model lynxmodelerDtos.ModelDto, dialect string) (*lynxmodelerDtos.ConversionResultDto, error) {
	if _, err := handlerStruct.authenticate(token); err != nil {
		return nil, err
	}
	converted, issues, err := lynxmodelerFunctions.ConvertModel(model, dialect)
	if err != nil {
		return nil, err
	}
	return &lynxmodelerDtos.ConversionResultDto{Model: converted, Issues: issues}, nil
}

func (handlerStruct *LynxModelerHandlerStruct) DiffModels(token string, base lynxmodelerDtos.ModelDto, current lynxmodelerDtos.ModelDto) (*lynxmodelerDtos.DiffResultDto, error) {
	if _, err := handlerStruct.authenticate(token); err != nil {
		return nil, err
	}
	result, err := lynxmodelerFunctions.DiffModels(base, current)
	if err != nil {
		return nil, err
	}
	return &result, nil
}

func (handlerStruct *LynxModelerHandlerStruct) ChooseModelFile(callContext context.Context, token string) (*lynxmodelerDtos.OpenedModelDto, error) {
	if _, err := handlerStruct.authenticate(token); err != nil {
		return nil, err
	}
	path, err := desktop.ChooseFile(callContext, desktop.FileDialogOptions{
		Title:   "Comparar com modelo",
		Filters: []desktop.FileFilter{modelFileFilter, allFilesFilter},
	})
	if err != nil || path == "" {
		return nil, err
	}
	content, err := readLimitedFile(path)
	if err != nil {
		return nil, err
	}
	model, err := lynxmodelerFunctions.ParseModelFile(content)
	if err != nil {
		return nil, err
	}
	return &lynxmodelerDtos.OpenedModelDto{Path: path, Model: model}, nil
}

func (handlerStruct *LynxModelerHandlerStruct) SaveTextFile(callContext context.Context, token string, defaultFilename string, content string) (string, error) {
	if _, err := handlerStruct.authenticate(token); err != nil {
		return "", err
	}
	extension := strings.ToLower(filepath.Ext(defaultFilename))
	filters := []desktop.FileFilter{allFilesFilter}
	if filter, known := exportFileFilter[extension]; known {
		filters = []desktop.FileFilter{filter, allFilesFilter}
	}
	path, err := desktop.ChooseSaveLocation(callContext, desktop.FileDialogOptions{
		Title:           "Salvar arquivo",
		DefaultFilename: defaultFilename,
		Filters:         filters,
	})
	if err != nil || path == "" {
		return "", err
	}
	if filepath.Ext(path) == "" && extension != "" {
		path += extension
	}
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		return "", err
	}
	return path, nil
}

func (handlerStruct *LynxModelerHandlerStruct) ListRecentModels(token string) ([]lynxmodelerDtos.RecentModelDto, error) {
	userID, err := handlerStruct.authenticate(token)
	if err != nil {
		return nil, err
	}
	var recents []models.LynxModelerRecentModel
	if err := handlerStruct.database().
		Where("user_id = ?", userID).
		Order("opened_at DESC").
		Limit(recentModelsLimit).
		Find(&recents).Error; err != nil {
		return nil, err
	}
	result := make([]lynxmodelerDtos.RecentModelDto, 0, len(recents))
	seen := map[string]bool{}
	for _, recent := range recents {
		handlerStruct.resolveRecent(&recent)
		key := strings.ToLower(filepath.Clean(recent.FilePath))
		if seen[key] {
			continue
		}
		seen[key] = true
		_, statErr := os.Stat(recent.FilePath)
		result = append(result, lynxmodelerDtos.RecentModelDto{
			ID:       recent.ID,
			Name:     recent.Name,
			Path:     recent.FilePath,
			Exists:   statErr == nil,
			Dialect:  recent.Dialect,
			OpenedAt: recent.OpenedAt,
		})
	}
	return result, nil
}

func (handlerStruct *LynxModelerHandlerStruct) RemoveRecentModel(token string, recentID uint) error {
	userID, err := handlerStruct.authenticate(token)
	if err != nil {
		return err
	}
	if err := handlerStruct.database().
		Where("id = ? AND user_id = ?", recentID, userID).
		Delete(&models.LynxModelerRecentModel{}).Error; err != nil {
		return err
	}
	return machinePathsFunctions.Forget(handlerStruct.database(), userID, machinePathsFunctions.KindLynxModelerRecent, recentID)
}

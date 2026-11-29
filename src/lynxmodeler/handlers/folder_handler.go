package lynxmodelerHandlers

import (
	"context"
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"

	"gorm.io/gorm/clause"

	"docker-manager-go/src/appErrors"
	"docker-manager-go/src/desktop"
	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
	lynxmodelerFunctions "docker-manager-go/src/lynxmodeler/functions"
	machinePathsFunctions "docker-manager-go/src/machinePaths/functions"
	"docker-manager-go/src/models"
)

const (
	folderScanDepth     = 4
	folderFileLimit     = 300
	pgModelerExtension  = ".dbm"
	modelFileKindLynx   = "lynx"
	modelFileKindDbm    = "dbm"
	folderFileSizeLimit = maxModelFileSize
)

var errFolderNotFound = appErrors.New("lynxmodeler.folderNotFound", "pasta não encontrada: {path}")

var ignoredFolderNames = map[string]bool{
	"node_modules": true,
	"vendor":       true,
	"bin":          true,
	"obj":          true,
	"dist":         true,
	"build":        true,
}

type modelFileHeader struct {
	Name    string            `json:"name"`
	Format  string            `json:"format"`
	Tables  []json.RawMessage `json:"tables"`
	Dialect string            `json:"dialect"`
}

func describeModelFile(folder string, path string, info fs.FileInfo) lynxmodelerDtos.ModelFileDto {
	extension := strings.ToLower(filepath.Ext(path))
	file := lynxmodelerDtos.ModelFileDto{
		Name:       modelNameFromPath(path),
		Path:       path,
		Kind:       modelFileKindLynx,
		Folder:     folder,
		SizeBytes:  info.Size(),
		ModifiedAt: info.ModTime(),
	}
	if extension == pgModelerExtension {
		file.Kind = modelFileKindDbm
		file.Dialect = lynxmodelerDtos.DialectPostgres
		return file
	}
	if info.Size() > folderFileSizeLimit {
		file.Invalid = true
		return file
	}
	content, err := os.ReadFile(path)
	var header modelFileHeader
	if err != nil || json.Unmarshal(content, &header) != nil || header.Format != lynxmodelerDtos.ModelFormat {
		file.Invalid = true
		return file
	}
	if header.Name != "" {
		file.Name = header.Name
	}
	file.Tables = len(header.Tables)
	file.Dialect = header.Dialect
	return file
}

func scanModelFolder(folder string) lynxmodelerDtos.ModelFolderDto {
	result := lynxmodelerDtos.ModelFolderDto{Path: folder, Files: []lynxmodelerDtos.ModelFileDto{}}
	info, err := os.Stat(folder)
	if err != nil || !info.IsDir() {
		return result
	}
	result.Exists = true
	rootDepth := strings.Count(filepath.Clean(folder), string(os.PathSeparator))
	_ = filepath.WalkDir(folder, func(path string, entry fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			if entry != nil && entry.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if entry.IsDir() {
			name := entry.Name()
			depth := strings.Count(filepath.Clean(path), string(os.PathSeparator)) - rootDepth
			if path != folder && (strings.HasPrefix(name, ".") || ignoredFolderNames[strings.ToLower(name)] || depth > folderScanDepth) {
				return filepath.SkipDir
			}
			return nil
		}
		extension := strings.ToLower(filepath.Ext(path))
		if extension != modelExtension && extension != pgModelerExtension {
			return nil
		}
		if len(result.Files) >= folderFileLimit {
			result.Truncated = true
			return filepath.SkipAll
		}
		fileInfo, infoErr := entry.Info()
		if infoErr != nil {
			return nil
		}
		result.Files = append(result.Files, describeModelFile(folder, path, fileInfo))
		return nil
	})
	sort.Slice(result.Files, func(first int, second int) bool {
		return result.Files[first].ModifiedAt.After(result.Files[second].ModifiedAt)
	})
	return result
}

func (handlerStruct *LynxModelerHandlerStruct) ListModelFolders(token string) ([]lynxmodelerDtos.ModelFolderDto, error) {
	userID, err := handlerStruct.authenticate(token)
	if err != nil {
		return nil, err
	}
	folders, err := handlerStruct.userFolders(userID)
	if err != nil {
		return nil, err
	}
	result := make([]lynxmodelerDtos.ModelFolderDto, 0, len(folders))
	for _, folder := range folders {
		scanned := scanModelFolder(folder.Path)
		scanned.ID = folder.ID
		result = append(result, scanned)
	}
	return result, nil
}

func (handlerStruct *LynxModelerHandlerStruct) AddModelFolder(callContext context.Context, token string) (*lynxmodelerDtos.ModelFolderDto, error) {
	userID, err := handlerStruct.authenticate(token)
	if err != nil {
		return nil, err
	}
	path, err := desktop.ChooseDirectory(callContext, desktop.FileDialogOptions{Title: "Adicionar pasta de modelos"})
	if err != nil || path == "" {
		return nil, err
	}
	path = filepath.Clean(path)
	existing, err := handlerStruct.folderForPath(userID, path)
	if err != nil {
		return nil, err
	}
	if existing != nil {
		scanned := scanModelFolder(path)
		scanned.ID = existing.ID
		return &scanned, nil
	}
	folder := models.LynxModelerFolderModel{Path: path, UserID: userID, AddedAt: time.Now()}
	if err := handlerStruct.database().Clauses(clause.OnConflict{DoNothing: true}).Create(&folder).Error; err != nil {
		return nil, err
	}
	if folder.ID == 0 {
		handlerStruct.database().Where("user_id = ? AND path = ?", userID, path).First(&folder)
	}
	scanned := scanModelFolder(path)
	scanned.ID = folder.ID
	return &scanned, nil
}

func (handlerStruct *LynxModelerHandlerStruct) RemoveModelFolder(token string, folderID uint) error {
	userID, err := handlerStruct.authenticate(token)
	if err != nil {
		return err
	}
	if err := handlerStruct.database().
		Where("id = ? AND user_id = ?", folderID, userID).
		Delete(&models.LynxModelerFolderModel{}).Error; err != nil {
		return err
	}
	return machinePathsFunctions.Forget(handlerStruct.database(), userID, machinePathsFunctions.KindLynxModelerFolder, folderID)
}

func (handlerStruct *LynxModelerHandlerStruct) ImportPgModelerPath(token string, path string) (*lynxmodelerDtos.ImportResultDto, error) {
	if _, err := handlerStruct.authenticate(token); err != nil {
		return nil, err
	}
	return handlerStruct.importPgModelerFile(path)
}

func (handlerStruct *LynxModelerHandlerStruct) CreateModelInFolder(token string, folder string, model lynxmodelerDtos.ModelDto) (string, error) {
	userID, err := handlerStruct.authenticate(token)
	if err != nil {
		return "", err
	}
	info, err := os.Stat(folder)
	if err != nil || !info.IsDir() {
		return "", errFolderNotFound.With("path", folder)
	}
	baseName := strings.Map(func(character rune) rune {
		if strings.ContainsRune(`\/:*?"<>|`, character) {
			return '_'
		}
		return character
	}, strings.TrimSpace(model.Name))
	if baseName == "" {
		baseName = "model"
	}
	path := filepath.Join(folder, baseName+modelExtension)
	for attempt := 2; ; attempt++ {
		if _, statErr := os.Stat(path); errors.Is(statErr, os.ErrNotExist) {
			break
		}
		path = filepath.Join(folder, baseName+"_"+strconv.Itoa(attempt)+modelExtension)
	}
	content, err := lynxmodelerFunctions.MarshalModelFile(model)
	if err != nil {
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

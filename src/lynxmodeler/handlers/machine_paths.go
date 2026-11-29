package lynxmodelerHandlers

import (
	"context"
	"os"
	"path/filepath"
	"strings"

	"docker-manager-go/src/appErrors"
	"docker-manager-go/src/desktop"
	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
	machinePathsFunctions "docker-manager-go/src/machinePaths/functions"
	"docker-manager-go/src/models"
)

var errFolderReferenceNotFound = appErrors.New("lynxmodeler.folderReferenceNotFound", "pasta de modelos não encontrada")

func samePath(first string, second string) bool {
	return strings.EqualFold(filepath.Clean(first), filepath.Clean(second))
}

func pathExists(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}

func (handlerStruct *LynxModelerHandlerStruct) resolveFolder(folder *models.LynxModelerFolderModel) {
	folder.Path = machinePathsFunctions.Resolve(handlerStruct.database(), folder.UserID, machinePathsFunctions.KindLynxModelerFolder, folder.ID, folder.Path)
}

func (handlerStruct *LynxModelerHandlerStruct) resolveRecent(recent *models.LynxModelerRecentModel) {
	recent.FilePath = machinePathsFunctions.Resolve(handlerStruct.database(), recent.UserID, machinePathsFunctions.KindLynxModelerRecent, recent.ID, recent.FilePath)
}

func (handlerStruct *LynxModelerHandlerStruct) userFolders(userID uint) ([]models.LynxModelerFolderModel, error) {
	var folders []models.LynxModelerFolderModel
	if err := handlerStruct.database().Where("user_id = ?", userID).Order("added_at ASC").Find(&folders).Error; err != nil {
		return nil, err
	}
	for position := range folders {
		handlerStruct.resolveFolder(&folders[position])
	}
	return folders, nil
}

func (handlerStruct *LynxModelerHandlerStruct) folderForPath(userID uint, path string) (*models.LynxModelerFolderModel, error) {
	folders, err := handlerStruct.userFolders(userID)
	if err != nil {
		return nil, err
	}
	for position := range folders {
		if samePath(folders[position].Path, path) {
			return &folders[position], nil
		}
	}
	missing := []models.LynxModelerFolderModel{}
	for _, folder := range folders {
		if !pathExists(folder.Path) && strings.EqualFold(filepath.Base(folder.Path), filepath.Base(path)) {
			missing = append(missing, folder)
		}
	}
	if len(missing) != 1 {
		return nil, nil
	}
	relocated := missing[0]
	if err := machinePathsFunctions.Remember(handlerStruct.database(), userID, machinePathsFunctions.KindLynxModelerFolder, relocated.ID, path); err != nil {
		return nil, err
	}
	relocated.Path = path
	return &relocated, nil
}

func (handlerStruct *LynxModelerHandlerStruct) recentForPath(userID uint, path string) (*models.LynxModelerRecentModel, error) {
	var recents []models.LynxModelerRecentModel
	if err := handlerStruct.database().Where("user_id = ?", userID).Find(&recents).Error; err != nil {
		return nil, err
	}
	for _, recent := range recents {
		if samePath(recent.FilePath, path) {
			return &recent, nil
		}
	}
	for _, recent := range recents {
		handlerStruct.resolveRecent(&recent)
		if samePath(recent.FilePath, path) {
			return &recent, nil
		}
	}
	return nil, nil
}

func (handlerStruct *LynxModelerHandlerStruct) LocateModelFolder(callContext context.Context, token string, folderID uint) (*lynxmodelerDtos.ModelFolderDto, error) {
	userID, err := handlerStruct.authenticate(token)
	if err != nil {
		return nil, err
	}
	var folder models.LynxModelerFolderModel
	if err := handlerStruct.database().Where("id = ? AND user_id = ?", folderID, userID).First(&folder).Error; err != nil {
		return nil, errFolderReferenceNotFound
	}
	startFolder, _ := os.UserHomeDir()
	path, err := desktop.ChooseDirectory(callContext, desktop.FileDialogOptions{
		Title:     "Onde está " + filepath.Base(folder.Path) + " neste computador?",
		Directory: startFolder,
	})
	if err != nil || path == "" {
		return nil, err
	}
	if err := machinePathsFunctions.Remember(handlerStruct.database(), userID, machinePathsFunctions.KindLynxModelerFolder, folder.ID, path); err != nil {
		return nil, err
	}
	scanned := scanModelFolder(filepath.Clean(path))
	scanned.ID = folder.ID
	return &scanned, nil
}

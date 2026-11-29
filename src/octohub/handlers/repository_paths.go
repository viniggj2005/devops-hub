package octohubHandler

import (
	"context"
	"os"
	"path/filepath"
	"strings"

	"docker-manager-go/src/appErrors"
	"docker-manager-go/src/desktop"
	machinePathsFunctions "docker-manager-go/src/machinePaths/functions"
	"docker-manager-go/src/models"
	octohubDtos "docker-manager-go/src/octohub/dtos"
)

const repositoryPathKind = machinePathsFunctions.KindOctohubRepository

func (handlerStruct *RepositoryHandler) resolveRepository(repository *models.OctohubModel) {
	if repository.ID == 0 {
		return
	}
	repository.LocalPath = machinePathsFunctions.Resolve(handlerStruct.DataBase, repository.UserID, repositoryPathKind, repository.ID, repository.LocalPath)
}

func (handlerStruct *RepositoryHandler) resolveRepositories(repositories []models.OctohubModel) {
	for position := range repositories {
		handlerStruct.resolveRepository(&repositories[position])
	}
}

func samePath(first string, second string) bool {
	return strings.EqualFold(filepath.Clean(first), filepath.Clean(second))
}

func (handlerStruct *RepositoryHandler) findRepositoryByPath(userID uint, githubID int64, matchGithub bool, path string) (models.OctohubModel, error) {
	query := handlerStruct.DataBase.Where("user_id = ?", userID)
	if matchGithub {
		query = query.Where("github_id = ?", githubID)
	}
	var repositories []models.OctohubModel
	if err := query.Order("last_opened_at DESC").Find(&repositories).Error; err != nil {
		return models.OctohubModel{}, err
	}
	for _, repository := range repositories {
		if samePath(repository.LocalPath, path) {
			handlerStruct.resolveRepository(&repository)
			return repository, nil
		}
	}
	for _, repository := range repositories {
		handlerStruct.resolveRepository(&repository)
		if samePath(repository.LocalPath, path) {
			return repository, nil
		}
	}
	return models.OctohubModel{}, nil
}

func (handlerStruct *RepositoryHandler) relocatedRepository(userID uint, githubID int64, path string) (models.OctohubModel, error) {
	var repositories []models.OctohubModel
	if err := handlerStruct.DataBase.Where("user_id = ? AND github_id = ?", userID, githubID).Find(&repositories).Error; err != nil {
		return models.OctohubModel{}, err
	}
	origin := originURL(path)
	name := filepath.Base(path)
	matches := []models.OctohubModel{}
	for _, repository := range repositories {
		handlerStruct.resolveRepository(&repository)
		if _, err := os.Stat(repository.LocalPath); err == nil {
			continue
		}
		sameOrigin := origin != "" && repository.OriginURL != "" && strings.EqualFold(repository.OriginURL, origin)
		sameName := repository.OriginURL == "" && strings.EqualFold(filepath.Base(repository.LocalPath), name)
		if sameOrigin || sameName {
			matches = append(matches, repository)
		}
	}
	if len(matches) != 1 {
		return models.OctohubModel{}, nil
	}
	return matches[0], nil
}

func (handlerStruct *RepositoryHandler) rememberRepositoryPath(repository *models.OctohubModel, path string) error {
	if err := machinePathsFunctions.Remember(handlerStruct.DataBase, repository.UserID, repositoryPathKind, repository.ID, path); err != nil {
		return err
	}
	repository.LocalPath = path
	return nil
}

func (handlerStruct *RepositoryHandler) LocateRepository(ctx context.Context, token string, repositoryID uint) (*octohubDtos.RepositoryDto, error) {
	userID, err := handlerStruct.userID(token)
	if err != nil {
		return nil, err
	}
	account, githubID, err := handlerStruct.githubScope(userID)
	if err != nil {
		return nil, err
	}
	var repository models.OctohubModel
	if err := handlerStruct.DataBase.Where("id = ? AND user_id = ? AND github_id = ?", repositoryID, userID, githubID).First(&repository).Error; err != nil {
		return nil, appErrors.New("octohub.repositoryNotFound", "repositório não encontrado")
	}
	handlerStruct.resolveRepository(&repository)
	startFolder := ""
	if home, homeErr := os.UserHomeDir(); homeErr == nil {
		startFolder = home
	}
	folder, err := desktop.ChooseDirectory(ctx, desktop.FileDialogOptions{
		Title:     "Onde está " + filepath.Base(repository.LocalPath) + " neste computador?",
		Directory: startFolder,
	})
	if err != nil || folder == "" {
		return nil, err
	}
	topLevel, err := gitTopLevel(folder)
	if err != nil {
		return nil, appErrors.New("octohub.notAGitRepository", "a pasta {folder} não é um repositório Git").With("folder", folder)
	}
	if err := handlerStruct.rememberRepositoryPath(&repository, topLevel); err != nil {
		return nil, err
	}
	return handlerStruct.open(ctx, &repository, account)
}

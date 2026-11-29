package octohubHandler

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"

	"docker-manager-go/src/models"
)

func TestRepositoryAddedOnAnotherMachineReusesRecord(test *testing.T) {
	_, repositoryHandler, _, _, _, token := setupOctohubIntegration(test)
	ctx := context.Background()

	folder := filepath.Join(test.TempDir(), "meu-repositorio")
	if err := os.MkdirAll(folder, 0o755); err != nil {
		test.Fatal(err)
	}
	if err := runGitIn(folder, "init"); err != nil {
		test.Fatalf("unexpected error creating repository: %v", err)
	}
	topLevel, err := gitTopLevel(folder)
	if err != nil {
		test.Fatal(err)
	}

	registeredPath := `C:\Users\outro-computador\Projetos\meu-repositorio`
	existing := models.OctohubModel{UserID: 1, LocalPath: registeredPath, LastOpenedAt: time.Now()}
	if err := repositoryHandler.DataBase.Create(&existing).Error; err != nil {
		test.Fatal(err)
	}

	opened, err := repositoryHandler.save(ctx, 1, nil, topLevel)
	if err != nil {
		test.Fatalf("unexpected error adding repository: %v", err)
	}
	if opened.ID != existing.ID {
		test.Fatalf("expected the existing record %d to be reused, got %d", existing.ID, opened.ID)
	}
	if !samePath(opened.Path, topLevel) || !opened.Exists {
		test.Fatalf("expected the local path %q, got %+v", topLevel, opened)
	}

	var total int64
	repositoryHandler.DataBase.Model(&models.OctohubModel{}).Count(&total)
	if total != 1 {
		test.Fatalf("expected a single repository record, got %d", total)
	}

	var stored models.OctohubModel
	repositoryHandler.DataBase.First(&stored, existing.ID)
	if stored.LocalPath != registeredPath {
		test.Fatalf("the shared record must keep the original path, got %q", stored.LocalPath)
	}

	listed, err := repositoryHandler.ListRepositories(ctx, token)
	if err != nil || len(listed) != 1 || !samePath(listed[0].Path, topLevel) || !listed[0].Exists {
		test.Fatalf("expected the repository to resolve to this machine's folder, got %+v, err=%v", listed, err)
	}
}

package lynxmodelerHandlers

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"docker-manager-go/src/models"
)

func TestFolderAddedOnAnotherMachineReusesReference(test *testing.T) {
	handler, token := setupLynxModelerTest(test)
	userID, err := handler.authenticate(token)
	if err != nil {
		test.Fatal(err)
	}
	localFolder := filepath.Join(test.TempDir(), "modelos")
	if err := os.MkdirAll(localFolder, 0o755); err != nil {
		test.Fatal(err)
	}
	registeredPath := `C:\Users\outro-computador\Documents\modelos`
	reference := models.LynxModelerFolderModel{Path: registeredPath, UserID: userID, AddedAt: time.Now()}
	if err := handler.database().Create(&reference).Error; err != nil {
		test.Fatal(err)
	}

	relocated, err := handler.folderForPath(userID, localFolder)
	if err != nil || relocated == nil || relocated.ID != reference.ID {
		test.Fatalf("expected the existing reference to be reused, got %+v (%v)", relocated, err)
	}

	folders, err := handler.ListModelFolders(token)
	if err != nil || len(folders) != 1 || folders[0].ID != reference.ID || !folders[0].Exists || !samePath(folders[0].Path, localFolder) {
		test.Fatalf("expected the folder to resolve to this machine's path, got %+v (%v)", folders, err)
	}

	var stored models.LynxModelerFolderModel
	handler.database().First(&stored, reference.ID)
	if stored.Path != registeredPath {
		test.Fatalf("the shared reference must keep its original path, got %q", stored.Path)
	}

	if err := handler.RemoveModelFolder(token, reference.ID); err != nil {
		test.Fatal(err)
	}
	var mappings int64
	handler.database().Model(&models.MachinePathModel{}).Count(&mappings)
	if mappings != 0 {
		test.Fatalf("removing a folder must also forget its machine paths, got %d", mappings)
	}
}

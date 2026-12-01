package lynxmodelerHandlers

import (
	"bytes"
	"context"
	"encoding/hex"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/glebarez/sqlite"
	"github.com/wailsapp/wails/v3/pkg/application"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"

	authFunctions "docker-manager-go/src/auth/functions"
	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
	"docker-manager-go/src/models"
	"docker-manager-go/src/types"
)

const minimalDbm = `<?xml version="1.0" encoding="UTF-8"?>
<dbmodel pgmodeler-ver="0.9.4">
<table name="author"><schema name="public"/><position x="10" y="20"/>
	<column name="id" not-null="true"><type name="serial" length="0"/></column>
	<constraint name="author_pk" type="pk-constr" table="public.author"><columns names="id" ref-type="src-columns"/></constraint>
</table>
</dbmodel>`

func setupLynxModelerTest(test *testing.T) (*LynxModelerHandlerStruct, string) {
	test.Helper()
	if err := types.SetSessionKey(hex.EncodeToString(bytes.Repeat([]byte{0x42}, 32))); err != nil {
		test.Fatalf("unexpected error setting session key: %v", err)
	}
	dataBase, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		test.Fatalf("unexpected error opening sqlite: %v", err)
	}
	if err := dataBase.AutoMigrate(&models.UserModel{}, &models.LynxModelerRecentModel{}, &models.LynxModelerFolderModel{}, &models.MachinePathModel{}); err != nil {
		test.Fatalf("unexpected error migrating: %v", err)
	}
	sessionManager := authFunctions.NewManager(time.Hour)
	token, _, err := sessionManager.Create(1)
	if err != nil {
		test.Fatalf("unexpected error creating session: %v", err)
	}
	handler := NewLynxModelerHandler(dataBase, sessionManager, nil)
	handler.ServiceStartup(context.Background(), application.ServiceOptions{})
	return handler, token
}

func TestSaveOpenAndRecentModels(test *testing.T) {
	handler, token := setupLynxModelerTest(test)
	path := filepath.Join(test.TempDir(), "loja.lynx")
	model := lynxmodelerDtos.ModelDto{Name: "loja", Dialect: lynxmodelerDtos.DialectOracle}

	savedPath, err := handler.SaveModel(context.Background(), token, path, model)
	if err != nil || savedPath != path {
		test.Fatalf("unexpected save result %q: %v", savedPath, err)
	}
	opened, err := handler.OpenModelPath(token, path)
	if err != nil {
		test.Fatalf("unexpected open error: %v", err)
	}
	if opened.Model.Name != "loja" || opened.Model.Dialect != lynxmodelerDtos.DialectOracle || opened.Model.Tables == nil {
		test.Fatalf("unexpected opened model: %+v", opened.Model)
	}

	if _, err := handler.SaveModel(context.Background(), token, path, model); err != nil {
		test.Fatalf("unexpected second save error: %v", err)
	}
	recents, err := handler.ListRecentModels(token)
	if err != nil || len(recents) != 1 || !recents[0].Exists || recents[0].Path != path {
		test.Fatalf("expected a single existing recent model, got %+v (%v)", recents, err)
	}

	if err := os.Remove(path); err != nil {
		test.Fatalf("unexpected error removing file: %v", err)
	}
	recents, _ = handler.ListRecentModels(token)
	if recents[0].Exists {
		test.Error("removed files must be reported as missing")
	}
	if _, err := handler.OpenModelPath(token, path); err == nil || !strings.Contains(err.Error(), "não encontrado") {
		test.Errorf("expected not found error, got %v", err)
	}
	if err := handler.RemoveRecentModel(token, recents[0].ID); err != nil {
		test.Fatalf("unexpected remove error: %v", err)
	}
	if recents, _ = handler.ListRecentModels(token); len(recents) != 0 {
		test.Errorf("expected no recent models, got %+v", recents)
	}
}

func TestImportPgModelerFileUsesFileName(test *testing.T) {
	handler, _ := setupLynxModelerTest(test)
	path := filepath.Join(test.TempDir(), "biblioteca.dbm")
	if err := os.WriteFile(path, []byte(minimalDbm), 0o644); err != nil {
		test.Fatalf("unexpected error writing sample: %v", err)
	}
	result, err := handler.importPgModelerFile(path)
	if err != nil {
		test.Fatalf("unexpected import error: %v", err)
	}
	if result.Model.Name != "biblioteca" || len(result.Model.Tables) != 1 || result.SourcePath != path {
		test.Fatalf("unexpected import result: %+v", result)
	}
}

func TestGenerateDdlRequiresSession(test *testing.T) {
	handler, token := setupLynxModelerTest(test)
	model := lynxmodelerDtos.ModelDto{Name: "vazio", Dialect: lynxmodelerDtos.DialectPostgres}
	if _, err := handler.GenerateDdl("invalid", model); err == nil {
		test.Fatal("expected authentication error")
	}
	result, err := handler.GenerateDdl(token, model)
	if err != nil || !strings.Contains(result.Sql, "LynxModeler") {
		test.Fatalf("unexpected ddl result: %+v (%v)", result, err)
	}
	if _, err := handler.GetTypeCatalog(token, "sqlite"); err == nil {
		test.Error("expected unsupported dialect error")
	}
}

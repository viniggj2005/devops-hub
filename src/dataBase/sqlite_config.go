package database

import (
	"os"
	"fmt"
	"log"
	"path/filepath"

	"gorm.io/gorm"
	"github.com/glebarez/sqlite"
	"docker-manager-go/src/models"
)

const connectionPragmas = "_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)&_pragma=synchronous(NORMAL)"

var (
	DataBase *gorm.DB
	err      error
)

func DataBasePath() string {
	configDir, err := os.UserConfigDir()
	if err != nil {
		log.Fatalf("erro ao obter diretório de configuração do usuário: %v", err)
	}

	appDir := filepath.Join(configDir, "DockerManager")

	if err := os.MkdirAll(appDir, 0o700); err != nil {
		log.Fatalf("erro ao criar diretório do app: %v", err)
	}

	return filepath.Join(appDir, "secure.db")
}

func InitDb() {
	dsn := fmt.Sprintf("file:%s?%s", DataBasePath(), connectionPragmas)

	DataBase, err = gorm.Open(sqlite.Open(dsn), &gorm.Config{})
	if err != nil {
		log.Fatalf("erro ao abrir banco SQLite: %v", err)
	}

	if err := migrateDatabase(DataBase); err != nil {
		log.Fatalf("erro ao migrar banco: %v", err)
	}
}

func migrateDatabase(dataBase *gorm.DB) error {
	if err := migrateLegacyTalpadbNames(dataBase); err != nil {
		return fmt.Errorf("erro ao renomear dados do TalpaDB: %w", err)
	}
	if err := dataBase.AutoMigrate(
		&models.UserModel{},
		&models.OctohubModel{},
		&models.SshConnectionModel{},
		&models.GithubAccountModel{},
		&models.GitCredentialModel{},
		&models.ThemeProfileModel{},
		&models.GeneralConfigsModel{},
		&models.DockerCredentialsModel{},
		&models.TalpadbConnectionModel{},
		&models.TalpadbSavedQueryModel{},
		&models.VulpesCollectionModel{},
		&models.VulpesEnvironmentModel{},
		&models.TalpadbDiagramLayoutModel{},
		&models.LynxModelerRecentModel{},
		&models.LynxModelerFolderModel{},
		&models.MachinePathModel{},
	); err != nil {
		return fmt.Errorf("erro ao migrar modelos: %w", err)
	}
	if err := syncCheckConstraints(dataBase, &models.GeneralConfigsModel{}); err != nil {
		return fmt.Errorf("erro ao atualizar constraints: %w", err)
	}
	return nil
}

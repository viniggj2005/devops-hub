package machinePathsFunctions

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"docker-manager-go/src/models"
)

const (
	KindOctohubRepository = "octohub.repository"
	KindLynxModelerFolder = "lynxmodeler.folder"
	KindLynxModelerRecent = "lynxmodeler.recent"
	machineIDFileName     = "machine-id"
	applicationFolderName = "DockerManager"
	oneDrivePrefix        = "onedrive"
)

var homePattern = regexp.MustCompile(`(?i)^(?:[a-z]:[\\/]+users|/home|/users)[\\/]+[^\\/]+[\\/]+(.+)$`)

var (
	machineOnce sync.Once
	machineID   string
)

func applicationDirectory() (string, error) {
	configDirectory, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(configDirectory, applicationFolderName), nil
}

func loadMachineID() string {
	directory, err := applicationDirectory()
	if err != nil {
		return fallbackMachineID()
	}
	path := filepath.Join(directory, machineIDFileName)
	if content, readErr := os.ReadFile(path); readErr == nil {
		if stored := strings.TrimSpace(string(content)); stored != "" {
			return stored
		}
	}
	bytes := make([]byte, 16)
	if _, err := rand.Read(bytes); err != nil {
		return fallbackMachineID()
	}
	generated := hex.EncodeToString(bytes)
	if err := os.MkdirAll(directory, 0o700); err != nil {
		return generated
	}
	_ = os.WriteFile(path, []byte(generated), 0o600)
	return generated
}

func fallbackMachineID() string {
	name, _ := os.Hostname()
	return "host:" + strings.ToLower(name)
}

func MachineID() string {
	machineOnce.Do(func() { machineID = loadMachineID() })
	return machineID
}

func MachineName() string {
	name, err := os.Hostname()
	if err != nil {
		return ""
	}
	return name
}

func exists(path string) bool {
	if strings.TrimSpace(path) == "" {
		return false
	}
	_, err := os.Stat(path)
	return err == nil
}

func homeCandidates(path string, home string) []string {
	match := homePattern.FindStringSubmatch(filepath.Clean(path))
	if match == nil || home == "" {
		return nil
	}
	relative := filepath.FromSlash(strings.ReplaceAll(match[1], `\`, "/"))
	candidates := []string{filepath.Join(home, relative)}
	parts := strings.SplitN(relative, string(os.PathSeparator), 2)
	if !strings.HasPrefix(strings.ToLower(parts[0]), oneDrivePrefix) {
		return candidates
	}
	entries, err := os.ReadDir(home)
	if err != nil {
		return candidates
	}
	for _, entry := range entries {
		if !entry.IsDir() || !strings.HasPrefix(strings.ToLower(entry.Name()), oneDrivePrefix) || entry.Name() == parts[0] {
			continue
		}
		candidate := filepath.Join(home, entry.Name())
		if len(parts) > 1 {
			candidate = filepath.Join(candidate, parts[1])
		}
		candidates = append(candidates, candidate)
	}
	return candidates
}

func translateHomePathFrom(path string, home string) string {
	for _, candidate := range homeCandidates(path, home) {
		if exists(candidate) {
			return candidate
		}
	}
	return ""
}

func TranslateHomePath(path string) string {
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return translateHomePathFrom(path, home)
}

func find(dataBase *gorm.DB, userID uint, kind string, objectID uint) (*models.MachinePathModel, error) {
	var mapping models.MachinePathModel
	err := dataBase.
		Where("user_id = ? AND kind = ? AND object_id = ? AND machine_id = ?", userID, kind, objectID, MachineID()).
		First(&mapping).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &mapping, nil
}

func Remember(dataBase *gorm.DB, userID uint, kind string, objectID uint, path string) error {
	mapping := models.MachinePathModel{
		Kind:        kind,
		Path:        filepath.Clean(path),
		UserID:      userID,
		ObjectID:    objectID,
		MachineID:   MachineID(),
		MachineName: MachineName(),
	}
	return dataBase.Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "kind"}, {Name: "user_id"}, {Name: "object_id"}, {Name: "machine_id"}},
		DoUpdates: clause.AssignmentColumns([]string{"path", "machine_name", "updated_at"}),
	}).Create(&mapping).Error
}

func Forget(dataBase *gorm.DB, userID uint, kind string, objectID uint) error {
	return dataBase.
		Where("user_id = ? AND kind = ? AND object_id = ?", userID, kind, objectID).
		Delete(&models.MachinePathModel{}).Error
}

func Resolve(dataBase *gorm.DB, userID uint, kind string, objectID uint, registeredPath string) string {
	mapping, _ := find(dataBase, userID, kind, objectID)
	if mapping != nil && exists(mapping.Path) {
		return mapping.Path
	}
	if exists(registeredPath) {
		return registeredPath
	}
	if translated := TranslateHomePath(registeredPath); translated != "" {
		_ = Remember(dataBase, userID, kind, objectID, translated)
		return translated
	}
	if mapping != nil {
		return mapping.Path
	}
	return registeredPath
}

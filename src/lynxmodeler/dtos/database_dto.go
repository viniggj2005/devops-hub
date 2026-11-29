package lynxmodelerDtos

import "time"

type DatabaseTargetDto struct {
	Schemas      []string `json:"schemas"`
	Database     string   `json:"database"`
	ConnectionID uint     `json:"connectionId"`
}

type DatabaseDiffOptionsDto struct {
	KeepMissing        bool `json:"keepMissing"`
	DropMissingColumns bool `json:"dropMissingColumns"`
}

type DatabaseDiffResultDto struct {
	Sql     string          `json:"sql"`
	Issues  []IssueDto      `json:"issues"`
	Changes []DiffChangeDto `json:"changes"`
	Schemas []string        `json:"schemas"`
}

type ApplyResultDto struct {
	Error         string `json:"error,omitempty"`
	Executed      int    `json:"executed"`
	FailedSql     string `json:"failedSql,omitempty"`
	Statements    int    `json:"statements"`
	Transactional bool   `json:"transactional"`
}

type ModelFileDto struct {
	Name       string    `json:"name"`
	Path       string    `json:"path"`
	Kind       string    `json:"kind"`
	Tables     int       `json:"tables"`
	Folder     string    `json:"folder"`
	Invalid    bool      `json:"invalid"`
	Dialect    string    `json:"dialect,omitempty"`
	SizeBytes  int64     `json:"sizeBytes"`
	ModifiedAt time.Time `json:"modifiedAt"`
}

type ModelFolderDto struct {
	ID        uint           `json:"id"`
	Path      string         `json:"path"`
	Files     []ModelFileDto `json:"files"`
	Exists    bool           `json:"exists"`
	Truncated bool           `json:"truncated"`
}

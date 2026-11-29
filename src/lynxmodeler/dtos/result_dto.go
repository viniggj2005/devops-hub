package lynxmodelerDtos

import "time"

const (
	SeverityError   = "error"
	SeverityWarning = "warning"
)

type IssueDto struct {
	Code     string            `json:"code"`
	Table    string            `json:"table,omitempty"`
	Column   string            `json:"column,omitempty"`
	Params   map[string]string `json:"params,omitempty"`
	Severity string            `json:"severity"`
}

type OpenedModelDto struct {
	Path  string   `json:"path"`
	Model ModelDto `json:"model"`
}

type ImportResultDto struct {
	Model      ModelDto   `json:"model"`
	Issues     []IssueDto `json:"issues"`
	SourcePath string     `json:"sourcePath"`
}

type ConversionResultDto struct {
	Model  ModelDto   `json:"model"`
	Issues []IssueDto `json:"issues"`
}

type DdlResultDto struct {
	Sql    string     `json:"sql"`
	Issues []IssueDto `json:"issues"`
}

type DiffChangeDto struct {
	To       string `json:"to,omitempty"`
	Name     string `json:"name"`
	From     string `json:"from,omitempty"`
	Action   string `json:"action"`
	Object   string `json:"object"`
	Property string `json:"property,omitempty"`
}

type DiffResultDto struct {
	Sql     string          `json:"sql"`
	Issues  []IssueDto      `json:"issues"`
	Changes []DiffChangeDto `json:"changes"`
}

type DataTypeDto struct {
	Name     string `json:"name"`
	Scale    bool   `json:"scale"`
	Length   string `json:"length"`
	Category string `json:"category"`
}

type RecentModelDto struct {
	ID       uint      `json:"id"`
	Name     string    `json:"name"`
	Path     string    `json:"path"`
	Exists   bool      `json:"exists"`
	Dialect  string    `json:"dialect"`
	OpenedAt time.Time `json:"openedAt"`
}

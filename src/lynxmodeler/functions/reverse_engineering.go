package lynxmodelerFunctions

import (
	"context"
	"database/sql"
	"regexp"
	"strconv"
	"strings"

	"docker-manager-go/src/appErrors"
	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

type CatalogQuerier interface {
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

var errReverseUnsupported = appErrors.New("lynxmodeler.reverseUnsupported", "a engenharia reversa está disponível apenas para PostgreSQL, Oracle e MySQL/MariaDB (esta conexão é {engine})")

var sizedTypePattern = regexp.MustCompile(`^(.*?)\((\d+)(?:\s*,\s*(-?\d+))?(?:\s+(?:CHAR|BYTE))?\)(.*)$`)

var quotedIdentifierPattern = regexp.MustCompile(`^"((?:[^"]|"")+)"$`)

type reverseResult struct {
	issues      []lynxmodelerDtos.IssueDto
	model       lynxmodelerDtos.ModelDto
	tablesByKey map[string]int
}

func newReverseResult(dialect string, modelName string) *reverseResult {
	model := lynxmodelerDtos.ModelDto{Name: modelName, Dialect: dialect}
	NormalizeModel(&model)
	return &reverseResult{model: model, issues: []lynxmodelerDtos.IssueDto{}, tablesByKey: map[string]int{}}
}

func tableKeyOf(schema string, name string) string {
	return strings.ToLower(schema) + "\x00" + strings.ToLower(name)
}

func (result *reverseResult) addTable(table lynxmodelerDtos.TableDto) {
	result.tablesByKey[tableKeyOf(table.Schema, table.Name)] = len(result.model.Tables)
	result.model.Tables = append(result.model.Tables, table)
}

func (result *reverseResult) table(schema string, name string) *lynxmodelerDtos.TableDto {
	position, found := result.tablesByKey[tableKeyOf(schema, name)]
	if !found {
		return nil
	}
	return &result.model.Tables[position]
}

func (result *reverseResult) warn(code string, table string, params map[string]string) {
	result.issues = append(result.issues, lynxmodelerDtos.IssueDto{
		Code:     code,
		Table:    table,
		Params:   params,
		Severity: lynxmodelerDtos.SeverityWarning,
	})
}

func (result *reverseResult) finish() (lynxmodelerDtos.ModelDto, []lynxmodelerDtos.IssueDto) {
	NormalizeModel(&result.model)
	return result.model, result.issues
}

type parsedType struct {
	name       string
	scale      *int
	length     *int
	dimensions int
}

func parseSizedType(formatted string) parsedType {
	typeName := strings.TrimSpace(formatted)
	dimensions := 0
	for strings.HasSuffix(typeName, "[]") {
		dimensions++
		typeName = strings.TrimSpace(strings.TrimSuffix(typeName, "[]"))
	}
	parsed := parsedType{name: typeName, dimensions: dimensions}
	match := sizedTypePattern.FindStringSubmatch(typeName)
	if match == nil {
		return parsed
	}
	parsed.name = strings.TrimSpace(strings.TrimSpace(match[1]) + " " + strings.TrimSpace(match[4]))
	if length, err := strconv.Atoi(match[2]); err == nil {
		parsed.length = &length
	}
	if match[3] != "" {
		if scale, err := strconv.Atoi(match[3]); err == nil {
			parsed.scale = &scale
		}
	}
	return parsed
}

func unquoteIdentifier(element string) string {
	trimmed := strings.TrimSpace(element)
	if match := quotedIdentifierPattern.FindStringSubmatch(trimmed); match != nil {
		return strings.ReplaceAll(match[1], `""`, `"`)
	}
	return trimmed
}

func splitLines(value string) []string {
	if value == "" {
		return []string{}
	}
	return strings.Split(value, "\n")
}

func ReverseEngineer(ctx context.Context, db CatalogQuerier, dialectName string, modelName string, schemas []string) (lynxmodelerDtos.ModelDto, []lynxmodelerDtos.IssueDto, error) {
	switch dialectName {
	case lynxmodelerDtos.DialectPostgres:
		return reversePostgres(ctx, db, modelName, schemas)
	case lynxmodelerDtos.DialectOracle:
		return reverseOracle(ctx, db, modelName, schemas)
	case lynxmodelerDtos.DialectMysql:
		return reverseMysql(ctx, db, modelName)
	}
	return lynxmodelerDtos.ModelDto{}, nil, errReverseUnsupported.With("engine", dialectName)
}

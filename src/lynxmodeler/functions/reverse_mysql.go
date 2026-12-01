package lynxmodelerFunctions

import (
	"context"
	"database/sql"
	"regexp"
	"sort"
	"strconv"
	"strings"

	"docker-manager-go/src/appErrors"
	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

const mysqlVersionQuery = "SELECT VERSION(), COALESCE(DATABASE(), '')"

const mysqlTablesQuery = `SELECT t.TABLE_NAME, COALESCE(t.TABLE_COMMENT, '')
FROM information_schema.TABLES t
WHERE t.TABLE_SCHEMA = ? AND t.TABLE_TYPE = 'BASE TABLE'
ORDER BY t.TABLE_NAME`

const mysqlColumnsQuery = `SELECT c.TABLE_NAME, c.COLUMN_NAME, c.COLUMN_TYPE, c.IS_NULLABLE, c.COLUMN_DEFAULT,
       COALESCE(c.EXTRA, ''), COALESCE(c.COLUMN_COMMENT, '')
FROM information_schema.COLUMNS c
JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME AND t.TABLE_TYPE = 'BASE TABLE'
WHERE c.TABLE_SCHEMA = ?
ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION`

const mysqlKeysQuery = `SELECT tc.TABLE_NAME, tc.CONSTRAINT_NAME, tc.CONSTRAINT_TYPE, k.COLUMN_NAME,
       COALESCE(k.REFERENCED_TABLE_SCHEMA, ''), COALESCE(k.REFERENCED_TABLE_NAME, ''), COALESCE(k.REFERENCED_COLUMN_NAME, ''),
       COALESCE(r.DELETE_RULE, ''), COALESCE(r.UPDATE_RULE, '')
FROM information_schema.TABLE_CONSTRAINTS tc
JOIN information_schema.KEY_COLUMN_USAGE k
  ON k.CONSTRAINT_SCHEMA = tc.CONSTRAINT_SCHEMA AND k.CONSTRAINT_NAME = tc.CONSTRAINT_NAME AND k.TABLE_NAME = tc.TABLE_NAME
LEFT JOIN information_schema.REFERENTIAL_CONSTRAINTS r
  ON r.CONSTRAINT_SCHEMA = tc.CONSTRAINT_SCHEMA AND r.CONSTRAINT_NAME = tc.CONSTRAINT_NAME AND r.TABLE_NAME = tc.TABLE_NAME
WHERE tc.TABLE_SCHEMA = ? AND tc.CONSTRAINT_TYPE IN ('PRIMARY KEY', 'UNIQUE', 'FOREIGN KEY')
ORDER BY tc.TABLE_NAME, tc.CONSTRAINT_TYPE, tc.CONSTRAINT_NAME, k.ORDINAL_POSITION`

const mysqlChecksQuery = `SELECT tc.TABLE_NAME, cc.CONSTRAINT_NAME, cc.CHECK_CLAUSE
FROM information_schema.CHECK_CONSTRAINTS cc
JOIN information_schema.TABLE_CONSTRAINTS tc
  ON tc.CONSTRAINT_SCHEMA = cc.CONSTRAINT_SCHEMA AND tc.CONSTRAINT_NAME = cc.CONSTRAINT_NAME AND tc.CONSTRAINT_TYPE = 'CHECK'
WHERE cc.CONSTRAINT_SCHEMA = ?
ORDER BY tc.TABLE_NAME, cc.CONSTRAINT_NAME`

const mysqlIndexesQuery = `SELECT s.TABLE_NAME, s.INDEX_NAME, s.NON_UNIQUE, COALESCE(s.COLUMN_NAME, ''), s.INDEX_TYPE
FROM information_schema.STATISTICS s
WHERE s.TABLE_SCHEMA = ? AND s.INDEX_NAME <> 'PRIMARY'
ORDER BY s.TABLE_NAME, s.INDEX_NAME, s.SEQ_IN_INDEX`

const mysqlTriggersQuery = `SELECT t.EVENT_OBJECT_TABLE, t.TRIGGER_NAME, t.ACTION_TIMING, t.EVENT_MANIPULATION, t.ACTION_STATEMENT
FROM information_schema.TRIGGERS t
WHERE t.TRIGGER_SCHEMA = ? AND t.EVENT_OBJECT_SCHEMA = t.TRIGGER_SCHEMA
ORDER BY t.EVENT_OBJECT_TABLE, t.ACTION_TIMING, t.EVENT_MANIPULATION, t.ACTION_ORDER`

const (
	mysqlTypeBoolean   = "boolean"
	mysqlTypeJSON      = "json"
	mysqlAutoIncrement = "auto_increment"
)

var errMysqlNoDatabase = appErrors.New("lynxmodeler.mysqlNoDatabase", "a conexão MySQL/MariaDB não tem um banco selecionado")

var (
	mysqlColumnTypePattern = regexp.MustCompile(`^([a-z ]+?)(?:\((\d+)(?:,(\d+))?\))?((?:\s+(?:unsigned|signed|zerofill))*)$`)
	mysqlOnUpdatePattern   = regexp.MustCompile(`(?i)on update (\S+(?:\(\d*\))?)`)
	mysqlTimestampDefault  = regexp.MustCompile(`(?i)^(current_timestamp|now|localtimestamp)(\(\d*\))?$`)
	mysqlNumericLiteral    = regexp.MustCompile(`^-?\d+(\.\d+)?([eE][-+]?\d+)?$`)
	mysqlJSONValidCheck    = regexp.MustCompile("(?i)^\\(?\\s*json_valid\\(`([^`]+)`\\)\\s*\\)?$")
	mysqlIntegerTypes      = wordSet([]string{"tinyint", "smallint", "mediumint", "int", "integer", "bigint"})
	mysqlNumericTypes      = wordSet([]string{"tinyint", "smallint", "mediumint", "int", "integer", "bigint", "decimal", "numeric", "float", "double", "boolean", "year", "bit"})
	mysqlReferentialRules  = map[string]string{"NO ACTION": "", "RESTRICT": "RESTRICT", "CASCADE": "CASCADE", "SET NULL": "SET NULL", "SET DEFAULT": "SET DEFAULT"}
)

type mysqlColumnType struct {
	name     string
	scale    *int
	length   *int
	unsigned bool
	values   []string
	isEnum   bool
}

func parseMysqlEnumValues(body string) []string {
	values := []string{}
	var builder strings.Builder
	quoted := false
	for position := 0; position < len(body); position++ {
		character := body[position]
		switch {
		case quoted && character == '\'' && position+1 < len(body) && body[position+1] == '\'':
			builder.WriteByte('\'')
			position++
		case quoted && character == '\\' && position+1 < len(body):
			builder.WriteByte(body[position+1])
			position++
		case character == '\'':
			if quoted {
				values = append(values, builder.String())
				builder.Reset()
			}
			quoted = !quoted
		case quoted:
			builder.WriteByte(character)
		}
	}
	return values
}

func parseMysqlColumnType(columnType string) mysqlColumnType {
	normalized := strings.TrimSpace(columnType)
	lower := strings.ToLower(normalized)
	if strings.HasPrefix(lower, "enum(") && strings.HasSuffix(normalized, ")") {
		return mysqlColumnType{isEnum: true, values: parseMysqlEnumValues(normalized[len("enum(") : len(normalized)-1])}
	}
	match := mysqlColumnTypePattern.FindStringSubmatch(lower)
	if match == nil {
		return mysqlColumnType{name: normalized}
	}
	parsed := mysqlColumnType{name: strings.TrimSpace(match[1]), unsigned: strings.Contains(match[4], "unsigned")}
	if match[2] != "" {
		length, _ := strconv.Atoi(match[2])
		parsed.length = &length
	}
	if match[3] != "" {
		scale, _ := strconv.Atoi(match[3])
		parsed.scale = &scale
	}
	switch {
	case parsed.name == "tinyint" && parsed.length != nil && *parsed.length == 1 && !parsed.unsigned:
		return mysqlColumnType{name: mysqlTypeBoolean}
	case mysqlIntegerTypes[parsed.name], parsed.name == "year":
		parsed.length = nil
	}
	if parsed.name == "integer" {
		parsed.name = "int"
	}
	if parsed.unsigned && mysqlIntegerTypes[parsed.name] {
		parsed.name += " unsigned"
	}
	return parsed
}

func mysqlDefaultValue(raw sql.NullString, extra string, typeName string, mariadb bool) string {
	if !raw.Valid {
		return ""
	}
	value := strings.TrimSpace(raw.String)
	generated := strings.Contains(strings.ToUpper(extra), "DEFAULT_GENERATED")
	switch {
	case mariadb && strings.EqualFold(value, "NULL"):
		return ""
	case mariadb, mysqlTimestampDefault.MatchString(value):
	case generated:
		value = "(" + value + ")"
	case mysqlNumericTypes[strings.TrimSuffix(typeName, " unsigned")] && mysqlNumericLiteral.MatchString(value):
	case strings.HasPrefix(strings.ToLower(value), "b'"):
	default:
		value = mysqlLiteral(value)
	}
	if onUpdate := mysqlOnUpdatePattern.FindStringSubmatch(extra); onUpdate != nil {
		value += " ON UPDATE " + onUpdate[1]
	}
	return value
}

type mysqlReverse struct {
	result  *reverseResult
	schema  string
	mariadb bool
	enums   map[string]string
}

func (reverse *mysqlReverse) enumType(table string, column string, values []string) string {
	signature := strings.Join(values, "\x00")
	if name, known := reverse.enums[signature]; known {
		return name
	}
	name := table + "_" + column
	for suffix := 2; findUserType(reverse.result.model.Types, name) != nil; suffix++ {
		name = table + "_" + column + "_" + strconv.Itoa(suffix)
	}
	reverse.enums[signature] = name
	reverse.result.model.Types = append(reverse.result.model.Types, lynxmodelerDtos.UserTypeDto{
		ID:     NewID(),
		Kind:   lynxmodelerDtos.TypeKindEnum,
		Name:   name,
		Values: values,
	})
	return name
}

func reverseMysql(ctx context.Context, db CatalogQuerier, modelName string) (lynxmodelerDtos.ModelDto, []lynxmodelerDtos.IssueDto, error) {
	result := newReverseResult(lynxmodelerDtos.DialectMysql, modelName)
	var version, schema string
	if err := db.QueryRowContext(ctx, mysqlVersionQuery).Scan(&version, &schema); err != nil {
		return result.model, nil, err
	}
	if schema == "" {
		return result.model, nil, errMysqlNoDatabase
	}
	reverse := &mysqlReverse{
		result:  result,
		schema:  schema,
		mariadb: strings.Contains(strings.ToLower(version), "mariadb"),
		enums:   map[string]string{},
	}
	args := []any{schema}
	steps := []func(context.Context, CatalogQuerier, []any) error{
		reverse.tables,
		reverse.columns,
		reverse.keys,
		reverse.checks,
		reverse.indexes,
		reverse.triggers,
	}
	for _, step := range steps {
		if err := step(ctx, db, args); err != nil {
			return result.model, nil, err
		}
	}
	model, issues := result.finish()
	return model, issues, nil
}

func (reverse *mysqlReverse) tables(ctx context.Context, db CatalogQuerier, args []any) error {
	return scanEach(ctx, db, mysqlTablesQuery, args, func(rows *sql.Rows) error {
		var name, comment string
		if err := rows.Scan(&name, &comment); err != nil {
			return err
		}
		reverse.result.addTable(lynxmodelerDtos.TableDto{ID: NewID(), Name: name, Comment: comment})
		return nil
	})
}

func (reverse *mysqlReverse) columns(ctx context.Context, db CatalogQuerier, args []any) error {
	return scanEach(ctx, db, mysqlColumnsQuery, args, func(rows *sql.Rows) error {
		var tableName, name, columnType, nullable, extra, comment string
		var defaultValue sql.NullString
		if err := rows.Scan(&tableName, &name, &columnType, &nullable, &defaultValue, &extra, &comment); err != nil {
			return err
		}
		table := reverse.result.table("", tableName)
		if table == nil {
			return nil
		}
		parsed := parseMysqlColumnType(columnType)
		column := lynxmodelerDtos.ColumnDto{
			ID:       NewID(),
			Name:     name,
			Scale:    parsed.scale,
			Length:   parsed.length,
			NotNull:  strings.EqualFold(nullable, "NO"),
			Comment:  comment,
			Identity: strings.Contains(strings.ToLower(extra), mysqlAutoIncrement),
			DataType: parsed.name,
		}
		if parsed.isEnum {
			column.DataType = reverse.enumType(tableName, name, parsed.values)
		}
		if !column.Identity {
			column.DefaultValue = mysqlDefaultValue(defaultValue, extra, parsed.name, reverse.mariadb)
		}
		if strings.Contains(strings.ToUpper(extra), "GENERATED") && !strings.Contains(strings.ToUpper(extra), "DEFAULT_GENERATED") {
			reverse.result.warn("generatedColumn", tableName, map[string]string{"column": name})
		}
		table.Columns = append(table.Columns, column)
		return nil
	})
}

type mysqlKeyRow struct {
	kind            string
	columns         []string
	onDelete        string
	onUpdate        string
	referencedTable string
	referencedOwner string
	referenced      []string
}

func (reverse *mysqlReverse) keys(ctx context.Context, db CatalogQuerier, args []any) error {
	keysByTable := map[string]map[string]*mysqlKeyRow{}
	order := []string{}
	err := scanEach(ctx, db, mysqlKeysQuery, args, func(rows *sql.Rows) error {
		var tableName, name, kind, column, referencedSchema, referencedTable, referencedColumn, deleteRule, updateRule string
		if err := rows.Scan(&tableName, &name, &kind, &column, &referencedSchema, &referencedTable, &referencedColumn, &deleteRule, &updateRule); err != nil {
			return err
		}
		if keysByTable[tableName] == nil {
			keysByTable[tableName] = map[string]*mysqlKeyRow{}
		}
		key := keysByTable[tableName][name]
		if key == nil {
			key = &mysqlKeyRow{
				kind:            kind,
				onDelete:        mysqlReferentialRules[strings.ToUpper(deleteRule)],
				onUpdate:        mysqlReferentialRules[strings.ToUpper(updateRule)],
				referencedTable: referencedTable,
				referencedOwner: referencedSchema,
			}
			keysByTable[tableName][name] = key
			order = append(order, tableName+"\x00"+name)
		}
		key.columns = append(key.columns, column)
		if referencedColumn != "" {
			key.referenced = append(key.referenced, referencedColumn)
		}
		return nil
	})
	if err != nil {
		return err
	}
	for _, entry := range order {
		parts := strings.SplitN(entry, "\x00", 2)
		tableName, name := parts[0], parts[1]
		key := keysByTable[tableName][name]
		table := reverse.result.table("", tableName)
		if table == nil {
			continue
		}
		switch key.kind {
		case "PRIMARY KEY":
			table.PrimaryKey = &lynxmodelerDtos.PrimaryKeyDto{Name: tableName + "_pk", Columns: key.columns}
		case "UNIQUE":
			table.Uniques = append(table.Uniques, lynxmodelerDtos.UniqueConstraintDto{Name: name, Columns: key.columns})
		case "FOREIGN KEY":
			referenced := reverse.result.table("", key.referencedTable)
			if referenced == nil || !strings.EqualFold(key.referencedOwner, reverse.schema) {
				reverse.result.warn("foreignKeyOutsideScope", tableName, map[string]string{"constraint": name, "table": key.referencedOwner + "." + key.referencedTable})
				continue
			}
			table.ForeignKeys = append(table.ForeignKeys, lynxmodelerDtos.ForeignKeyDto{
				Name:              name,
				Columns:           key.columns,
				OnDelete:          key.onDelete,
				OnUpdate:          key.onUpdate,
				ReferencedTableID: referenced.ID,
				ReferencedColumns: key.referenced,
			})
		}
	}
	return nil
}

func (reverse *mysqlReverse) checks(ctx context.Context, db CatalogQuerier, args []any) error {
	err := scanEach(ctx, db, mysqlChecksQuery, args, func(rows *sql.Rows) error {
		var tableName, name, clause string
		if err := rows.Scan(&tableName, &name, &clause); err != nil {
			return err
		}
		table := reverse.result.table("", tableName)
		if table == nil {
			return nil
		}
		if match := mysqlJSONValidCheck.FindStringSubmatch(strings.TrimSpace(clause)); match != nil && reverse.mariadb {
			if column := findColumn(table, match[1]); column != nil && strings.Contains(column.DataType, "text") {
				column.DataType = mysqlTypeJSON
				return nil
			}
		}
		table.Checks = append(table.Checks, lynxmodelerDtos.CheckConstraintDto{Name: name, Expression: stripOuterParentheses(strings.TrimSpace(clause))})
		return nil
	})
	if err != nil {
		reverse.result.warn("checksSkipped", "", map[string]string{"error": err.Error()})
	}
	return nil
}

type mysqlIndexRow struct {
	unique  bool
	method  string
	columns []string
	skipped bool
}

func (reverse *mysqlReverse) indexes(ctx context.Context, db CatalogQuerier, args []any) error {
	indexesByTable := map[string]map[string]*mysqlIndexRow{}
	err := scanEach(ctx, db, mysqlIndexesQuery, args, func(rows *sql.Rows) error {
		var tableName, name, column, method string
		var nonUnique int
		if err := rows.Scan(&tableName, &name, &nonUnique, &column, &method); err != nil {
			return err
		}
		if indexesByTable[tableName] == nil {
			indexesByTable[tableName] = map[string]*mysqlIndexRow{}
		}
		index := indexesByTable[tableName][name]
		if index == nil {
			index = &mysqlIndexRow{unique: nonUnique == 0, method: strings.ToUpper(method)}
			indexesByTable[tableName][name] = index
		}
		if column == "" {
			index.skipped = true
		}
		index.columns = append(index.columns, column)
		return nil
	})
	if err != nil {
		return err
	}
	for tableName, indexes := range indexesByTable {
		table := reverse.result.table("", tableName)
		if table == nil {
			continue
		}
		constraintNames := map[string]bool{}
		for _, unique := range table.Uniques {
			constraintNames[strings.ToLower(unique.Name)] = true
		}
		for _, foreignKey := range table.ForeignKeys {
			constraintNames[strings.ToLower(foreignKey.Name)] = true
		}
		names := make([]string, 0, len(indexes))
		for name := range indexes {
			names = append(names, name)
		}
		sort.Strings(names)
		for _, name := range names {
			index := indexes[name]
			if constraintNames[strings.ToLower(name)] {
				continue
			}
			if index.skipped {
				reverse.result.warn("indexSkipped", tableName, map[string]string{"index": name})
				continue
			}
			method := index.method
			if method == mysqlBtreeMethod {
				method = ""
			}
			table.Indexes = append(table.Indexes, lynxmodelerDtos.IndexDto{Name: name, Method: method, Unique: index.unique, Columns: index.columns})
		}
	}
	return nil
}

func (reverse *mysqlReverse) triggers(ctx context.Context, db CatalogQuerier, args []any) error {
	return scanEach(ctx, db, mysqlTriggersQuery, args, func(rows *sql.Rows) error {
		var tableName, name, timing, event, body string
		if err := rows.Scan(&tableName, &name, &timing, &event, &body); err != nil {
			return err
		}
		table := reverse.result.table("", tableName)
		if table == nil {
			return nil
		}
		trigger := lynxmodelerDtos.TriggerDto{
			Name:    name,
			Body:    strings.TrimSpace(body),
			Events:  []string{event},
			Timing:  timing,
			ForEach: lynxmodelerDtos.TriggerForEachRow,
		}
		normalizeTrigger(&trigger)
		table.Triggers = append(table.Triggers, trigger)
		return nil
	})
}

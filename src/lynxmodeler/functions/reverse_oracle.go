package lynxmodelerFunctions

import (
	"context"
	"database/sql"
	"regexp"
	"strings"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

const oracleCurrentSchemaQuery = "SELECT SYS_CONTEXT('USERENV', 'CURRENT_SCHEMA') FROM DUAL"

const oracleTablesQuery = `SELECT t.table_name, c.comments
FROM all_tables t
LEFT JOIN all_tab_comments c ON c.owner = t.owner AND c.table_name = t.table_name
WHERE t.owner = :1 AND t.nested = 'NO' AND t.secondary = 'N' AND t.dropped = 'NO'
  AND (t.iot_type IS NULL OR t.iot_type = 'IOT')
  AND NOT EXISTS (SELECT 1 FROM all_mviews m WHERE m.owner = t.owner AND m.mview_name = t.table_name)
ORDER BY t.table_name`

const oracleColumnsQuery = `SELECT c.table_name, c.column_name, c.data_type, c.data_length, c.data_precision, c.data_scale,
       c.char_length, c.nullable, c.virtual_column, %s, cm.comments, c.data_default
FROM all_tab_cols c
LEFT JOIN all_col_comments cm ON cm.owner = c.owner AND cm.table_name = c.table_name AND cm.column_name = c.column_name
WHERE c.owner = :1 AND c.hidden_column = 'NO'
ORDER BY c.table_name, c.column_id`

const oracleConstraintsQuery = `SELECT c.table_name, c.constraint_name, c.constraint_type, c.delete_rule, c.index_name,
       (SELECT LISTAGG(cc.column_name, CHR(10)) WITHIN GROUP (ORDER BY cc.position)
          FROM all_cons_columns cc WHERE cc.owner = c.owner AND cc.constraint_name = c.constraint_name),
       rc.owner, rc.table_name,
       (SELECT LISTAGG(rcc.column_name, CHR(10)) WITHIN GROUP (ORDER BY rcc.position)
          FROM all_cons_columns rcc WHERE rcc.owner = rc.owner AND rcc.constraint_name = rc.constraint_name),
       c.search_condition, c.deferrable, c.deferred
FROM all_constraints c
LEFT JOIN all_constraints rc ON rc.owner = c.r_owner AND rc.constraint_name = c.r_constraint_name
WHERE c.owner = :1 AND c.constraint_type IN ('P', 'U', 'R', 'C')
ORDER BY c.table_name, DECODE(c.constraint_type, 'P', 0, 'U', 1, 'R', 2, 3), c.constraint_name`

const oracleIndexesQuery = `SELECT i.table_name, i.index_name, i.uniqueness, i.index_type,
       (SELECT LISTAGG(ic.column_name, CHR(10)) WITHIN GROUP (ORDER BY ic.column_position)
          FROM all_ind_columns ic WHERE ic.index_owner = i.owner AND ic.index_name = i.index_name)
FROM all_indexes i
WHERE i.table_owner = :1 AND i.index_type IN ('NORMAL', 'BITMAP', 'FUNCTION-BASED NORMAL', 'FUNCTION-BASED BITMAP')
ORDER BY i.table_name, i.index_name`

const oracleSequencesQuery = `SELECT s.sequence_name, TO_CHAR(s.min_value), TO_CHAR(s.max_value), s.increment_by, s.cycle_flag, s.cache_size
FROM all_sequences s
WHERE s.sequence_owner = :1 AND s.sequence_name NOT LIKE 'ISEQ$$%'
ORDER BY s.sequence_name`

const oracleDefaultMaxValue = "9999999999999999999999999999"

var oracleSizePattern = regexp.MustCompile(`\(\d+\)`)

var oracleReferentialActions = map[string]string{
	"NO ACTION": "",
	"CASCADE":   "CASCADE",
	"SET NULL":  "SET NULL",
}

type oracleColumnRow struct {
	scale      sql.NullInt64
	length     sql.NullInt64
	comment    sql.NullString
	nullable   string
	virtual    string
	identity   string
	precision  sql.NullInt64
	dataType   string
	charLength sql.NullInt64
	defaultSql sql.NullString
}

func positiveInt(value sql.NullInt64) *int {
	if !value.Valid || value.Int64 <= 0 {
		return nil
	}
	converted := int(value.Int64)
	return &converted
}

func oracleColumnType(row oracleColumnRow) parsedType {
	dataType := strings.TrimSpace(row.dataType)
	upper := strings.ToUpper(dataType)
	switch {
	case strings.HasPrefix(upper, "INTERVAL"):
		return parsedType{name: oracleSizePattern.ReplaceAllString(upper, "")}
	case strings.HasPrefix(upper, "TIMESTAMP"):
		return parseSizedType(upper)
	}
	switch upper {
	case "VARCHAR2", "CHAR", "NVARCHAR2", "NCHAR":
		if length := positiveInt(row.charLength); length != nil {
			return parsedType{name: upper, length: length}
		}
		return parsedType{name: upper, length: positiveInt(row.length)}
	case "RAW":
		return parsedType{name: upper, length: positiveInt(row.length)}
	case "FLOAT":
		return parsedType{name: upper, length: positiveInt(row.precision)}
	case "NUMBER":
		precision := positiveInt(row.precision)
		if precision == nil && row.scale.Valid && row.scale.Int64 == 0 {
			integerPrecision := 38
			return parsedType{name: upper, length: &integerPrecision}
		}
		parsed := parsedType{name: upper, length: precision}
		if precision != nil && row.scale.Valid && row.scale.Int64 != 0 {
			scale := int(row.scale.Int64)
			parsed.scale = &scale
		}
		return parsed
	}
	return parsedType{name: upper}
}

func oracleOwner(ctx context.Context, db CatalogQuerier, schemas []string) (string, error) {
	if len(schemas) > 0 && strings.TrimSpace(schemas[0]) != "" {
		return strings.TrimSpace(schemas[0]), nil
	}
	var owner string
	err := db.QueryRowContext(ctx, oracleCurrentSchemaQuery).Scan(&owner)
	return owner, err
}

func reverseOracle(ctx context.Context, db CatalogQuerier, modelName string, schemas []string) (lynxmodelerDtos.ModelDto, []lynxmodelerDtos.IssueDto, error) {
	result := newReverseResult(lynxmodelerDtos.DialectOracle, modelName)
	owner, err := oracleOwner(ctx, db, schemas)
	if err != nil {
		return result.model, nil, err
	}
	args := []any{owner}
	steps := []func(context.Context, CatalogQuerier, []any, *reverseResult) error{
		reverseOracleTables,
		reverseOracleColumns,
		reverseOracleConstraints,
		reverseOracleSequences,
		reverseOracleTriggers,
	}
	for _, step := range steps {
		if err := step(ctx, db, args, result); err != nil {
			return result.model, nil, err
		}
	}
	model, issues := result.finish()
	return model, issues, nil
}

func reverseOracleTables(ctx context.Context, db CatalogQuerier, args []any, result *reverseResult) error {
	return scanEach(ctx, db, oracleTablesQuery, args, func(rows *sql.Rows) error {
		var name string
		var comment sql.NullString
		if err := rows.Scan(&name, &comment); err != nil {
			return err
		}
		result.addTable(lynxmodelerDtos.TableDto{ID: NewID(), Name: name, Comment: comment.String})
		return nil
	})
}

func reverseOracleColumns(ctx context.Context, db CatalogQuerier, args []any, result *reverseResult) error {
	scan := func(rows *sql.Rows) error {
		var row oracleColumnRow
		var tableName, name string
		if err := rows.Scan(&tableName, &name, &row.dataType, &row.length, &row.precision, &row.scale,
			&row.charLength, &row.nullable, &row.virtual, &row.identity, &row.comment, &row.defaultSql); err != nil {
			return err
		}
		table := result.table("", tableName)
		if table == nil || row.virtual == "YES" {
			return nil
		}
		parsed := oracleColumnType(row)
		column := lynxmodelerDtos.ColumnDto{
			ID:           NewID(),
			Name:         name,
			Scale:        parsed.scale,
			Length:       parsed.length,
			NotNull:      row.nullable == "N",
			Comment:      row.comment.String,
			Identity:     row.identity == "YES",
			DataType:     parsed.name,
			DefaultValue: strings.TrimSpace(row.defaultSql.String),
		}
		if column.Identity {
			column.DefaultValue = ""
		}
		table.Columns = append(table.Columns, column)
		return nil
	}
	err := scanEach(ctx, db, strings.Replace(oracleColumnsQuery, "%s", "c.identity_column", 1), args, scan)
	if err == nil {
		return nil
	}
	for tableIndex := range result.model.Tables {
		result.model.Tables[tableIndex].Columns = nil
	}
	return scanEach(ctx, db, strings.Replace(oracleColumnsQuery, "%s", "'NO'", 1), args, scan)
}

func isOracleNotNullCheck(condition string) bool {
	return strings.HasPrefix(condition, `"`) && strings.HasSuffix(condition, `" IS NOT NULL`) && strings.Count(condition, `"`) == 2
}

func reverseOracleConstraints(ctx context.Context, db CatalogQuerier, args []any, result *reverseResult) error {
	backingIndexes := map[string]bool{}
	err := scanEach(ctx, db, oracleConstraintsQuery, args, func(rows *sql.Rows) error {
		var tableName, name, kind string
		var deleteRule, indexName, columns, targetOwner, targetTable, targetColumns, condition, deferrable, deferred sql.NullString
		if err := rows.Scan(&tableName, &name, &kind, &deleteRule, &indexName, &columns, &targetOwner, &targetTable,
			&targetColumns, &condition, &deferrable, &deferred); err != nil {
			return err
		}
		isDeferrable := strings.EqualFold(deferrable.String, "DEFERRABLE")
		isDeferred := isDeferrable && strings.EqualFold(deferred.String, "DEFERRED")
		table := result.table("", tableName)
		if table == nil {
			return nil
		}
		if indexName.Valid {
			backingIndexes[indexName.String] = true
		}
		switch kind {
		case "P":
			table.PrimaryKey = &lynxmodelerDtos.PrimaryKeyDto{Name: name, Columns: splitLines(columns.String), Deferrable: isDeferrable, InitiallyDeferred: isDeferred}
		case "U":
			table.Uniques = append(table.Uniques, lynxmodelerDtos.UniqueConstraintDto{Name: name, Columns: splitLines(columns.String), Deferrable: isDeferrable, InitiallyDeferred: isDeferred})
		case "C":
			expression := strings.TrimSpace(condition.String)
			if expression != "" && !isOracleNotNullCheck(expression) {
				table.Checks = append(table.Checks, lynxmodelerDtos.CheckConstraintDto{Name: name, Expression: expression})
			}
		case "R":
			owner, _ := args[0].(string)
			referenced := result.table("", targetTable.String)
			if referenced == nil || !strings.EqualFold(targetOwner.String, owner) {
				result.warn("foreignKeyOutsideScope", tableName, map[string]string{"constraint": name, "table": displayName(targetOwner.String, targetTable.String)})
				return nil
			}
			table.ForeignKeys = append(table.ForeignKeys, lynxmodelerDtos.ForeignKeyDto{
				Name:              name,
				Columns:           splitLines(columns.String),
				OnDelete:          oracleReferentialActions[deleteRule.String],
				Deferrable:        isDeferrable,
				InitiallyDeferred: isDeferred,
				ReferencedTableID: referenced.ID,
				ReferencedColumns: splitLines(targetColumns.String),
			})
		}
		return nil
	})
	if err != nil {
		return err
	}
	return reverseOracleIndexes(ctx, db, args, result, backingIndexes)
}

func reverseOracleIndexes(ctx context.Context, db CatalogQuerier, args []any, result *reverseResult, backingIndexes map[string]bool) error {
	return scanEach(ctx, db, oracleIndexesQuery, args, func(rows *sql.Rows) error {
		var columns sql.NullString
		var tableName, name, uniqueness, indexType string
		if err := rows.Scan(&tableName, &name, &uniqueness, &indexType, &columns); err != nil {
			return err
		}
		table := result.table("", tableName)
		if table == nil || backingIndexes[name] {
			return nil
		}
		if strings.HasPrefix(indexType, "FUNCTION-BASED") {
			result.warn("indexSkipped", tableName, map[string]string{"index": name})
			return nil
		}
		method := ""
		if indexType == "BITMAP" {
			method = "BITMAP"
		}
		table.Indexes = append(table.Indexes, lynxmodelerDtos.IndexDto{
			Name:    name,
			Method:  method,
			Unique:  uniqueness == "UNIQUE",
			Columns: splitLines(columns.String),
		})
		return nil
	})
}

func reverseOracleSequences(ctx context.Context, db CatalogQuerier, args []any, result *reverseResult) error {
	return scanEach(ctx, db, oracleSequencesQuery, args, func(rows *sql.Rows) error {
		var increment, cache int64
		var name, minimum, maximum, cycle string
		if err := rows.Scan(&name, &minimum, &maximum, &increment, &cycle, &cache); err != nil {
			return err
		}
		sequence := lynxmodelerDtos.SequenceDto{
			ID:        NewID(),
			Name:      name,
			Cycle:     cycle == "Y",
			Cache:     cache,
			Start:     1,
			MinValue:  minimum,
			MaxValue:  maximum,
			Increment: increment,
		}
		if minimum == "1" {
			sequence.MinValue = ""
		}
		if maximum == oracleDefaultMaxValue {
			sequence.MaxValue = ""
		}
		if cache <= 1 {
			sequence.Cache = 0
		}
		result.model.Sequences = append(result.model.Sequences, sequence)
		return nil
	})
}

package lynxmodelerFunctions

import (
	"context"
	"database/sql"
	"math"
	"strconv"
	"strings"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

const postgresSchemasQuery = `SELECT n.nspname
FROM pg_catalog.pg_namespace n
WHERE n.nspname NOT LIKE 'pg\_%' AND n.nspname <> 'information_schema'
ORDER BY n.nspname`

const postgresTablesQuery = `SELECT n.nspname, c.relname, COALESCE(pg_catalog.obj_description(c.oid, 'pg_class'), '')
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind IN ('r', 'p') AND NOT c.relispartition AND n.nspname::text = ANY($1::text[])
ORDER BY n.nspname, c.relname`

const postgresColumnsQuery = `SELECT n.nspname, c.relname, a.attname,
       pg_catalog.format_type(a.atttypid, a.atttypmod),
       a.attnotnull, a.attidentity::text <> '',
       COALESCE(pg_catalog.pg_get_expr(d.adbin, d.adrelid), ''),
       COALESCE(pg_catalog.col_description(a.attrelid, a.attnum), ''),
       et.typtype::text, etn.nspname, et.typname, t.typcategory::text = 'A',
       COALESCE(pg_catalog.pg_get_serial_sequence(pg_catalog.format('%I.%I', n.nspname, c.relname), a.attname), '')
FROM pg_catalog.pg_attribute a
JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
JOIN pg_catalog.pg_type t ON t.oid = a.atttypid
JOIN pg_catalog.pg_type et ON et.oid = CASE WHEN t.typcategory = 'A' AND t.typelem <> 0 THEN t.typelem ELSE t.oid END
JOIN pg_catalog.pg_namespace etn ON etn.oid = et.typnamespace
LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
WHERE a.attnum > 0 AND NOT a.attisdropped AND c.relkind IN ('r', 'p') AND NOT c.relispartition AND n.nspname::text = ANY($1::text[])
ORDER BY n.nspname, c.relname, a.attnum`

const postgresConstraintsQuery = `SELECT n.nspname, c.relname, con.conname, con.contype::text,
       COALESCE((SELECT pg_catalog.string_agg(a.attname, chr(10) ORDER BY k.ordinal)
          FROM unnest(con.conkey) WITH ORDINALITY k(attnum, ordinal)
          JOIN pg_catalog.pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = k.attnum), ''),
       COALESCE(rn.nspname, ''), COALESCE(rc.relname, ''),
       COALESCE((SELECT pg_catalog.string_agg(a.attname, chr(10) ORDER BY k.ordinal)
          FROM unnest(con.confkey) WITH ORDINALITY k(attnum, ordinal)
          JOIN pg_catalog.pg_attribute a ON a.attrelid = con.confrelid AND a.attnum = k.attnum), ''),
       con.confdeltype::text, con.confupdtype::text,
       CASE WHEN con.contype IN ('c', 'x') THEN pg_catalog.pg_get_constraintdef(con.oid, true) ELSE '' END,
       con.condeferrable, con.condeferred, con.confmatchtype::text,
       COALESCE(pg_catalog.obj_description(con.oid, 'pg_constraint'), '')
FROM pg_catalog.pg_constraint con
JOIN pg_catalog.pg_class c ON c.oid = con.conrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
LEFT JOIN pg_catalog.pg_class rc ON rc.oid = con.confrelid
LEFT JOIN pg_catalog.pg_namespace rn ON rn.oid = rc.relnamespace
WHERE con.contype IN ('p', 'u', 'f', 'c', 'x') AND c.relkind IN ('r', 'p') AND NOT c.relispartition AND n.nspname::text = ANY($1::text[])
ORDER BY n.nspname, c.relname, con.conname`

const postgresIndexesQuery = `SELECT n.nspname, c.relname, ic.relname, i.indisunique, am.amname,
       (SELECT pg_catalog.string_agg(pg_catalog.pg_get_indexdef(i.indexrelid, k, true), chr(10) ORDER BY k)
          FROM pg_catalog.generate_series(1, i.indnatts) k),
       COALESCE(pg_catalog.pg_get_expr(i.indpred, i.indrelid, true), ''),
       pg_catalog.pg_get_indexdef(i.indexrelid)
FROM pg_catalog.pg_index i
JOIN pg_catalog.pg_class ic ON ic.oid = i.indexrelid
JOIN pg_catalog.pg_class c ON c.oid = i.indrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
JOIN pg_catalog.pg_am am ON am.oid = ic.relam
WHERE c.relkind IN ('r', 'p') AND NOT c.relispartition AND NOT i.indisprimary AND n.nspname::text = ANY($1::text[])
  AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint con WHERE con.conindid = i.indexrelid AND con.contype IN ('p', 'u', 'x'))
ORDER BY n.nspname, c.relname, ic.relname`

const postgresSequencesQuery = `SELECT n.nspname, c.relname, s.seqstart, s.seqincrement, s.seqmin::text, s.seqmax::text, s.seqcache, s.seqcycle
FROM pg_catalog.pg_sequence s
JOIN pg_catalog.pg_class c ON c.oid = s.seqrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname::text = ANY($1::text[])
  AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_depend d
    WHERE d.objid = c.oid AND d.classid = 'pg_catalog.pg_class'::regclass AND d.deptype IN ('a', 'i'))
ORDER BY n.nspname, c.relname`

const postgresEnumsQuery = `SELECT n.nspname, t.typname, COALESCE(pg_catalog.obj_description(t.oid, 'pg_type'), ''), e.enumlabel
FROM pg_catalog.pg_type t
JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
JOIN pg_catalog.pg_enum e ON e.enumtypid = t.oid
WHERE t.typtype = 'e' AND n.nspname::text = ANY($1::text[])
ORDER BY n.nspname, t.typname, e.enumsortorder`

const postgresDomainsQuery = `SELECT n.nspname, t.typname, pg_catalog.format_type(t.typbasetype, t.typtypmod), t.typnotnull,
       COALESCE(t.typdefault, ''), COALESCE(pg_catalog.obj_description(t.oid, 'pg_type'), ''),
       COALESCE((SELECT pg_catalog.pg_get_constraintdef(con.oid, true) FROM pg_catalog.pg_constraint con
          WHERE con.contypid = t.oid AND con.contype = 'c' ORDER BY con.conname LIMIT 1), '')
FROM pg_catalog.pg_type t
JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
WHERE t.typtype = 'd' AND n.nspname::text = ANY($1::text[])
ORDER BY n.nspname, t.typname`

const postgresCompositesQuery = `SELECT n.nspname, t.typname, COALESCE(pg_catalog.obj_description(t.oid, 'pg_type'), ''),
       a.attname, pg_catalog.format_type(a.atttypid, a.atttypmod)
FROM pg_catalog.pg_type t
JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
JOIN pg_catalog.pg_class c ON c.oid = t.typrelid AND c.relkind = 'c'
JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
WHERE t.typtype = 'c' AND n.nspname::text = ANY($1::text[])
ORDER BY n.nspname, t.typname, a.attnum`

var postgresSerialTypes = map[string]string{
	"integer":  "serial",
	"bigint":   "bigserial",
	"smallint": "smallserial",
}

var postgresReferentialActions = map[string]string{
	"a": "",
	"r": "RESTRICT",
	"c": "CASCADE",
	"n": "SET NULL",
	"d": "SET DEFAULT",
}

var postgresMatchTypes = map[string]string{"f": lynxmodelerDtos.MatchFull}

var postgresUserTypeKinds = map[string]bool{"e": true, "d": true, "c": true}

var postgresSystemSchemas = map[string]bool{"pg_catalog": true, "information_schema": true}

func postgresTypeReference(schema string, name string) string {
	if schema == lynxmodelerDtos.DefaultPostgresSchema {
		return name
	}
	return schema + "." + name
}

func parsePostgresType(formatted string) parsedType {
	parsed := parseSizedType(formatted)
	if alias, known := typeAliases[strings.ToLower(parsed.name)]; known {
		parsed.name = alias
	}
	if datetimeTypes[strings.ToLower(parsed.name)] {
		parsed.scale = nil
	}
	return parsed
}

func stripConstraintWrapper(definition string, keyword string) string {
	expression := strings.TrimSpace(definition)
	expression = strings.TrimSuffix(expression, " NOT VALID")
	if strings.HasPrefix(strings.ToUpper(expression), keyword+" (") && strings.HasSuffix(expression, ")") {
		expression = expression[len(keyword)+2 : len(expression)-1]
	}
	return strings.TrimSpace(expression)
}

func PostgresSchemas(ctx context.Context, db CatalogQuerier) ([]string, error) {
	rows, err := db.QueryContext(ctx, postgresSchemasQuery)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	schemas := []string{}
	for rows.Next() {
		var schema string
		if err := rows.Scan(&schema); err != nil {
			return nil, err
		}
		schemas = append(schemas, schema)
	}
	return schemas, rows.Err()
}

func scanEach(ctx context.Context, db CatalogQuerier, query string, args []any, scan func(rows *sql.Rows) error) error {
	rows, err := db.QueryContext(ctx, query, args...)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		if err := scan(rows); err != nil {
			return err
		}
	}
	return rows.Err()
}

func reversePostgres(ctx context.Context, db CatalogQuerier, modelName string, schemas []string) (lynxmodelerDtos.ModelDto, []lynxmodelerDtos.IssueDto, error) {
	result := newReverseResult(lynxmodelerDtos.DialectPostgres, modelName)
	existing, err := PostgresSchemas(ctx, db)
	if err != nil {
		return result.model, nil, err
	}
	scope := existing
	if len(schemas) > 0 {
		available := wordSet(existing)
		scope = []string{}
		for _, schema := range schemas {
			if available[schema] {
				scope = append(scope, schema)
			}
		}
	}
	for _, schema := range scope {
		if schema != lynxmodelerDtos.DefaultPostgresSchema {
			result.model.Schemas = append(result.model.Schemas, schema)
		}
	}
	if len(scope) == 0 {
		model, issues := result.finish()
		return model, issues, nil
	}
	args := []any{scope}
	steps := []func(context.Context, CatalogQuerier, []any, *reverseResult) error{
		reversePostgresEnums,
		reversePostgresDomains,
		reversePostgresComposites,
		reversePostgresSequences,
		reversePostgresTables,
		reversePostgresColumns,
		reversePostgresConstraints,
		reversePostgresIndexes,
		reversePostgresTriggers,
		reversePostgresRules,
	}
	for _, step := range steps {
		if err := step(ctx, db, args, result); err != nil {
			return result.model, nil, err
		}
	}
	model, issues := result.finish()
	return model, issues, nil
}

func reversePostgresEnums(ctx context.Context, db CatalogQuerier, args []any, result *reverseResult) error {
	positions := map[string]int{}
	return scanEach(ctx, db, postgresEnumsQuery, args, func(rows *sql.Rows) error {
		var schema, name, comment, label string
		if err := rows.Scan(&schema, &name, &comment, &label); err != nil {
			return err
		}
		key := tableKeyOf(schema, name)
		position, known := positions[key]
		if !known {
			position = len(result.model.Types)
			positions[key] = position
			result.model.Types = append(result.model.Types, lynxmodelerDtos.UserTypeDto{
				ID:      NewID(),
				Kind:    lynxmodelerDtos.TypeKindEnum,
				Name:    name,
				Schema:  schema,
				Values:  []string{},
				Comment: comment,
			})
		}
		result.model.Types[position].Values = append(result.model.Types[position].Values, label)
		return nil
	})
}

func reversePostgresDomains(ctx context.Context, db CatalogQuerier, args []any, result *reverseResult) error {
	return scanEach(ctx, db, postgresDomainsQuery, args, func(rows *sql.Rows) error {
		var notNull bool
		var schema, name, baseType, defaultValue, comment, check string
		if err := rows.Scan(&schema, &name, &baseType, &notNull, &defaultValue, &comment, &check); err != nil {
			return err
		}
		parsed := parsePostgresType(baseType)
		result.model.Types = append(result.model.Types, lynxmodelerDtos.UserTypeDto{
			ID:           NewID(),
			Kind:         lynxmodelerDtos.TypeKindDomain,
			Name:         name,
			Check:        stripConstraintWrapper(check, "CHECK"),
			Scale:        parsed.scale,
			Length:       parsed.length,
			Schema:       schema,
			NotNull:      notNull,
			Comment:      comment,
			BaseType:     parsed.name,
			DefaultValue: defaultValue,
		})
		return nil
	})
}

func reversePostgresComposites(ctx context.Context, db CatalogQuerier, args []any, result *reverseResult) error {
	positions := map[string]int{}
	return scanEach(ctx, db, postgresCompositesQuery, args, func(rows *sql.Rows) error {
		var schema, name, comment, attributeName, attributeType string
		if err := rows.Scan(&schema, &name, &comment, &attributeName, &attributeType); err != nil {
			return err
		}
		key := tableKeyOf(schema, name)
		position, known := positions[key]
		if !known {
			position = len(result.model.Types)
			positions[key] = position
			result.model.Types = append(result.model.Types, lynxmodelerDtos.UserTypeDto{
				ID:         NewID(),
				Kind:       lynxmodelerDtos.TypeKindComposite,
				Name:       name,
				Schema:     schema,
				Comment:    comment,
				Attributes: []lynxmodelerDtos.TypeAttributeDto{},
			})
		}
		parsed := parsePostgresType(attributeType)
		result.model.Types[position].Attributes = append(result.model.Types[position].Attributes, lynxmodelerDtos.TypeAttributeDto{
			ID:       NewID(),
			Name:     attributeName,
			Scale:    parsed.scale,
			Length:   parsed.length,
			DataType: parsed.name,
		})
		return nil
	})
}

func defaultSequenceLimit(value string, increment int64, minimum bool) string {
	ascending := increment > 0
	defaults := []string{"1", strconv.FormatInt(math.MaxInt64, 10), strconv.FormatInt(math.MaxInt32, 10), strconv.FormatInt(math.MaxInt16, 10)}
	if !ascending {
		defaults = []string{"-1", strconv.FormatInt(math.MinInt64, 10), strconv.FormatInt(math.MinInt32, 10), strconv.FormatInt(math.MinInt16, 10)}
	}
	if minimum == ascending && value == defaults[0] {
		return ""
	}
	if minimum != ascending {
		for _, limit := range defaults[1:] {
			if value == limit {
				return ""
			}
		}
	}
	return value
}

func reversePostgresSequences(ctx context.Context, db CatalogQuerier, args []any, result *reverseResult) error {
	return scanEach(ctx, db, postgresSequencesQuery, args, func(rows *sql.Rows) error {
		var cycle bool
		var start, increment, cache int64
		var schema, name, minimum, maximum string
		if err := rows.Scan(&schema, &name, &start, &increment, &minimum, &maximum, &cache, &cycle); err != nil {
			return err
		}
		if cache <= 1 {
			cache = 0
		}
		result.model.Sequences = append(result.model.Sequences, lynxmodelerDtos.SequenceDto{
			ID:        NewID(),
			Name:      name,
			Cycle:     cycle,
			Cache:     cache,
			Start:     start,
			Schema:    schema,
			MinValue:  defaultSequenceLimit(minimum, increment, true),
			MaxValue:  defaultSequenceLimit(maximum, increment, false),
			Increment: increment,
		})
		return nil
	})
}

func reversePostgresTables(ctx context.Context, db CatalogQuerier, args []any, result *reverseResult) error {
	return scanEach(ctx, db, postgresTablesQuery, args, func(rows *sql.Rows) error {
		var schema, name, comment string
		if err := rows.Scan(&schema, &name, &comment); err != nil {
			return err
		}
		result.addTable(lynxmodelerDtos.TableDto{ID: NewID(), Name: name, Schema: schema, Comment: comment})
		return nil
	})
}

func reversePostgresColumns(ctx context.Context, db CatalogQuerier, args []any, result *reverseResult) error {
	return scanEach(ctx, db, postgresColumnsQuery, args, func(rows *sql.Rows) error {
		var notNull, identity, isArray bool
		var schema, tableName, name, formatted, defaultValue, comment string
		var typeKind, typeSchema, typeName, ownedSequence string
		if err := rows.Scan(&schema, &tableName, &name, &formatted, &notNull, &identity, &defaultValue, &comment,
			&typeKind, &typeSchema, &typeName, &isArray, &ownedSequence); err != nil {
			return err
		}
		table := result.table(schema, tableName)
		if table == nil {
			return nil
		}
		parsed := parsePostgresType(formatted)
		if postgresUserTypeKinds[typeKind] && !postgresSystemSchemas[typeSchema] {
			parsed = parsedType{name: postgresTypeReference(typeSchema, typeName), dimensions: parsed.dimensions}
		}
		column := lynxmodelerDtos.ColumnDto{
			ID:           NewID(),
			Name:         name,
			Scale:        parsed.scale,
			Length:       parsed.length,
			NotNull:      notNull,
			Comment:      comment,
			Identity:     identity,
			DataType:     parsed.name,
			Dimensions:   parsed.dimensions,
			DefaultValue: defaultValue,
		}
		if identity {
			column.DefaultValue = ""
		}
		serialType, serializable := postgresSerialTypes[parsed.name]
		if !identity && !isArray && serializable && ownedSequence != "" && strings.HasPrefix(strings.ToLower(defaultValue), "nextval(") {
			column.DataType = serialType
			column.DefaultValue = ""
		}
		table.Columns = append(table.Columns, column)
		return nil
	})
}

func reversePostgresConstraints(ctx context.Context, db CatalogQuerier, args []any, result *reverseResult) error {
	return scanEach(ctx, db, postgresConstraintsQuery, args, func(rows *sql.Rows) error {
		var deferrable, initiallyDeferred bool
		var schema, tableName, name, kind, columns, matchType, comment string
		var targetSchema, targetTable, targetColumns, deleteAction, updateAction, definition string
		if err := rows.Scan(&schema, &tableName, &name, &kind, &columns, &targetSchema, &targetTable, &targetColumns,
			&deleteAction, &updateAction, &definition, &deferrable, &initiallyDeferred, &matchType, &comment); err != nil {
			return err
		}
		table := result.table(schema, tableName)
		if table == nil {
			return nil
		}
		switch kind {
		case "p":
			table.PrimaryKey = &lynxmodelerDtos.PrimaryKeyDto{Name: name, Columns: splitLines(columns), Comment: comment, Deferrable: deferrable, InitiallyDeferred: initiallyDeferred}
		case "u":
			table.Uniques = append(table.Uniques, lynxmodelerDtos.UniqueConstraintDto{Name: name, Columns: splitLines(columns), Comment: comment, Deferrable: deferrable, InitiallyDeferred: initiallyDeferred})
		case "c":
			table.Checks = append(table.Checks, lynxmodelerDtos.CheckConstraintDto{Name: name, Comment: comment, Expression: stripConstraintWrapper(definition, "CHECK")})
		case "x":
			exclude, parsed := parseExcludeDefinition(definition)
			if !parsed {
				result.warn("constraintNotSupported", tableName, map[string]string{"constraint": name, "type": "EXCLUDE"})
				return nil
			}
			exclude.Name, exclude.Comment = name, comment
			exclude.Deferrable, exclude.InitiallyDeferred = deferrable, initiallyDeferred
			table.Excludes = append(table.Excludes, exclude)
		case "f":
			referenced := result.table(targetSchema, targetTable)
			if referenced == nil {
				result.warn("foreignKeyOutsideScope", tableName, map[string]string{"constraint": name, "table": displayName(targetSchema, targetTable)})
				return nil
			}
			table.ForeignKeys = append(table.ForeignKeys, lynxmodelerDtos.ForeignKeyDto{
				Name:              name,
				Columns:           splitLines(columns),
				Match:             postgresMatchTypes[matchType],
				Comment:           comment,
				OnDelete:          postgresReferentialActions[deleteAction],
				OnUpdate:          postgresReferentialActions[updateAction],
				Deferrable:        deferrable,
				InitiallyDeferred: initiallyDeferred,
				ReferencedTableID: referenced.ID,
				ReferencedColumns: splitLines(targetColumns),
			})
		}
		return nil
	})
}

func reversePostgresIndexes(ctx context.Context, db CatalogQuerier, args []any, result *reverseResult) error {
	return scanEach(ctx, db, postgresIndexesQuery, args, func(rows *sql.Rows) error {
		var unique bool
		var elements sql.NullString
		var schema, tableName, name, method, where, definition string
		if err := rows.Scan(&schema, &tableName, &name, &unique, &method, &elements, &where, &definition); err != nil {
			return err
		}
		table := result.table(schema, tableName)
		if table == nil {
			return nil
		}
		columns := splitLines(elements.String)
		for position, element := range columns {
			columns[position] = unquoteIdentifier(element)
		}
		if strings.EqualFold(method, "btree") {
			method = ""
		}
		table.Indexes = append(table.Indexes, lynxmodelerDtos.IndexDto{
			Name:              name,
			Where:             stripOuterParentheses(strings.TrimSpace(where)),
			Method:            method,
			Unique:            unique,
			Columns:           columns,
			CatalogDefinition: definition,
		})
		return nil
	})
}

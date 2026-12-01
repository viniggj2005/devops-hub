package lynxmodelerFunctions

import (
	"regexp"
	"sort"
	"strings"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

var castPattern = regexp.MustCompile(`::\s*"?[a-z_][a-z0-9_."]*(?:\s+(?:varying|precision|with(?:out)?\s+time\s+zone))?(?:\(\d+(?:\s*,\s*\d+)?\))?(?:\[\])*`)

var whitespacePattern = regexp.MustCompile(`\s+`)

var currentTimestampAliases = map[string]string{
	"now()":                   "now()",
	"current_timestamp":       "now()",
	"current_timestamp()":     "now()",
	"transaction_timestamp()": "now()",
	"systimestamp":            "systimestamp",
	"sysdate":                 "sysdate",
}

var defaultTypeLengths = map[string]map[string]int{
	lynxmodelerDtos.DialectPostgres: {"char": 1, "bit": 1},
	lynxmodelerDtos.DialectMysql:    {"char": 1, "bit": 1, "binary": 1, "decimal": 10},
	lynxmodelerDtos.DialectOracle:   {"CHAR": 1, "NCHAR": 1, "TIMESTAMP": 6, "TIMESTAMP WITH TIME ZONE": 6, "TIMESTAMP WITH LOCAL TIME ZONE": 6, "FLOAT": 126},
}

var oracleIntegerAliases = wordSet([]string{"INTEGER", "INT", "SMALLINT"})

type databaseAligner struct {
	types    []lynxmodelerDtos.UserTypeDto
	dialect  string
	options  lynxmodelerDtos.DatabaseDiffOptionsDto
	keepOnly bool
}

func objectKey(dialect string, schema string, name string) string {
	if dialect == lynxmodelerDtos.DialectOracle || dialect == lynxmodelerDtos.DialectMysql {
		return strings.ToLower(name)
	}
	if schema == "" {
		schema = lynxmodelerDtos.DefaultPostgresSchema
	}
	return tableKeyOf(schema, name)
}

func stripOuterParentheses(value string) string {
	for strings.HasPrefix(value, "(") && strings.HasSuffix(value, ")") {
		depth := 0
		balanced := true
		for position, character := range value {
			switch character {
			case '(':
				depth++
			case ')':
				depth--
			}
			if depth == 0 && position < len(value)-1 {
				balanced = false
				break
			}
		}
		if !balanced {
			return value
		}
		value = strings.TrimSpace(value[1 : len(value)-1])
	}
	return value
}

func normalizedDefault(value string) string {
	normalized := strings.ToLower(strings.TrimSpace(value))
	normalized = castPattern.ReplaceAllString(normalized, "")
	normalized = stripOuterParentheses(strings.TrimSpace(normalized))
	normalized = whitespacePattern.ReplaceAllString(normalized, " ")
	if alias, known := currentTimestampAliases[normalized]; known {
		return alias
	}
	return normalized
}

func normalizedExpression(value string) string {
	normalized := strings.ToLower(value)
	normalized = castPattern.ReplaceAllString(normalized, "")
	return strings.NewReplacer("(", "", ")", "", `"`, "", " ", "", "\n", "", "\t", "", "\r", "").Replace(normalized)
}

func (aligner *databaseAligner) userTypeKey(dataType string) string {
	userType := findUserType(aligner.types, dataType)
	if userType == nil {
		return ""
	}
	return objectKey(aligner.dialect, userType.Schema, userType.Name)
}

func (aligner *databaseAligner) canonicalType(dataType string, length *int, scale *int) (string, int, int) {
	typeName := whitespacePattern.ReplaceAllString(strings.TrimSpace(dataType), " ")
	if aligner.dialect == lynxmodelerDtos.DialectOracle {
		typeName = strings.ToUpper(typeName)
		if oracleIntegerAliases[typeName] {
			return "NUMBER", 38, -1
		}
	} else if aligner.dialect == lynxmodelerDtos.DialectMysql {
		typeName = strings.ToLower(typeName)
		if alias, known := mysqlTypeAliases[typeName]; known {
			typeName = alias
		}
	} else {
		typeName = strings.TrimPrefix(strings.ToLower(typeName), lynxmodelerDtos.DefaultPostgresSchema+".")
		if alias, known := typeAliases[typeName]; known {
			typeName = alias
		}
	}
	lengthValue, scaleValue := -1, -1
	if length != nil {
		lengthValue = *length
	} else if fallback, known := defaultTypeLengths[aligner.dialect][typeName]; known {
		lengthValue = fallback
	}
	if scale != nil && *scale != 0 {
		scaleValue = *scale
	}
	return typeName, lengthValue, scaleValue
}

func (aligner *databaseAligner) sameType(databaseType string, databaseLength *int, databaseScale *int, modelType string, modelLength *int, modelScale *int) bool {
	if matched, isEnum := aligner.sameEnum(databaseType, modelType); isEnum {
		return matched
	}
	if databaseKey, modelKey := aligner.userTypeKey(databaseType), aligner.userTypeKey(modelType); databaseKey != "" || modelKey != "" {
		return databaseKey == modelKey
	}
	databaseName, databaseLengthValue, databaseScaleValue := aligner.canonicalType(databaseType, databaseLength, databaseScale)
	modelName, modelLengthValue, modelScaleValue := aligner.canonicalType(modelType, modelLength, modelScale)
	return databaseName == modelName && databaseLengthValue == modelLengthValue && databaseScaleValue == modelScaleValue
}

func (aligner *databaseAligner) alignColumns(database *lynxmodelerDtos.TableDto, model *lynxmodelerDtos.TableDto) {
	modelColumns := make(map[string]*lynxmodelerDtos.ColumnDto, len(model.Columns))
	for columnIndex := range model.Columns {
		modelColumns[strings.ToLower(model.Columns[columnIndex].Name)] = &model.Columns[columnIndex]
	}
	kept := make([]lynxmodelerDtos.ColumnDto, 0, len(database.Columns))
	for _, column := range database.Columns {
		match, found := modelColumns[strings.ToLower(column.Name)]
		if !found {
			if !aligner.keepOnly {
				kept = append(kept, column)
			}
			continue
		}
		column.ID = match.ID
		column.Name = match.Name
		if column.Dimensions == match.Dimensions && aligner.sameType(column.DataType, column.Length, column.Scale, match.DataType, match.Length, match.Scale) {
			column.Scale, column.Length, column.DataType = match.Scale, match.Length, match.DataType
		}
		if aligner.sameDefault(column.DefaultValue, match.DefaultValue) {
			column.DefaultValue = match.DefaultValue
		}
		if strings.TrimSpace(column.Comment) == strings.TrimSpace(match.Comment) {
			column.Comment = match.Comment
		}
		kept = append(kept, column)
	}
	database.Columns = kept
}

func sameColumnSet(first []string, second []string) bool {
	if len(first) != len(second) {
		return false
	}
	for position := range first {
		if !strings.EqualFold(strings.TrimSpace(first[position]), strings.TrimSpace(second[position])) {
			return false
		}
	}
	return true
}

func (aligner *databaseAligner) alignConstraints(database *lynxmodelerDtos.TableDto, model *lynxmodelerDtos.TableDto, tableIDs map[string]string) {
	aligner.moveUniqueIndexes(database, model)
	if database.PrimaryKey != nil && model.PrimaryKey != nil && sameColumnSet(database.PrimaryKey.Columns, model.PrimaryKey.Columns) {
		database.PrimaryKey.Name, database.PrimaryKey.Columns = model.PrimaryKey.Name, model.PrimaryKey.Columns
	} else if database.PrimaryKey != nil && (model.PrimaryKey == nil || len(model.PrimaryKey.Columns) == 0) && aligner.keepOnly {
		database.PrimaryKey = nil
	}

	uniques := make([]lynxmodelerDtos.UniqueConstraintDto, 0, len(database.Uniques))
	for _, unique := range database.Uniques {
		matched := false
		for _, candidate := range model.Uniques {
			if strings.EqualFold(candidate.Name, unique.Name) || sameColumnSet(candidate.Columns, unique.Columns) {
				if sameColumnSet(candidate.Columns, unique.Columns) {
					unique.Name, unique.Columns = candidate.Name, candidate.Columns
				}
				matched = true
				break
			}
		}
		if matched || !aligner.keepOnly {
			uniques = append(uniques, unique)
		}
	}
	database.Uniques = uniques

	checks := make([]lynxmodelerDtos.CheckConstraintDto, 0, len(database.Checks))
	for _, check := range database.Checks {
		matched := false
		for _, candidate := range model.Checks {
			sameExpression := aligner.sameExpression(check.Expression, candidate.Expression)
			if strings.EqualFold(candidate.Name, check.Name) || sameExpression {
				if sameExpression {
					check.Name, check.Expression = candidate.Name, candidate.Expression
				}
				matched = true
				break
			}
		}
		if matched || !aligner.keepOnly {
			checks = append(checks, check)
		}
	}
	database.Checks = checks

	excludes := make([]lynxmodelerDtos.ExcludeConstraintDto, 0, len(database.Excludes))
	for _, exclude := range database.Excludes {
		matched := false
		for _, candidate := range model.Excludes {
			sameShape := comparableExclude(candidate) == comparableExclude(exclude)
			if strings.EqualFold(candidate.Name, exclude.Name) || sameShape {
				if sameShape {
					comment := exclude.Comment
					exclude = candidate
					exclude.Comment = comment
				}
				matched = true
				break
			}
		}
		if matched || !aligner.keepOnly {
			excludes = append(excludes, exclude)
		}
	}
	database.Excludes = excludes

	foreignKeys := make([]lynxmodelerDtos.ForeignKeyDto, 0, len(database.ForeignKeys))
	for _, foreignKey := range database.ForeignKeys {
		referencedID, referencedKnown := tableIDs[foreignKey.ReferencedTableID]
		if !referencedKnown {
			if !aligner.keepOnly {
				foreignKeys = append(foreignKeys, foreignKey)
			}
			continue
		}
		foreignKey.ReferencedTableID = referencedID
		matched := false
		for _, candidate := range model.ForeignKeys {
			sameShape := candidate.ReferencedTableID == referencedID &&
				sameColumnSet(candidate.Columns, foreignKey.Columns) &&
				sameColumnSet(candidate.ReferencedColumns, foreignKey.ReferencedColumns)
			if strings.EqualFold(candidate.Name, foreignKey.Name) || sameShape {
				if sameShape {
					foreignKey.Name = candidate.Name
					foreignKey.Columns = candidate.Columns
					foreignKey.ReferencedColumns = candidate.ReferencedColumns
				}
				if aligner.dialect == lynxmodelerDtos.DialectMysql && equivalentMysqlAction(foreignKey.OnDelete, candidate.OnDelete) {
					foreignKey.OnDelete = candidate.OnDelete
				}
				if aligner.dialect == lynxmodelerDtos.DialectMysql && equivalentMysqlAction(foreignKey.OnUpdate, candidate.OnUpdate) {
					foreignKey.OnUpdate = candidate.OnUpdate
				}
				matched = true
				break
			}
		}
		if matched || !aligner.keepOnly {
			foreignKeys = append(foreignKeys, foreignKey)
		}
	}
	database.ForeignKeys = foreignKeys

	indexes := make([]lynxmodelerDtos.IndexDto, 0, len(database.Indexes))
	for _, index := range database.Indexes {
		matched := false
		for _, candidate := range model.Indexes {
			if indexDefinition(candidate) != "" && strings.EqualFold(candidate.Name, index.Name) {
				if sameIndexDefinition(index.CatalogDefinition, candidate.Definition) {
					index = candidate
				}
				matched = true
				break
			}
			sameShape := candidate.Unique == index.Unique && sameColumnSet(candidate.Columns, index.Columns)
			if strings.EqualFold(candidate.Name, index.Name) || sameShape {
				if sameShape {
					index.Name = candidate.Name
					index.Columns = candidate.Columns
				}
				if equivalentIndexMethod(index.Method, candidate.Method) {
					index.Method = candidate.Method
				}
				if normalizedExpression(index.Where) == normalizedExpression(candidate.Where) {
					index.Where = candidate.Where
				}
				matched = true
				break
			}
		}
		if matched || !aligner.keepOnly {
			indexes = append(indexes, index)
		}
	}
	database.Indexes = indexes
}

func (aligner *databaseAligner) alignTriggers(database *lynxmodelerDtos.TableDto, model *lynxmodelerDtos.TableDto) {
	modelTriggers := triggersByName(model.Triggers)
	triggers := make([]lynxmodelerDtos.TriggerDto, 0, len(database.Triggers))
	for _, trigger := range database.Triggers {
		candidate, matched := modelTriggers[strings.ToLower(trigger.Name)]
		if matched && !triggerChanged(nil, trigger, candidate) {
			comment := trigger.Comment
			trigger = candidate
			trigger.Comment = comment
		}
		if matched || !aligner.keepOnly {
			triggers = append(triggers, trigger)
		}
	}
	database.Triggers = triggers
}

func (aligner *databaseAligner) alignRules(database *lynxmodelerDtos.TableDto, model *lynxmodelerDtos.TableDto) {
	modelRules := rulesByName(model.Rules)
	rules := make([]lynxmodelerDtos.RuleDto, 0, len(database.Rules))
	for _, rule := range database.Rules {
		candidate, matched := modelRules[strings.ToLower(rule.Name)]
		if matched && !ruleChanged(rule, candidate) {
			comment := rule.Comment
			rule = candidate
			rule.Comment = comment
		}
		if matched || !aligner.keepOnly {
			rules = append(rules, rule)
		}
	}
	database.Rules = rules
}

func equivalentIndexMethod(first string, second string) bool {
	normalize := func(method string) string {
		normalized := strings.ToUpper(strings.TrimSpace(method))
		if normalized == "BTREE" || normalized == "NORMAL" {
			return ""
		}
		return normalized
	}
	return normalize(first) == normalize(second)
}

func (aligner *databaseAligner) alignTypes(database []lynxmodelerDtos.UserTypeDto, model []lynxmodelerDtos.UserTypeDto) []lynxmodelerDtos.UserTypeDto {
	modelTypes := make(map[string]*lynxmodelerDtos.UserTypeDto, len(model))
	for typeIndex := range model {
		modelTypes[objectKey(aligner.dialect, model[typeIndex].Schema, model[typeIndex].Name)] = &model[typeIndex]
	}
	kept := make([]lynxmodelerDtos.UserTypeDto, 0, len(database))
	for _, userType := range database {
		match, found := modelTypes[objectKey(aligner.dialect, userType.Schema, userType.Name)]
		if !found {
			if !aligner.options.KeepMissing {
				kept = append(kept, userType)
			}
			continue
		}
		userType.ID = match.ID
		userType.Name = match.Name
		userType.Schema = match.Schema
		if aligner.sameType(userType.BaseType, userType.Length, userType.Scale, match.BaseType, match.Length, match.Scale) {
			userType.BaseType, userType.Length, userType.Scale = match.BaseType, match.Length, match.Scale
		}
		if normalizedExpression(userType.Check) == normalizedExpression(match.Check) {
			userType.Check = match.Check
		}
		if normalizedDefault(userType.DefaultValue) == normalizedDefault(match.DefaultValue) {
			userType.DefaultValue = match.DefaultValue
		}
		if strings.TrimSpace(userType.Comment) == strings.TrimSpace(match.Comment) {
			userType.Comment = match.Comment
		}
		modelAttributes := map[string]lynxmodelerDtos.TypeAttributeDto{}
		for _, attribute := range match.Attributes {
			modelAttributes[strings.ToLower(attribute.Name)] = attribute
		}
		for attributeIndex := range userType.Attributes {
			attribute := &userType.Attributes[attributeIndex]
			candidate, known := modelAttributes[strings.ToLower(attribute.Name)]
			if !known {
				continue
			}
			attribute.ID = candidate.ID
			attribute.Name = candidate.Name
			if aligner.sameType(attribute.DataType, attribute.Length, attribute.Scale, candidate.DataType, candidate.Length, candidate.Scale) {
				attribute.DataType, attribute.Length, attribute.Scale = candidate.DataType, candidate.Length, candidate.Scale
			}
		}
		kept = append(kept, userType)
	}
	return kept
}

func (aligner *databaseAligner) alignSequences(database []lynxmodelerDtos.SequenceDto, model []lynxmodelerDtos.SequenceDto) []lynxmodelerDtos.SequenceDto {
	modelSequences := make(map[string]lynxmodelerDtos.SequenceDto, len(model))
	for _, sequence := range model {
		modelSequences[objectKey(aligner.dialect, sequence.Schema, sequence.Name)] = sequence
	}
	kept := make([]lynxmodelerDtos.SequenceDto, 0, len(database))
	for _, sequence := range database {
		match, found := modelSequences[objectKey(aligner.dialect, sequence.Schema, sequence.Name)]
		if !found {
			if !aligner.options.KeepMissing {
				kept = append(kept, sequence)
			}
			continue
		}
		sequence.ID = match.ID
		sequence.Name = match.Name
		sequence.Schema = match.Schema
		if match.Cache <= 1 {
			sequence.Cache = match.Cache
		}
		kept = append(kept, sequence)
	}
	return kept
}

func AlignDatabaseModel(database lynxmodelerDtos.ModelDto, current lynxmodelerDtos.ModelDto, options lynxmodelerDtos.DatabaseDiffOptionsDto) lynxmodelerDtos.ModelDto {
	aligned := cloneModel(database)
	restoreCatalogDefinitions(&aligned, database)
	NormalizeModel(&aligned)
	NormalizeModel(&current)
	if current.Dialect == lynxmodelerDtos.DialectMysql {
		renameCollidingEnums(&aligned, current.Types)
	}
	aligner := &databaseAligner{
		types:    append(append([]lynxmodelerDtos.UserTypeDto{}, current.Types...), aligned.Types...),
		dialect:  current.Dialect,
		options:  options,
		keepOnly: options.KeepMissing && !options.DropMissingColumns,
	}
	aligned.Name = current.Name

	modelTables := make(map[string]*lynxmodelerDtos.TableDto, len(current.Tables))
	for tableIndex := range current.Tables {
		table := &current.Tables[tableIndex]
		modelTables[objectKey(current.Dialect, table.Schema, table.Name)] = table
	}
	tableIDs := map[string]string{}
	matches := map[string]*lynxmodelerDtos.TableDto{}
	tables := make([]lynxmodelerDtos.TableDto, 0, len(aligned.Tables))
	for _, table := range aligned.Tables {
		match, found := modelTables[objectKey(current.Dialect, table.Schema, table.Name)]
		if !found {
			if !options.KeepMissing {
				tableIDs[table.ID] = table.ID
				tables = append(tables, table)
			}
			continue
		}
		tableIDs[table.ID] = match.ID
		matches[match.ID] = match
		table.ID = match.ID
		table.Name = match.Name
		table.Schema = match.Schema
		if strings.TrimSpace(table.Comment) == strings.TrimSpace(match.Comment) {
			table.Comment = match.Comment
		}
		tables = append(tables, table)
	}
	for tableIndex := range tables {
		table := &tables[tableIndex]
		match, matched := matches[table.ID]
		if !matched {
			for foreignKeyIndex := range table.ForeignKeys {
				foreignKey := &table.ForeignKeys[foreignKeyIndex]
				if referencedID, known := tableIDs[foreignKey.ReferencedTableID]; known {
					foreignKey.ReferencedTableID = referencedID
				}
			}
			continue
		}
		aligner.alignColumns(table, match)
		aligner.alignConstraints(table, match, tableIDs)
		aligner.alignTriggers(table, match)
		aligner.alignRules(table, match)
	}
	aligned.Tables = tables
	if current.Dialect == lynxmodelerDtos.DialectMysql {
		aligned.Types = mysqlAlignedTypes(aligned.Types, current.Types)
	} else {
		aligned.Types = aligner.alignTypes(aligned.Types, current.Types)
	}
	aligned.Sequences = aligner.alignSequences(aligned.Sequences, current.Sequences)

	if options.KeepMissing {
		currentSchemas := wordSet(modelSchemas(current))
		schemas := make([]string, 0, len(aligned.Schemas))
		for _, schema := range aligned.Schemas {
			if currentSchemas[schema] {
				schemas = append(schemas, schema)
			}
		}
		aligned.Schemas = schemas
	}
	aligned.Layout = current.Layout
	aligned.Preserved = []lynxmodelerDtos.PreservedObjectDto{}
	return aligned
}

func DatabaseScopeSchemas(model lynxmodelerDtos.ModelDto) []string {
	if model.Dialect != lynxmodelerDtos.DialectPostgres {
		return []string{}
	}
	schemas := append([]string{lynxmodelerDtos.DefaultPostgresSchema}, modelSchemas(model)...)
	sort.Strings(schemas)
	return schemas
}

package lynxmodelerFunctions

import (
	"strconv"
	"strings"

	"docker-manager-go/src/appErrors"
	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

const (
	diffAdded   = "added"
	diffRemoved = "removed"
	diffChanged = "changed"
	diffRenamed = "renamed"
)

const (
	objectType       = "type"
	objectRule       = "rule"
	objectIndex      = "index"
	objectExclude    = "exclude"
	objectCheck      = "check"
	objectTable      = "table"
	objectTrigger    = "trigger"
	objectColumn     = "column"
	objectSchema     = "schema"
	objectUnique     = "unique"
	objectSequence   = "sequence"
	objectPrimaryKey = "primaryKey"
	objectForeignKey = "foreignKey"
)

var errDiffDialectMismatch = appErrors.New("lynxmodeler.diffDialectMismatch", "os modelos usam dialetos diferentes ({from} e {to}); converta um deles antes de comparar")

type tablePair struct {
	base    *lynxmodelerDtos.TableDto
	current *lynxmodelerDtos.TableDto
	renames map[string]string
}

type migrationWriter struct {
	*ddlWriter
	base          lynxmodelerDtos.ModelDto
	pairs         []tablePair
	issues        []lynxmodelerDtos.IssueDto
	current       lynxmodelerDtos.ModelDto
	changes       []lynxmodelerDtos.DiffChangeDto
	addedTables   []*lynxmodelerDtos.TableDto
	removedTables []*lynxmodelerDtos.TableDto
	renamesByID   map[string]map[string]string
}

func displayName(schema string, name string) string {
	if schema == "" || schema == lynxmodelerDtos.DefaultPostgresSchema {
		return name
	}
	return schema + "." + name
}

func tableDisplayName(table *lynxmodelerDtos.TableDto) string {
	return displayName(table.Schema, table.Name)
}

func (writer *migrationWriter) record(action string, object string, name string, property string, from string, to string) {
	writer.changes = append(writer.changes, lynxmodelerDtos.DiffChangeDto{
		To:       to,
		Name:     name,
		From:     from,
		Action:   action,
		Object:   object,
		Property: property,
	})
}

func (writer *migrationWriter) warn(code string, table string, column string, params map[string]string) {
	writer.issues = append(writer.issues, lynxmodelerDtos.IssueDto{
		Code:     code,
		Table:    table,
		Column:   column,
		Params:   params,
		Severity: lynxmodelerDtos.SeverityWarning,
	})
}

func (writer *migrationWriter) alterTable(table *lynxmodelerDtos.TableDto) string {
	return "ALTER TABLE " + writer.dialect.QualifiedName(table.Schema, table.Name)
}

func sameNames(first []string, second []string) bool {
	if len(first) != len(second) {
		return false
	}
	for nameIndex := range first {
		if !strings.EqualFold(first[nameIndex], second[nameIndex]) {
			return false
		}
	}
	return true
}

func translateNames(names []string, renames map[string]string) []string {
	translated := make([]string, len(names))
	for nameIndex, name := range names {
		if renamed, found := renames[name]; found {
			translated[nameIndex] = renamed
		} else {
			translated[nameIndex] = name
		}
	}
	return translated
}

func normalizedAction(action string) string {
	normalized := strings.ToUpper(strings.TrimSpace(action))
	if normalized == "" {
		return actionNone
	}
	return normalized
}

func columnRenames(base *lynxmodelerDtos.TableDto, current *lynxmodelerDtos.TableDto) map[string]string {
	currentNames := make(map[string]string, len(current.Columns))
	for _, column := range current.Columns {
		currentNames[column.ID] = column.Name
	}
	renames := map[string]string{}
	for _, column := range base.Columns {
		if currentName, found := currentNames[column.ID]; found && currentName != column.Name {
			renames[column.Name] = currentName
		}
	}
	return renames
}

func newMigrationWriter(dialect *Dialect, base lynxmodelerDtos.ModelDto, current lynxmodelerDtos.ModelDto) *migrationWriter {
	writer := &migrationWriter{
		ddlWriter:   &ddlWriter{dialect: dialect, types: current.Types, tables: tablesByID(current)},
		base:        base,
		issues:      []lynxmodelerDtos.IssueDto{},
		current:     current,
		changes:     []lynxmodelerDtos.DiffChangeDto{},
		renamesByID: map[string]map[string]string{},
	}
	baseTables := tablesByID(base)
	currentTables := tablesByID(current)
	for tableIndex := range base.Tables {
		baseTable := &base.Tables[tableIndex]
		currentTable, survives := currentTables[baseTable.ID]
		if !survives {
			writer.removedTables = append(writer.removedTables, baseTable)
			continue
		}
		renames := columnRenames(baseTable, currentTable)
		writer.renamesByID[baseTable.ID] = renames
		writer.pairs = append(writer.pairs, tablePair{base: baseTable, current: currentTable, renames: renames})
	}
	for tableIndex := range current.Tables {
		if _, existed := baseTables[current.Tables[tableIndex].ID]; !existed {
			writer.addedTables = append(writer.addedTables, &current.Tables[tableIndex])
		}
	}
	return writer
}

func (writer *migrationWriter) diffSchemas() {
	if !writer.dialect.supportsSchemas {
		return
	}
	baseSchemas := wordSet(modelSchemas(writer.base))
	for _, schema := range modelSchemas(writer.current) {
		if !baseSchemas[schema] {
			writer.record(diffAdded, objectSchema, schema, "", "", "")
			writer.add("CREATE SCHEMA IF NOT EXISTS " + writer.dialect.QuoteIdentifier(schema))
		}
	}
}

func (writer *migrationWriter) dropRemovedSchemas() {
	if !writer.dialect.supportsSchemas {
		return
	}
	currentSchemas := wordSet(modelSchemas(writer.current))
	for _, schema := range modelSchemas(writer.base) {
		if !currentSchemas[schema] {
			writer.record(diffRemoved, objectSchema, schema, "", "", "")
			writer.add("DROP SCHEMA " + writer.dialect.QuoteIdentifier(schema))
		}
	}
}

func typesByID(types []lynxmodelerDtos.UserTypeDto) map[string]lynxmodelerDtos.UserTypeDto {
	indexed := make(map[string]lynxmodelerDtos.UserTypeDto, len(types))
	for _, userType := range types {
		indexed[userType.ID] = userType
	}
	return indexed
}

func enumValuesAppended(base []string, current []string) bool {
	position := 0
	for _, value := range current {
		if position < len(base) && base[position] == value {
			position++
		}
	}
	return position == len(base) && len(current) >= len(base)
}

func (writer *migrationWriter) alterType(userType lynxmodelerDtos.UserTypeDto) string {
	if userType.Kind == lynxmodelerDtos.TypeKindDomain {
		return "ALTER DOMAIN " + writer.typeName(userType)
	}
	return "ALTER TYPE " + writer.typeName(userType)
}

func (writer *migrationWriter) recreateType(base lynxmodelerDtos.UserTypeDto, current lynxmodelerDtos.UserTypeDto) {
	writer.warn("typeRecreated", "", "", map[string]string{"typeName": current.Name})
	writer.dropType(base)
	writer.createType(current)
}

func (writer *migrationWriter) diffEnum(base lynxmodelerDtos.UserTypeDto, current lynxmodelerDtos.UserTypeDto) bool {
	if sameNames(base.Values, current.Values) {
		return true
	}
	writer.record(diffChanged, objectType, displayName(current.Schema, current.Name), "values", strings.Join(base.Values, ", "), strings.Join(current.Values, ", "))
	if !enumValuesAppended(base.Values, current.Values) {
		return false
	}
	existing := wordSet(base.Values)
	for valueIndex, value := range current.Values {
		if existing[value] {
			continue
		}
		statement := writer.alterType(current) + " ADD VALUE " + sqlLiteral(value)
		if valueIndex > 0 {
			statement += " AFTER " + sqlLiteral(current.Values[valueIndex-1])
		} else if len(current.Values) > 1 {
			statement += " BEFORE " + sqlLiteral(current.Values[1])
		}
		writer.add(statement)
	}
	return true
}

func (writer *migrationWriter) diffDomain(base lynxmodelerDtos.UserTypeDto, current lynxmodelerDtos.UserTypeDto) bool {
	name := displayName(current.Schema, current.Name)
	baseType := writer.dialect.FormatSizedType(base.BaseType, base.Length, base.Scale)
	currentType := writer.dialect.FormatSizedType(current.BaseType, current.Length, current.Scale)
	if !strings.EqualFold(baseType, currentType) {
		writer.record(diffChanged, objectType, name, "type", baseType, currentType)
		return false
	}
	if baseDefault, currentDefault := strings.TrimSpace(base.DefaultValue), strings.TrimSpace(current.DefaultValue); baseDefault != currentDefault {
		writer.record(diffChanged, objectType, name, "default", baseDefault, currentDefault)
		if currentDefault == "" {
			writer.add(writer.alterType(current) + " DROP DEFAULT")
		} else {
			writer.add(writer.alterType(current) + " SET DEFAULT " + currentDefault)
		}
	}
	if base.NotNull != current.NotNull {
		writer.record(diffChanged, objectType, name, "notNull", strconv.FormatBool(base.NotNull), strconv.FormatBool(current.NotNull))
		if current.NotNull {
			writer.add(writer.alterType(current) + " SET NOT NULL")
		} else {
			writer.add(writer.alterType(current) + " DROP NOT NULL")
		}
	}
	if baseCheck, currentCheck := strings.TrimSpace(base.Check), strings.TrimSpace(current.Check); baseCheck != currentCheck {
		writer.record(diffChanged, objectType, name, "check", baseCheck, currentCheck)
		constraintName := writer.dialect.QuoteIdentifier(current.Name + "_check")
		if baseCheck != "" {
			writer.add(writer.alterType(current) + " DROP CONSTRAINT IF EXISTS " + constraintName)
		}
		if currentCheck != "" {
			writer.add(writer.alterType(current) + " ADD CONSTRAINT " + constraintName + " CHECK (" + currentCheck + ")")
		}
	}
	return true
}

func (writer *migrationWriter) diffComposite(base lynxmodelerDtos.UserTypeDto, current lynxmodelerDtos.UserTypeDto) bool {
	name := displayName(current.Schema, current.Name)
	cascade := ""
	if writer.dialect == oracleDialect {
		cascade = " CASCADE"
	}
	baseAttributes := make(map[string]lynxmodelerDtos.TypeAttributeDto, len(base.Attributes))
	for _, attribute := range base.Attributes {
		baseAttributes[attribute.ID] = attribute
	}
	currentIDs := map[string]bool{}
	statements := []string{}
	for _, attribute := range current.Attributes {
		currentIDs[attribute.ID] = true
		attributeType := writer.dialect.FormatSizedType(attribute.DataType, attribute.Length, attribute.Scale)
		previous, existed := baseAttributes[attribute.ID]
		if !existed {
			writer.record(diffAdded, objectType, name+"."+attribute.Name, "attribute", "", attributeType)
			statements = append(statements, " ADD ATTRIBUTE "+writer.attributeClause(attribute.Name, attributeType)+cascade)
			continue
		}
		if previous.Name != attribute.Name {
			writer.record(diffRenamed, objectType, name+"."+attribute.Name, "attribute", previous.Name, attribute.Name)
			if writer.dialect == oracleDialect {
				return false
			}
			statements = append(statements, " RENAME ATTRIBUTE "+writer.dialect.QuoteIdentifier(previous.Name)+" TO "+writer.dialect.QuoteIdentifier(attribute.Name))
		}
		previousType := writer.dialect.FormatSizedType(previous.DataType, previous.Length, previous.Scale)
		if !strings.EqualFold(previousType, attributeType) {
			writer.record(diffChanged, objectType, name+"."+attribute.Name, "type", previousType, attributeType)
			if writer.dialect == oracleDialect {
				statements = append(statements, " MODIFY ATTRIBUTE "+writer.attributeClause(attribute.Name, attributeType)+cascade)
			} else {
				statements = append(statements, " ALTER ATTRIBUTE "+writer.dialect.QuoteIdentifier(attribute.Name)+" TYPE "+attributeType)
			}
		}
	}
	for _, attribute := range base.Attributes {
		if !currentIDs[attribute.ID] {
			writer.record(diffRemoved, objectType, name+"."+attribute.Name, "attribute", "", "")
			statements = append(statements, " DROP ATTRIBUTE "+writer.dialect.QuoteIdentifier(attribute.Name)+cascade)
		}
	}
	for _, statement := range statements {
		writer.addBlock(writer.alterType(current) + statement)
	}
	return true
}

func (writer *migrationWriter) attributeClause(name string, attributeType string) string {
	clause := writer.dialect.QuoteIdentifier(name) + " " + attributeType
	if writer.dialect == oracleDialect {
		return "(" + clause + ")"
	}
	return clause
}

func (writer *migrationWriter) diffTypes() {
	if writer.dialect == mysqlDialect {
		return
	}
	baseTypes := typesByID(writer.base.Types)
	for _, current := range orderedTypes(writer.current.Types) {
		base, existed := baseTypes[current.ID]
		name := displayName(current.Schema, current.Name)
		if !existed {
			writer.record(diffAdded, objectType, name, current.Kind, "", "")
			writer.createType(current)
			continue
		}
		if base.Kind != current.Kind {
			writer.record(diffChanged, objectType, name, "kind", base.Kind, current.Kind)
			writer.recreateType(base, current)
			continue
		}
		if base.Name != current.Name || base.Schema != current.Schema {
			writer.record(diffRenamed, objectType, name, "name", displayName(base.Schema, base.Name), name)
			if writer.dialect != postgresDialect {
				writer.recreateType(base, current)
				continue
			}
			if base.Name != current.Name {
				writer.add(writer.alterType(base) + " RENAME TO " + writer.dialect.QuoteIdentifier(current.Name))
				base.Name = current.Name
			}
			if base.Schema != current.Schema {
				writer.add(writer.alterType(base) + " SET SCHEMA " + writer.dialect.QuoteIdentifier(current.Schema))
				base.Schema = current.Schema
			}
		}
		altered := true
		switch current.Kind {
		case lynxmodelerDtos.TypeKindEnum:
			altered = writer.diffEnum(base, current)
		case lynxmodelerDtos.TypeKindDomain:
			altered = writer.diffDomain(base, current)
		case lynxmodelerDtos.TypeKindComposite:
			altered = writer.diffComposite(base, current)
		}
		if !altered {
			writer.recreateType(base, current)
			continue
		}
		if base.Comment != current.Comment {
			writer.record(diffChanged, objectType, name, "comment", base.Comment, current.Comment)
			if current.Comment == "" && writer.dialect == postgresDialect {
				objectKind := "TYPE "
				if current.Kind == lynxmodelerDtos.TypeKindDomain {
					objectKind = "DOMAIN "
				}
				writer.add("COMMENT ON " + objectKind + writer.typeName(current) + " IS NULL")
			} else {
				writer.typeComment(current)
			}
		}
	}
}

func (writer *migrationWriter) dropRemovedTypes() {
	if writer.dialect == mysqlDialect {
		return
	}
	currentTypes := typesByID(writer.current.Types)
	for _, base := range writer.base.Types {
		if _, survives := currentTypes[base.ID]; !survives && writer.dialect.SupportsTypeKind(base.Kind) {
			writer.record(diffRemoved, objectType, displayName(base.Schema, base.Name), base.Kind, "", "")
			writer.dropType(base)
		}
	}
}

func (writer *migrationWriter) sequenceName(sequence lynxmodelerDtos.SequenceDto) string {
	return writer.dialect.QualifiedName(sequence.Schema, sequence.Name)
}

func (writer *migrationWriter) diffSequences() {
	if writer.dialect == mysqlDialect {
		return
	}
	baseSequences := make(map[string]lynxmodelerDtos.SequenceDto, len(writer.base.Sequences))
	for _, sequence := range writer.base.Sequences {
		baseSequences[sequence.ID] = sequence
	}
	for _, current := range writer.current.Sequences {
		base, existed := baseSequences[current.ID]
		name := displayName(current.Schema, current.Name)
		if !existed {
			writer.record(diffAdded, objectSequence, name, "", "", "")
			writer.createSequence(current)
			continue
		}
		if base.Name != current.Name {
			writer.record(diffRenamed, objectSequence, name, "name", base.Name, current.Name)
			if writer.dialect == oracleDialect {
				writer.add("RENAME " + writer.dialect.QuoteIdentifier(base.Name) + " TO " + writer.dialect.QuoteIdentifier(current.Name))
			} else {
				writer.add("ALTER SEQUENCE " + writer.sequenceName(base) + " RENAME TO " + writer.dialect.QuoteIdentifier(current.Name))
			}
		}
		options := []string{}
		if base.Increment != current.Increment {
			writer.record(diffChanged, objectSequence, name, "increment", strconv.FormatInt(base.Increment, 10), strconv.FormatInt(current.Increment, 10))
			options = append(options, "INCREMENT BY "+strconv.FormatInt(current.Increment, 10))
		}
		if base.Cache != current.Cache && current.Cache > 1 {
			writer.record(diffChanged, objectSequence, name, "cache", strconv.FormatInt(base.Cache, 10), strconv.FormatInt(current.Cache, 10))
			options = append(options, "CACHE "+strconv.FormatInt(current.Cache, 10))
		}
		if base.Cycle != current.Cycle {
			writer.record(diffChanged, objectSequence, name, "cycle", strconv.FormatBool(base.Cycle), strconv.FormatBool(current.Cycle))
			switch {
			case current.Cycle:
				options = append(options, "CYCLE")
			case writer.dialect == oracleDialect:
				options = append(options, "NOCYCLE")
			default:
				options = append(options, "NO CYCLE")
			}
		}
		if len(options) > 0 {
			writer.add("ALTER SEQUENCE " + writer.sequenceName(current) + " " + strings.Join(options, " "))
		}
	}
}

func (writer *migrationWriter) dropRemovedSequences() {
	if writer.dialect == mysqlDialect {
		return
	}
	currentSequences := map[string]bool{}
	for _, sequence := range writer.current.Sequences {
		currentSequences[sequence.ID] = true
	}
	for _, sequence := range writer.base.Sequences {
		if !currentSequences[sequence.ID] {
			writer.record(diffRemoved, objectSequence, displayName(sequence.Schema, sequence.Name), "", "", "")
			writer.add("DROP SEQUENCE " + writer.sequenceName(sequence))
		}
	}
}

func (writer *migrationWriter) foreignKeyChanged(pair tablePair, base lynxmodelerDtos.ForeignKeyDto, current lynxmodelerDtos.ForeignKeyDto) bool {
	referencedRenames := writer.renamesByID[base.ReferencedTableID]
	return base.ReferencedTableID != current.ReferencedTableID ||
		!sameNames(translateNames(base.Columns, pair.renames), current.Columns) ||
		!sameNames(translateNames(base.ReferencedColumns, referencedRenames), current.ReferencedColumns) ||
		normalizedAction(base.OnDelete) != normalizedAction(current.OnDelete) ||
		normalizedAction(base.OnUpdate) != normalizedAction(current.OnUpdate) ||
		base.Match != current.Match ||
		base.Deferrable != current.Deferrable ||
		base.InitiallyDeferred != current.InitiallyDeferred
}

func indexChanged(pair tablePair, base lynxmodelerDtos.IndexDto, current lynxmodelerDtos.IndexDto) bool {
	return normalizedStatement(indexDefinition(base)) != normalizedStatement(indexDefinition(current)) ||
		normalizedExpression(base.Where) != normalizedExpression(current.Where) ||
		base.Unique != current.Unique ||
		!strings.EqualFold(strings.TrimSpace(base.Method), strings.TrimSpace(current.Method)) ||
		!sameNames(translateNames(base.Columns, pair.renames), current.Columns)
}

func foreignKeysByName(foreignKeys []lynxmodelerDtos.ForeignKeyDto) map[string]lynxmodelerDtos.ForeignKeyDto {
	indexed := make(map[string]lynxmodelerDtos.ForeignKeyDto, len(foreignKeys))
	for _, foreignKey := range foreignKeys {
		indexed[strings.ToLower(foreignKey.Name)] = foreignKey
	}
	return indexed
}

func indexesByName(indexes []lynxmodelerDtos.IndexDto) map[string]lynxmodelerDtos.IndexDto {
	indexed := make(map[string]lynxmodelerDtos.IndexDto, len(indexes))
	for _, index := range indexes {
		indexed[strings.ToLower(index.Name)] = index
	}
	return indexed
}

func uniquesByName(uniques []lynxmodelerDtos.UniqueConstraintDto) map[string]lynxmodelerDtos.UniqueConstraintDto {
	indexed := make(map[string]lynxmodelerDtos.UniqueConstraintDto, len(uniques))
	for _, unique := range uniques {
		indexed[strings.ToLower(unique.Name)] = unique
	}
	return indexed
}

func checksByName(checks []lynxmodelerDtos.CheckConstraintDto) map[string]lynxmodelerDtos.CheckConstraintDto {
	indexed := make(map[string]lynxmodelerDtos.CheckConstraintDto, len(checks))
	for _, check := range checks {
		indexed[strings.ToLower(check.Name)] = check
	}
	return indexed
}

func (writer *migrationWriter) dropConstraint(table *lynxmodelerDtos.TableDto, name string) {
	if name == "" {
		writer.warn("unnamedConstraint", table.Name, "", nil)
		return
	}
	writer.add(writer.alterTable(table) + " DROP CONSTRAINT " + writer.dialect.QuoteIdentifier(name))
}

func (writer *migrationWriter) dropForeignKey(table *lynxmodelerDtos.TableDto, name string) {
	if writer.dialect == mysqlDialect && name != "" {
		writer.add(writer.alterTable(table) + " DROP FOREIGN KEY " + writer.dialect.QuoteIdentifier(name))
		return
	}
	writer.dropConstraint(table, name)
}

func (writer *migrationWriter) dropForeignKeys() {
	for _, table := range writer.removedTables {
		for _, foreignKey := range table.ForeignKeys {
			writer.dropForeignKey(table, foreignKey.Name)
		}
	}
	for _, pair := range writer.pairs {
		currentForeignKeys := foreignKeysByName(pair.current.ForeignKeys)
		for _, base := range pair.base.ForeignKeys {
			current, survives := currentForeignKeys[strings.ToLower(base.Name)]
			if !survives {
				writer.record(diffRemoved, objectForeignKey, tableDisplayName(pair.current)+"."+base.Name, "", "", "")
				writer.dropForeignKey(pair.base, base.Name)
			} else if writer.foreignKeyChanged(pair, base, current) {
				writer.dropForeignKey(pair.base, base.Name)
			}
		}
	}
}

func (writer *migrationWriter) dropIndex(table *lynxmodelerDtos.TableDto, name string) {
	if writer.dialect == mysqlDialect {
		writer.add("DROP INDEX " + writer.dialect.QuoteIdentifier(name) + " ON " + writer.dialect.QualifiedName(table.Schema, table.Name))
		return
	}
	if writer.dialect == postgresDialect {
		writer.add("DROP INDEX " + writer.dialect.QualifiedName(table.Schema, name))
		return
	}
	writer.add("DROP INDEX " + writer.dialect.QuoteIdentifier(name))
}

func (writer *migrationWriter) dropIndexes() {
	for _, pair := range writer.pairs {
		currentIndexes := indexesByName(pair.current.Indexes)
		for _, base := range pair.base.Indexes {
			current, survives := currentIndexes[strings.ToLower(base.Name)]
			if !survives {
				writer.record(diffRemoved, objectIndex, tableDisplayName(pair.current)+"."+base.Name, "", "", "")
				writer.dropIndex(pair.base, base.Name)
			} else if indexChanged(pair, base, current) {
				writer.dropIndex(pair.base, base.Name)
			}
		}
	}
}

func primaryKeyChanged(pair tablePair) bool {
	base, current := pair.base.PrimaryKey, pair.current.PrimaryKey
	baseEmpty := base == nil || len(base.Columns) == 0
	currentEmpty := current == nil || len(current.Columns) == 0
	if baseEmpty || currentEmpty {
		return baseEmpty != currentEmpty
	}
	return !strings.EqualFold(base.Name, current.Name) ||
		!sameNames(translateNames(base.Columns, pair.renames), current.Columns) ||
		base.Deferrable != current.Deferrable ||
		base.InitiallyDeferred != current.InitiallyDeferred
}

func (writer *migrationWriter) dropUnique(table *lynxmodelerDtos.TableDto, name string) {
	if writer.dialect == mysqlDialect && name != "" {
		writer.dropIndex(table, name)
		return
	}
	writer.dropConstraint(table, name)
}

func (writer *migrationWriter) dropTableConstraints() {
	for _, pair := range writer.pairs {
		if primaryKeyChanged(pair) && pair.base.PrimaryKey != nil && len(pair.base.PrimaryKey.Columns) > 0 {
			if writer.dialect != postgresDialect || pair.base.PrimaryKey.Name == "" {
				writer.add(writer.alterTable(pair.base) + " DROP PRIMARY KEY")
			} else {
				writer.dropConstraint(pair.base, pair.base.PrimaryKey.Name)
			}
		}
		currentUniques := uniquesByName(pair.current.Uniques)
		for _, base := range pair.base.Uniques {
			current, survives := currentUniques[strings.ToLower(base.Name)]
			if !survives {
				writer.record(diffRemoved, objectUnique, tableDisplayName(pair.current)+"."+base.Name, "", "", "")
				writer.dropUnique(pair.base, base.Name)
			} else if uniqueChanged(pair, base, current) {
				writer.dropUnique(pair.base, base.Name)
			}
		}
		currentChecks := checksByName(pair.current.Checks)
		for _, base := range pair.base.Checks {
			current, survives := currentChecks[strings.ToLower(base.Name)]
			if !survives {
				writer.record(diffRemoved, objectCheck, tableDisplayName(pair.current)+"."+base.Name, "", "", "")
				writer.dropConstraint(pair.base, base.Name)
			} else if strings.TrimSpace(base.Expression) != strings.TrimSpace(current.Expression) {
				writer.dropConstraint(pair.base, base.Name)
			}
		}
		if writer.dialect == postgresDialect {
			writer.dropExcludes(pair)
		}
	}
}

func (writer *migrationWriter) dropRemovedTables() {
	for _, table := range writer.removedTables {
		writer.record(diffRemoved, objectTable, tableDisplayName(table), "", "", "")
		writer.warn("dataLoss", table.Name, "", map[string]string{"object": tableDisplayName(table)})
		writer.add("DROP TABLE " + writer.dialect.QualifiedName(table.Schema, table.Name))
	}
}

func (writer *migrationWriter) renameTables() {
	for _, pair := range writer.pairs {
		base, current := pair.base, pair.current
		if base.Name == current.Name && base.Schema == current.Schema {
			continue
		}
		writer.record(diffRenamed, objectTable, tableDisplayName(current), "name", tableDisplayName(base), tableDisplayName(current))
		if base.Name != current.Name {
			writer.add(writer.alterTable(base) + " RENAME TO " + writer.dialect.QuoteIdentifier(current.Name))
		}
		if base.Schema == current.Schema {
			continue
		}
		if !writer.dialect.supportsSchemas {
			writer.warn("schemaMoveUnsupported", current.Name, "", map[string]string{"from": base.Schema, "to": current.Schema})
			continue
		}
		moved := *base
		moved.Name = current.Name
		writer.add(writer.alterTable(&moved) + " SET SCHEMA " + writer.dialect.QuoteIdentifier(current.Schema))
	}
}

func (writer *migrationWriter) modifyColumn(table *lynxmodelerDtos.TableDto, columnName string, postgresClause string, oracleClause string) {
	if writer.dialect == oracleDialect {
		writer.add(writer.alterTable(table) + " MODIFY (" + writer.dialect.QuoteIdentifier(columnName) + " " + oracleClause + ")")
		return
	}
	writer.add(writer.alterTable(table) + " ALTER COLUMN " + writer.dialect.QuoteIdentifier(columnName) + " " + postgresClause)
}

func (writer *migrationWriter) columnComment(table *lynxmodelerDtos.TableDto, column lynxmodelerDtos.ColumnDto) {
	comment := "NULL"
	if column.Comment != "" {
		comment = sqlLiteral(column.Comment)
	} else if writer.dialect == oracleDialect {
		comment = "''"
	}
	writer.add("COMMENT ON COLUMN " + writer.dialect.QualifiedName(table.Schema, table.Name) + "." + writer.dialect.QuoteIdentifier(column.Name) + " IS " + comment)
}

func (writer *migrationWriter) diffColumn(table *lynxmodelerDtos.TableDto, base lynxmodelerDtos.ColumnDto, current lynxmodelerDtos.ColumnDto) {
	name := tableDisplayName(table) + "." + current.Name
	if base.Name != current.Name {
		writer.record(diffRenamed, objectColumn, name, "name", base.Name, current.Name)
		writer.add(writer.alterTable(table) + " RENAME COLUMN " + writer.dialect.QuoteIdentifier(base.Name) + " TO " + writer.dialect.QuoteIdentifier(current.Name))
	}
	if writer.dialect == mysqlDialect {
		writer.mysqlModifyColumn(table, base, current)
		return
	}
	identityChanged := base.Identity != current.Identity
	if identityChanged {
		writer.record(diffChanged, objectColumn, name, "identity", strconv.FormatBool(base.Identity), strconv.FormatBool(current.Identity))
	}
	if identityChanged && !current.Identity {
		writer.modifyColumn(table, current.Name, "DROP IDENTITY", "DROP IDENTITY")
	}
	baseType, currentType := writer.dialect.StorageType(base), writer.dialect.StorageType(current)
	if !strings.EqualFold(baseType, currentType) {
		writer.record(diffChanged, objectColumn, name, "type", baseType, currentType)
		writer.modifyColumn(table, current.Name, "TYPE "+currentType, currentType)
	}
	if identityChanged && current.Identity {
		if writer.dialect == postgresDialect && isSerialType(base.DataType) {
			writer.modifyColumn(table, current.Name, "DROP DEFAULT", "")
		}
		writer.modifyColumn(table, current.Name, "ADD GENERATED BY DEFAULT AS IDENTITY", "GENERATED BY DEFAULT AS IDENTITY")
	}
	baseDefault, currentDefault := strings.TrimSpace(base.DefaultValue), strings.TrimSpace(current.DefaultValue)
	if baseDefault != currentDefault && !current.Identity {
		writer.record(diffChanged, objectColumn, name, "default", baseDefault, currentDefault)
		if currentDefault == "" {
			writer.modifyColumn(table, current.Name, "DROP DEFAULT", "DEFAULT NULL")
		} else {
			writer.modifyColumn(table, current.Name, "SET DEFAULT "+currentDefault, "DEFAULT "+currentDefault)
		}
	}
	if base.NotNull != current.NotNull {
		writer.record(diffChanged, objectColumn, name, "notNull", strconv.FormatBool(base.NotNull), strconv.FormatBool(current.NotNull))
		if current.NotNull {
			writer.modifyColumn(table, current.Name, "SET NOT NULL", "NOT NULL")
		} else {
			writer.modifyColumn(table, current.Name, "DROP NOT NULL", "NULL")
		}
	}
	if base.Comment != current.Comment {
		writer.record(diffChanged, objectColumn, name, "comment", base.Comment, current.Comment)
		writer.columnComment(table, current)
	}
}

func (writer *migrationWriter) diffColumns() {
	for _, pair := range writer.pairs {
		table := pair.current
		baseColumns := make(map[string]lynxmodelerDtos.ColumnDto, len(pair.base.Columns))
		for _, column := range pair.base.Columns {
			baseColumns[column.ID] = column
		}
		currentIDs := map[string]bool{}
		for _, column := range table.Columns {
			currentIDs[column.ID] = true
		}
		for _, column := range pair.base.Columns {
			if !currentIDs[column.ID] {
				name := tableDisplayName(table) + "." + column.Name
				writer.record(diffRemoved, objectColumn, name, "", "", "")
				writer.warn("dataLoss", table.Name, column.Name, map[string]string{"object": name})
				writer.add(writer.alterTable(table) + " DROP COLUMN " + writer.dialect.QuoteIdentifier(column.Name))
			}
		}
		for _, column := range table.Columns {
			base, existed := baseColumns[column.ID]
			if existed {
				writer.diffColumn(table, base, column)
				continue
			}
			writer.record(diffAdded, objectColumn, tableDisplayName(table)+"."+column.Name, "", "", writer.dialect.FormatType(column))
			if column.NotNull && !column.Identity && strings.TrimSpace(column.DefaultValue) == "" {
				writer.warn("notNullWithoutDefault", table.Name, column.Name, nil)
			}
			if writer.dialect == oracleDialect {
				writer.add(writer.alterTable(table) + " ADD (" + writer.columnDefinition(column) + ")")
			} else {
				writer.add(writer.alterTable(table) + " ADD COLUMN " + writer.columnDefinition(column))
			}
			if column.Comment != "" && writer.dialect != mysqlDialect {
				writer.columnComment(table, column)
			}
		}
		if pair.base.Comment != table.Comment {
			writer.record(diffChanged, objectTable, tableDisplayName(table), "comment", pair.base.Comment, table.Comment)
			if writer.dialect == mysqlDialect {
				writer.add(writer.alterTable(table) + " COMMENT = " + mysqlLiteral(table.Comment))
				continue
			}
			comment := "NULL"
			if table.Comment != "" {
				comment = sqlLiteral(table.Comment)
			} else if writer.dialect == oracleDialect {
				comment = "''"
			}
			writer.add("COMMENT ON TABLE " + writer.dialect.QualifiedName(table.Schema, table.Name) + " IS " + comment)
		}
	}
}

func (writer *migrationWriter) createAddedTables() {
	for _, table := range writer.addedTables {
		writer.record(diffAdded, objectTable, tableDisplayName(table), "", "", "")
		writer.createTable(table)
		writer.comments(table)
	}
}

func (writer *migrationWriter) addTableConstraints() {
	for _, pair := range writer.pairs {
		table := pair.current
		if primaryKeyChanged(pair) && table.PrimaryKey != nil && len(table.PrimaryKey.Columns) > 0 {
			existed := pair.base.PrimaryKey != nil && len(pair.base.PrimaryKey.Columns) > 0
			from := ""
			if existed {
				from = strings.Join(pair.base.PrimaryKey.Columns, ", ")
			}
			writer.recordConstraint(existed, objectPrimaryKey, tableDisplayName(table)+"."+table.PrimaryKey.Name, "columns", from, strings.Join(table.PrimaryKey.Columns, ", "))
			writer.add(writer.alterTable(table) + " ADD " + writer.constraintPrefix(table.PrimaryKey.Name) + "PRIMARY KEY (" + writer.quotedList(table.PrimaryKey.Columns) + ")" +
				writer.deferrableClause(table.PrimaryKey.Deferrable, table.PrimaryKey.InitiallyDeferred))
			if table.PrimaryKey.Comment != "" {
				writer.constraintComment(table, table.PrimaryKey.Name, table.PrimaryKey.Comment)
			}
		} else if primaryKeyChanged(pair) {
			writer.record(diffRemoved, objectPrimaryKey, tableDisplayName(table)+"."+pair.base.PrimaryKey.Name, "", "", "")
		}
		baseUniques := uniquesByName(pair.base.Uniques)
		for _, unique := range table.Uniques {
			base, existed := baseUniques[strings.ToLower(unique.Name)]
			changed := existed && uniqueChanged(pair, base, unique)
			if (existed && !changed) || len(unique.Columns) == 0 {
				continue
			}
			writer.recordConstraint(existed, objectUnique, tableDisplayName(table)+"."+unique.Name, "columns", strings.Join(base.Columns, ", "), strings.Join(unique.Columns, ", "))
			writer.add(writer.alterTable(table) + " ADD " + writer.constraintPrefix(unique.Name) + "UNIQUE (" + writer.quotedList(unique.Columns) + ")" +
				writer.deferrableClause(unique.Deferrable, unique.InitiallyDeferred))
			if unique.Comment != "" {
				writer.constraintComment(table, unique.Name, unique.Comment)
			}
		}
		baseChecks := checksByName(pair.base.Checks)
		for _, check := range table.Checks {
			base, existed := baseChecks[strings.ToLower(check.Name)]
			expression := strings.TrimSpace(check.Expression)
			changed := existed && strings.TrimSpace(base.Expression) != expression
			if (existed && !changed) || expression == "" {
				continue
			}
			writer.recordConstraint(existed, objectCheck, tableDisplayName(table)+"."+check.Name, "expression", strings.TrimSpace(base.Expression), expression)
			writer.add(writer.alterTable(table) + " ADD " + writer.constraintPrefix(check.Name) + "CHECK (" + expression + ")")
			if check.Comment != "" {
				writer.constraintComment(table, check.Name, check.Comment)
			}
		}
		if writer.dialect == postgresDialect {
			writer.addExcludes(pair)
		}
	}
}

func (writer *migrationWriter) diffComments() {
	for _, pair := range writer.pairs {
		writer.diffConstraintComments(pair)
	}
}

func (writer *migrationWriter) recordConstraint(existed bool, object string, name string, property string, from string, to string) {
	if existed {
		writer.record(diffChanged, object, name, property, from, to)
		return
	}
	writer.record(diffAdded, object, name, "", "", to)
}

func (writer *migrationWriter) addForeignKeys() {
	currentTables := tablesByID(writer.current)
	add := func(table *lynxmodelerDtos.TableDto, foreignKey lynxmodelerDtos.ForeignKeyDto) {
		referenced, found := currentTables[foreignKey.ReferencedTableID]
		if found && len(foreignKey.Columns) > 0 && len(foreignKey.Columns) == len(foreignKey.ReferencedColumns) {
			writer.addForeignKey(table, foreignKey, referenced)
		}
	}
	for _, pair := range writer.pairs {
		baseForeignKeys := foreignKeysByName(pair.base.ForeignKeys)
		for _, foreignKey := range pair.current.ForeignKeys {
			base, existed := baseForeignKeys[strings.ToLower(foreignKey.Name)]
			if existed && !writer.foreignKeyChanged(pair, base, foreignKey) {
				continue
			}
			writer.recordConstraint(existed, objectForeignKey, tableDisplayName(pair.current)+"."+foreignKey.Name, "definition", strings.Join(base.Columns, ", "), strings.Join(foreignKey.Columns, ", "))
			add(pair.current, foreignKey)
		}
	}
	for _, table := range writer.addedTables {
		for _, foreignKey := range table.ForeignKeys {
			add(table, foreignKey)
		}
	}
}

func (writer *migrationWriter) createIndexes() {
	for _, pair := range writer.pairs {
		baseIndexes := indexesByName(pair.base.Indexes)
		for _, index := range pair.current.Indexes {
			base, existed := baseIndexes[strings.ToLower(index.Name)]
			if existed && !indexChanged(pair, base, index) {
				continue
			}
			writer.recordConstraint(existed, objectIndex, tableDisplayName(pair.current)+"."+index.Name, "columns", indexSummary(base), indexSummary(index))
			writer.createIndex(pair.current, index)
		}
	}
	for _, table := range writer.addedTables {
		for _, index := range table.Indexes {
			writer.createIndex(table, index)
		}
	}
}

func DiffModels(base lynxmodelerDtos.ModelDto, current lynxmodelerDtos.ModelDto) (lynxmodelerDtos.DiffResultDto, error) {
	result := lynxmodelerDtos.DiffResultDto{Issues: []lynxmodelerDtos.IssueDto{}, Changes: []lynxmodelerDtos.DiffChangeDto{}}
	dialect, supported := DialectByName(current.Dialect)
	if !supported {
		return result, errUnsupportedDialect.With("dialect", current.Dialect)
	}
	if base.Dialect != current.Dialect {
		return result, errDiffDialectMismatch.With("from", base.Dialect).With("to", current.Dialect)
	}
	NormalizeModel(&base)
	NormalizeModel(&current)
	writer := newMigrationWriter(dialect, base, current)

	writer.optionalSection("Schemas", writer.diffSchemas)
	writer.optionalSection("Types", writer.diffTypes)
	writer.optionalSection("Sequences", writer.diffSequences)
	writer.optionalSection("Drop rules", writer.dropRules)
	writer.optionalSection("Drop triggers", writer.dropTriggers)
	writer.optionalSection("Drop foreign keys", writer.dropForeignKeys)
	writer.optionalSection("Drop indexes", writer.dropIndexes)
	writer.optionalSection("Drop constraints", writer.dropTableConstraints)
	writer.optionalSection("Drop tables", writer.dropRemovedTables)
	writer.optionalSection("Rename tables", writer.renameTables)
	writer.optionalSection("Columns", writer.diffColumns)
	writer.optionalSection("New tables", writer.createAddedTables)
	writer.optionalSection("Constraints", writer.addTableConstraints)
	writer.optionalSection("Foreign keys", writer.addForeignKeys)
	writer.optionalSection("Indexes", writer.createIndexes)
	writer.optionalSection("Constraint comments", writer.diffComments)
	writer.optionalSection("Triggers", writer.createTriggers)
	writer.optionalSection("Rules", writer.createRules)
	writer.optionalSection("Drop types", writer.dropRemovedTypes)
	writer.optionalSection("Drop sequences", writer.dropRemovedSequences)
	writer.optionalSection("Drop schemas", writer.dropRemovedSchemas)

	result.Changes = writer.changes
	result.Issues = writer.issues
	if len(writer.statements) > 0 {
		header := "-- LynxModeler · migration · " + current.Name + " · " + dialect.name
		result.Sql = header + "\n" + strings.Join(writer.statements, "\n") + "\n"
	}
	return result, nil
}

func triggersByName(triggers []lynxmodelerDtos.TriggerDto) map[string]lynxmodelerDtos.TriggerDto {
	indexed := make(map[string]lynxmodelerDtos.TriggerDto, len(triggers))
	for _, trigger := range triggers {
		indexed[strings.ToLower(trigger.Name)] = trigger
	}
	return indexed
}

func rulesByName(rules []lynxmodelerDtos.RuleDto) map[string]lynxmodelerDtos.RuleDto {
	indexed := make(map[string]lynxmodelerDtos.RuleDto, len(rules))
	for _, rule := range rules {
		indexed[strings.ToLower(rule.Name)] = rule
	}
	return indexed
}

func (writer *migrationWriter) dropTriggers() {
	for _, pair := range writer.pairs {
		currentTriggers := triggersByName(pair.current.Triggers)
		for _, base := range pair.base.Triggers {
			current, survives := currentTriggers[strings.ToLower(base.Name)]
			if !survives {
				writer.record(diffRemoved, objectTrigger, tableDisplayName(pair.current)+"."+base.Name, "", "", "")
				writer.dropTrigger(pair.base, base.Name)
			} else if writer.dialect != oracleDialect && triggerChanged(pair.renames, base, current) {
				writer.dropTrigger(pair.base, base.Name)
			}
		}
	}
}

func (writer *migrationWriter) createTriggers() {
	for _, pair := range writer.pairs {
		baseTriggers := triggersByName(pair.base.Triggers)
		for _, trigger := range pair.current.Triggers {
			base, existed := baseTriggers[strings.ToLower(trigger.Name)]
			if existed && !triggerChanged(pair.renames, base, trigger) {
				if base.Comment != trigger.Comment && writer.dialect == postgresDialect {
					writer.record(diffChanged, objectTrigger, tableDisplayName(pair.current)+"."+trigger.Name, "comment", base.Comment, trigger.Comment)
					writer.add("COMMENT ON TRIGGER " + writer.dialect.QuoteIdentifier(trigger.Name) + " ON " +
						writer.dialect.QualifiedName(pair.current.Schema, pair.current.Name) + " IS " + commentLiteral(trigger.Comment))
				}
				continue
			}
			if trigger.Name == "" || len(trigger.Events) == 0 {
				continue
			}
			writer.recordConstraint(existed, objectTrigger, tableDisplayName(pair.current)+"."+trigger.Name, "definition", strings.Join(base.Events, " OR "), strings.Join(trigger.Events, " OR "))
			writer.createTrigger(pair.current, trigger)
		}
	}
	for _, table := range writer.addedTables {
		writer.tableTriggers(table)
	}
}

func (writer *migrationWriter) dropRules() {
	if writer.dialect != postgresDialect {
		return
	}
	for _, pair := range writer.pairs {
		currentRules := rulesByName(pair.current.Rules)
		for _, base := range pair.base.Rules {
			current, survives := currentRules[strings.ToLower(base.Name)]
			if !survives {
				writer.record(diffRemoved, objectRule, tableDisplayName(pair.current)+"."+base.Name, "", "", "")
				writer.dropRule(pair.base, base.Name)
			} else if ruleChanged(base, current) {
				writer.dropRule(pair.base, base.Name)
			}
		}
	}
}

func (writer *migrationWriter) createRules() {
	if writer.dialect != postgresDialect {
		return
	}
	for _, pair := range writer.pairs {
		baseRules := rulesByName(pair.base.Rules)
		for _, rule := range pair.current.Rules {
			base, existed := baseRules[strings.ToLower(rule.Name)]
			if existed && !ruleChanged(base, rule) {
				if base.Comment != rule.Comment {
					writer.record(diffChanged, objectRule, tableDisplayName(pair.current)+"."+rule.Name, "comment", base.Comment, rule.Comment)
					writer.add("COMMENT ON RULE " + writer.dialect.QuoteIdentifier(rule.Name) + " ON " +
						writer.dialect.QualifiedName(pair.current.Schema, pair.current.Name) + " IS " + commentLiteral(rule.Comment))
				}
				continue
			}
			if rule.Name == "" || !ruleEvents[strings.ToUpper(rule.Event)] {
				continue
			}
			writer.recordConstraint(existed, objectRule, tableDisplayName(pair.current)+"."+rule.Name, "definition", strings.ToUpper(base.Event), strings.ToUpper(rule.Event))
			writer.createRule(pair.current, rule)
		}
	}
	for _, table := range writer.addedTables {
		writer.tableRules(table)
	}
}

package lynxmodelerFunctions

import (
	"strconv"
	"strings"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

var serialBaseTypes = map[string]string{
	"serial":      "integer",
	"bigserial":   "bigint",
	"smallserial": "smallint",
}

type validator struct {
	model   lynxmodelerDtos.ModelDto
	issues  []lynxmodelerDtos.IssueDto
	dialect *Dialect
}

func (validator *validator) report(severity string, code string, table string, column string, params map[string]string) {
	validator.issues = append(validator.issues, lynxmodelerDtos.IssueDto{
		Code:     code,
		Table:    table,
		Column:   column,
		Params:   params,
		Severity: severity,
	})
}

func (validator *validator) checkIdentifier(name string, table string, column string) {
	if name == "" {
		return
	}
	length := len([]rune(name))
	if length > validator.dialect.maxIdentifier {
		validator.report(lynxmodelerDtos.SeverityError, "identifierTooLong", table, column, map[string]string{
			"name": name,
			"max":  strconv.Itoa(validator.dialect.maxIdentifier),
		})
	} else if validator.dialect.legacyMaxIdentifier > 0 && length > validator.dialect.legacyMaxIdentifier {
		validator.report(lynxmodelerDtos.SeverityWarning, "legacyIdentifierLength", table, column, map[string]string{
			"name": name,
			"max":  strconv.Itoa(validator.dialect.legacyMaxIdentifier),
		})
	}
	if validator.dialect.isReserved(name) {
		validator.report(lynxmodelerDtos.SeverityWarning, "reservedWord", table, column, map[string]string{"name": name})
	}
}

func comparableType(column *lynxmodelerDtos.ColumnDto) string {
	typeName := strings.ToLower(strings.TrimSpace(column.DataType))
	if baseType, isSerial := serialBaseTypes[typeName]; isSerial {
		typeName = baseType
	}
	if column.Length != nil {
		typeName += "(" + strconv.Itoa(*column.Length)
		if column.Scale != nil {
			typeName += "," + strconv.Itoa(*column.Scale)
		}
		typeName += ")"
	}
	return typeName + strings.Repeat("[]", column.Dimensions)
}

func startsWithColumns(candidate []string, columns []string) bool {
	if len(candidate) < len(columns) {
		return false
	}
	for columnIndex, column := range columns {
		if !strings.EqualFold(candidate[columnIndex], column) {
			return false
		}
	}
	return true
}

func hasSupportingIndex(table *lynxmodelerDtos.TableDto, columns []string) bool {
	if table.PrimaryKey != nil && startsWithColumns(table.PrimaryKey.Columns, columns) {
		return true
	}
	for _, unique := range table.Uniques {
		if startsWithColumns(unique.Columns, columns) {
			return true
		}
	}
	for _, index := range table.Indexes {
		if startsWithColumns(index.Columns, columns) {
			return true
		}
	}
	return false
}

func (validator *validator) checkColumns(table *lynxmodelerDtos.TableDto, columns []string, constraint string) {
	for _, column := range columns {
		if findColumn(table, column) == nil {
			validator.report(lynxmodelerDtos.SeverityError, "constraintColumnMissing", table.Name, column, map[string]string{"constraint": constraint})
		}
	}
}

func (validator *validator) checkColumn(table *lynxmodelerDtos.TableDto, column *lynxmodelerDtos.ColumnDto, seen map[string]bool) {
	if strings.TrimSpace(column.Name) == "" {
		validator.report(lynxmodelerDtos.SeverityError, "columnNameRequired", table.Name, "", nil)
		return
	}
	normalized := strings.ToLower(column.Name)
	if seen[normalized] {
		validator.report(lynxmodelerDtos.SeverityError, "duplicateColumn", table.Name, column.Name, nil)
	}
	seen[normalized] = true
	validator.checkIdentifier(column.Name, table.Name, column.Name)

	if strings.TrimSpace(column.DataType) == "" {
		validator.report(lynxmodelerDtos.SeverityError, "dataTypeRequired", table.Name, column.Name, nil)
		return
	}
	knownType, isKnown := validator.dialect.typeInfo(column.DataType)
	userType := findUserType(validator.model.Types, column.DataType)
	if !isKnown && userType == nil {
		validator.report(lynxmodelerDtos.SeverityWarning, "unknownDataType", table.Name, column.Name, map[string]string{"type": column.DataType})
	} else if knownType.length == lengthRequired && column.Length == nil {
		validator.report(lynxmodelerDtos.SeverityError, "lengthRequired", table.Name, column.Name, map[string]string{"type": knownType.name})
	} else if isKnown && knownType.length == lengthNone && column.Length != nil {
		validator.report(lynxmodelerDtos.SeverityWarning, "lengthIgnored", table.Name, column.Name, map[string]string{"type": knownType.name})
	} else if isKnown && knownType.category == "datetime" && column.Length != nil && *column.Length > validator.dialect.maxTimePrecision {
		validator.report(lynxmodelerDtos.SeverityError, "timePrecisionTooHigh", table.Name, column.Name, map[string]string{
			"type": knownType.name,
			"max":  strconv.Itoa(validator.dialect.maxTimePrecision),
		})
	}
	if userType != nil && userType.Kind == lynxmodelerDtos.TypeKindEnum && containsName(userType.Values, strings.TrimSpace(column.DefaultValue)) {
		validator.report(lynxmodelerDtos.SeverityError, "enumDefaultUnquoted", table.Name, column.Name, map[string]string{"value": strings.TrimSpace(column.DefaultValue)})
	}
	if column.Identity && strings.TrimSpace(column.DefaultValue) != "" {
		validator.report(lynxmodelerDtos.SeverityWarning, "identityWithDefault", table.Name, column.Name, nil)
	}
}

func (validator *validator) checkForeignKey(table *lynxmodelerDtos.TableDto, foreignKey lynxmodelerDtos.ForeignKeyDto, tables map[string]*lynxmodelerDtos.TableDto) {
	params := map[string]string{"constraint": foreignKey.Name}
	validator.checkColumns(table, foreignKey.Columns, foreignKey.Name)
	referenced, found := tables[foreignKey.ReferencedTableID]
	if !found {
		validator.report(lynxmodelerDtos.SeverityError, "foreignKeyTargetMissing", table.Name, "", params)
		return
	}
	if len(foreignKey.Columns) == 0 || len(foreignKey.Columns) != len(foreignKey.ReferencedColumns) {
		validator.report(lynxmodelerDtos.SeverityError, "foreignKeyColumnCount", table.Name, "", params)
		return
	}
	for columnIndex, columnName := range foreignKey.Columns {
		referencedColumn := findColumn(referenced, foreignKey.ReferencedColumns[columnIndex])
		if referencedColumn == nil {
			validator.report(lynxmodelerDtos.SeverityError, "foreignKeyReferencedColumnMissing", table.Name, foreignKey.ReferencedColumns[columnIndex], map[string]string{
				"constraint": foreignKey.Name,
				"table":      referenced.Name,
			})
			continue
		}
		sourceColumn := findColumn(table, columnName)
		if sourceColumn != nil && comparableType(sourceColumn) != comparableType(referencedColumn) {
			validator.report(lynxmodelerDtos.SeverityWarning, "foreignKeyTypeMismatch", table.Name, columnName, map[string]string{
				"constraint":     foreignKey.Name,
				"type":           validator.dialect.FormatType(*sourceColumn),
				"referencedType": validator.dialect.FormatType(*referencedColumn),
			})
		}
	}
	onDelete := strings.ToUpper(strings.TrimSpace(foreignKey.OnDelete))
	if onDelete != "" && !validator.dialect.deleteActions[onDelete] {
		validator.report(lynxmodelerDtos.SeverityWarning, "unsupportedDeleteAction", table.Name, "", map[string]string{
			"constraint": foreignKey.Name,
			"action":     onDelete,
		})
	}
	onUpdate := strings.ToUpper(strings.TrimSpace(foreignKey.OnUpdate))
	if onUpdate != "" && onUpdate != actionNone && !validator.dialect.supportsOnUpdate {
		validator.report(lynxmodelerDtos.SeverityWarning, "onUpdateUnsupported", table.Name, "", params)
	}
	if !hasSupportingIndex(table, foreignKey.Columns) {
		validator.report(lynxmodelerDtos.SeverityWarning, "foreignKeyWithoutIndex", table.Name, "", params)
	}
}

func (validator *validator) checkObjectNames(model lynxmodelerDtos.ModelDto) {
	namesByScope := map[string]map[string]bool{}
	register := func(scope string, name string, table string) {
		if name == "" {
			return
		}
		if namesByScope[scope] == nil {
			namesByScope[scope] = map[string]bool{}
		}
		normalized := strings.ToLower(name)
		if namesByScope[scope][normalized] {
			validator.report(lynxmodelerDtos.SeverityError, "duplicateObjectName", table, "", map[string]string{"name": name})
		}
		namesByScope[scope][normalized] = true
	}
	for _, table := range model.Tables {
		indexScope := "index:" + table.Schema
		if validator.dialect == mysqlDialect {
			indexScope = "index:" + table.Schema + "." + table.Name
		}
		constraintScope := "constraint:" + table.Schema
		if validator.dialect == postgresDialect {
			constraintScope = "constraint:" + table.Schema + "." + table.Name
		}
		indexBacked := []string{}
		if table.PrimaryKey != nil && validator.dialect != mysqlDialect {
			indexBacked = append(indexBacked, table.PrimaryKey.Name)
		}
		for _, unique := range table.Uniques {
			indexBacked = append(indexBacked, unique.Name)
		}
		for _, name := range indexBacked {
			validator.checkIdentifier(name, table.Name, "")
			register(indexScope, name, table.Name)
			if validator.dialect == oracleDialect {
				register(constraintScope, name, table.Name)
			}
		}
		for _, foreignKey := range table.ForeignKeys {
			validator.checkIdentifier(foreignKey.Name, table.Name, "")
			register(constraintScope, foreignKey.Name, table.Name)
		}
		for _, check := range table.Checks {
			register(constraintScope, check.Name, table.Name)
		}
		for _, exclude := range table.Excludes {
			register(constraintScope, exclude.Name, table.Name)
			register(indexScope, exclude.Name, table.Name)
		}
		for _, index := range table.Indexes {
			validator.checkIdentifier(index.Name, table.Name, "")
			register(indexScope, index.Name, table.Name)
		}
		triggerScope := "trigger:" + table.Schema
		if validator.dialect == postgresDialect {
			triggerScope = "trigger:" + table.Schema + "." + table.Name
		}
		for _, trigger := range table.Triggers {
			register(triggerScope, trigger.Name, table.Name)
		}
		for _, rule := range table.Rules {
			register("rule:"+table.Schema+"."+table.Name, rule.Name, table.Name)
		}
	}
}

func (validator *validator) reportType(severity string, code string, userType lynxmodelerDtos.UserTypeDto, params map[string]string) {
	typeParams := map[string]string{"typeName": userType.Name}
	for key, value := range params {
		typeParams[key] = value
	}
	validator.report(severity, code, "", "", typeParams)
}

func (validator *validator) checkTypeAttributes(userType lynxmodelerDtos.UserTypeDto) {
	if len(userType.Attributes) == 0 {
		validator.reportType(lynxmodelerDtos.SeverityError, "compositeWithoutAttributes", userType, nil)
	}
	seenAttributes := map[string]bool{}
	for _, attribute := range userType.Attributes {
		if strings.TrimSpace(attribute.Name) == "" || strings.TrimSpace(attribute.DataType) == "" {
			validator.reportType(lynxmodelerDtos.SeverityError, "typeAttributeIncomplete", userType, nil)
			continue
		}
		normalized := strings.ToLower(attribute.Name)
		if seenAttributes[normalized] {
			validator.reportType(lynxmodelerDtos.SeverityError, "duplicateTypeAttribute", userType, map[string]string{"name": attribute.Name})
		}
		seenAttributes[normalized] = true
	}
}

func (validator *validator) checkEnumValues(userType lynxmodelerDtos.UserTypeDto) {
	if len(userType.Values) == 0 {
		validator.reportType(lynxmodelerDtos.SeverityError, "enumWithoutValues", userType, nil)
	}
	seenValues := map[string]bool{}
	for _, value := range userType.Values {
		if value == "" {
			validator.reportType(lynxmodelerDtos.SeverityError, "enumEmptyValue", userType, nil)
			continue
		}
		if seenValues[value] {
			validator.reportType(lynxmodelerDtos.SeverityError, "duplicateEnumValue", userType, map[string]string{"value": value})
		}
		seenValues[value] = true
	}
}

func (validator *validator) checkTypes(model lynxmodelerDtos.ModelDto, tableNames map[string]bool) {
	seenTypes := map[string]bool{}
	for _, userType := range model.Types {
		if strings.TrimSpace(userType.Name) == "" {
			validator.report(lynxmodelerDtos.SeverityError, "typeNameRequired", "", "", nil)
			continue
		}
		qualifiedName := strings.ToLower(userType.Schema + "." + userType.Name)
		if seenTypes[qualifiedName] || tableNames[qualifiedName] {
			validator.reportType(lynxmodelerDtos.SeverityError, "duplicateType", userType, nil)
		}
		seenTypes[qualifiedName] = true
		validator.checkIdentifier(userType.Name, "", "")
		if !validator.dialect.SupportsTypeKind(userType.Kind) {
			validator.reportType(lynxmodelerDtos.SeverityError, "typeKindUnsupported", userType, map[string]string{"kind": userType.Kind})
			continue
		}
		switch userType.Kind {
		case lynxmodelerDtos.TypeKindEnum:
			validator.checkEnumValues(userType)
		case lynxmodelerDtos.TypeKindComposite:
			validator.checkTypeAttributes(userType)
		case lynxmodelerDtos.TypeKindDomain:
			if strings.TrimSpace(userType.BaseType) == "" {
				validator.reportType(lynxmodelerDtos.SeverityError, "domainBaseTypeRequired", userType, nil)
			}
		}
	}
}

func (validator *validator) checkIndex(table *lynxmodelerDtos.TableDto, index lynxmodelerDtos.IndexDto) {
	params := map[string]string{"index": index.Name}
	definition := strings.TrimSpace(index.Definition)
	if definition != "" {
		if index.Name != "" && !strings.Contains(strings.ToLower(definition), strings.ToLower(index.Name)) {
			validator.report(lynxmodelerDtos.SeverityWarning, "indexDefinitionName", table.Name, "", params)
		}
		return
	}
	if len(index.Columns) == 0 {
		validator.report(lynxmodelerDtos.SeverityWarning, "indexWithoutColumns", table.Name, "", params)
	}
	if strings.TrimSpace(index.Where) != "" && validator.dialect != postgresDialect {
		validator.report(lynxmodelerDtos.SeverityError, "partialIndexUnsupported", table.Name, "", params)
	}
}

func ValidateModel(model lynxmodelerDtos.ModelDto) ([]lynxmodelerDtos.IssueDto, error) {
	dialect, supported := DialectByName(model.Dialect)
	if !supported {
		return nil, errUnsupportedDialect.With("dialect", model.Dialect)
	}
	validator := &validator{model: model, dialect: dialect, issues: []lynxmodelerDtos.IssueDto{}}
	tables := tablesByID(model)
	seenTables := map[string]bool{}

	for tableIndex := range model.Tables {
		table := &model.Tables[tableIndex]
		if strings.TrimSpace(table.Name) == "" {
			validator.report(lynxmodelerDtos.SeverityError, "tableNameRequired", "", "", nil)
			continue
		}
		qualifiedName := strings.ToLower(table.Schema + "." + table.Name)
		if seenTables[qualifiedName] {
			validator.report(lynxmodelerDtos.SeverityError, "duplicateTable", table.Name, "", nil)
		}
		seenTables[qualifiedName] = true
		validator.checkIdentifier(table.Name, table.Name, "")
		if len(table.Columns) == 0 {
			validator.report(lynxmodelerDtos.SeverityWarning, "tableWithoutColumns", table.Name, "", nil)
		}

		seenColumns := map[string]bool{}
		for columnIndex := range table.Columns {
			validator.checkColumn(table, &table.Columns[columnIndex], seenColumns)
		}

		if table.PrimaryKey == nil || len(table.PrimaryKey.Columns) == 0 {
			validator.report(lynxmodelerDtos.SeverityWarning, "tableWithoutPrimaryKey", table.Name, "", nil)
		} else {
			validator.checkColumns(table, table.PrimaryKey.Columns, table.PrimaryKey.Name)
		}
		for _, unique := range table.Uniques {
			validator.checkColumns(table, unique.Columns, unique.Name)
		}
		for _, foreignKey := range table.ForeignKeys {
			validator.checkForeignKey(table, foreignKey, tables)
		}
		validator.checkTriggersAndRules(table)
		validator.checkConstraintOptions(table)
		for _, index := range table.Indexes {
			validator.checkIndex(table, index)
		}
	}
	validator.checkTypes(model, seenTables)
	validator.checkObjectNames(model)
	if dialect == mysqlDialect {
		validator.checkMysqlModel(model)
	}
	return validator.issues, nil
}

package lynxmodelerFunctions

import (
	"encoding/json"
	"regexp"
	"strconv"
	"strings"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

type convertedType struct {
	name     string
	scale    *int
	length   *int
	lossy    bool
	identity bool
}

type typeConverter func(column lynxmodelerDtos.ColumnDto) convertedType

type defaultRule struct {
	pattern     *regexp.Regexp
	replacement string
}

func intPointer(value int) *int {
	return &value
}

func keepSize(name string, column lynxmodelerDtos.ColumnDto) convertedType {
	return convertedType{name: name, length: column.Length, scale: column.Scale}
}

func fixed(name string, length *int, scale *int, lossy bool) typeConverter {
	return func(lynxmodelerDtos.ColumnDto) convertedType {
		return convertedType{name: name, length: length, scale: scale, lossy: lossy}
	}
}

func identityNumber(precision int) typeConverter {
	return func(lynxmodelerDtos.ColumnDto) convertedType {
		return convertedType{name: "NUMBER", length: intPointer(precision), identity: true}
	}
}

func toVarchar2(column lynxmodelerDtos.ColumnDto) convertedType {
	if column.Length == nil {
		return convertedType{name: "VARCHAR2", length: intPointer(4000), lossy: true}
	}
	if *column.Length > 4000 {
		return convertedType{name: "CLOB", lossy: true}
	}
	return convertedType{name: "VARCHAR2", length: column.Length}
}

func toOracleTimestamp(name string) typeConverter {
	return func(column lynxmodelerDtos.ColumnDto) convertedType {
		return convertedType{name: name, length: column.Length}
	}
}

var postgresToOracle = map[string]typeConverter{
	"smallint":                    fixed("NUMBER", intPointer(5), nil, false),
	"integer":                     fixed("NUMBER", intPointer(10), nil, false),
	"int":                         fixed("NUMBER", intPointer(10), nil, false),
	"int4":                        fixed("NUMBER", intPointer(10), nil, false),
	"bigint":                      fixed("NUMBER", intPointer(19), nil, false),
	"int8":                        fixed("NUMBER", intPointer(19), nil, false),
	"smallserial":                 identityNumber(5),
	"serial":                      identityNumber(10),
	"bigserial":                   identityNumber(19),
	"numeric":                     func(column lynxmodelerDtos.ColumnDto) convertedType { return keepSize("NUMBER", column) },
	"decimal":                     func(column lynxmodelerDtos.ColumnDto) convertedType { return keepSize("NUMBER", column) },
	"real":                        fixed("BINARY_FLOAT", nil, nil, false),
	"double precision":            fixed("BINARY_DOUBLE", nil, nil, false),
	"money":                       fixed("NUMBER", intPointer(19), intPointer(4), true),
	"varchar":                     toVarchar2,
	"character varying":           toVarchar2,
	"char":                        func(column lynxmodelerDtos.ColumnDto) convertedType { return keepSize("CHAR", column) },
	"character":                   func(column lynxmodelerDtos.ColumnDto) convertedType { return keepSize("CHAR", column) },
	"text":                        fixed("CLOB", nil, nil, false),
	"citext":                      fixed("CLOB", nil, nil, true),
	"boolean":                     fixed("NUMBER", intPointer(1), nil, true),
	"bool":                        fixed("NUMBER", intPointer(1), nil, true),
	"date":                        fixed("DATE", nil, nil, false),
	"time":                        fixed("TIMESTAMP", nil, nil, true),
	"timetz":                      fixed("TIMESTAMP WITH TIME ZONE", nil, nil, true),
	"timestamp":                   toOracleTimestamp("TIMESTAMP"),
	"timestamp without time zone": toOracleTimestamp("TIMESTAMP"),
	"timestamptz":                 toOracleTimestamp("TIMESTAMP WITH TIME ZONE"),
	"timestamp with time zone":    toOracleTimestamp("TIMESTAMP WITH TIME ZONE"),
	"interval":                    fixed("INTERVAL DAY TO SECOND", nil, nil, true),
	"uuid":                        fixed("RAW", intPointer(16), nil, true),
	"json":                        fixed("JSON", nil, nil, false),
	"jsonb":                       fixed("JSON", nil, nil, false),
	"xml":                         fixed("XMLTYPE", nil, nil, false),
	"bytea":                       fixed("BLOB", nil, nil, false),
	"bit":                         fixed("RAW", intPointer(2000), nil, true),
	"varbit":                      fixed("RAW", intPointer(2000), nil, true),
	"inet":                        fixed("VARCHAR2", intPointer(45), nil, true),
	"cidr":                        fixed("VARCHAR2", intPointer(45), nil, true),
	"macaddr":                     fixed("VARCHAR2", intPointer(17), nil, true),
}

func fromOracleNumber(column lynxmodelerDtos.ColumnDto) convertedType {
	if column.Length == nil {
		return convertedType{name: "numeric"}
	}
	if column.Scale != nil && *column.Scale != 0 {
		return keepSize("numeric", column)
	}
	switch precision := *column.Length; {
	case precision <= 4:
		return convertedType{name: "smallint"}
	case precision <= 9:
		return convertedType{name: "integer"}
	case precision <= 19:
		return convertedType{name: "bigint"}
	}
	return convertedType{name: "numeric", length: column.Length}
}

func toPostgresTimestamp(name string) typeConverter {
	return func(column lynxmodelerDtos.ColumnDto) convertedType {
		return convertedType{name: name, length: column.Length}
	}
}

var oracleToPostgres = map[string]typeConverter{
	"number":                         fromOracleNumber,
	"integer":                        fixed("integer", nil, nil, false),
	"float":                          fixed("double precision", nil, nil, false),
	"binary_float":                   fixed("real", nil, nil, false),
	"binary_double":                  fixed("double precision", nil, nil, false),
	"varchar2":                       func(column lynxmodelerDtos.ColumnDto) convertedType { return keepSize("varchar", column) },
	"nvarchar2":                      func(column lynxmodelerDtos.ColumnDto) convertedType { return keepSize("varchar", column) },
	"varchar":                        func(column lynxmodelerDtos.ColumnDto) convertedType { return keepSize("varchar", column) },
	"char":                           func(column lynxmodelerDtos.ColumnDto) convertedType { return keepSize("char", column) },
	"nchar":                          func(column lynxmodelerDtos.ColumnDto) convertedType { return keepSize("char", column) },
	"clob":                           fixed("text", nil, nil, false),
	"nclob":                          fixed("text", nil, nil, false),
	"long":                           fixed("text", nil, nil, false),
	"boolean":                        fixed("boolean", nil, nil, false),
	"date":                           fixed("timestamp", intPointer(0), nil, true),
	"timestamp":                      toPostgresTimestamp("timestamp"),
	"timestamp with time zone":       toPostgresTimestamp("timestamptz"),
	"timestamp with local time zone": toPostgresTimestamp("timestamptz"),
	"interval year to month":         fixed("interval", nil, nil, false),
	"interval day to second":         fixed("interval", nil, nil, false),
	"json":                           fixed("jsonb", nil, nil, false),
	"xmltype":                        fixed("xml", nil, nil, false),
	"blob":                           fixed("bytea", nil, nil, false),
	"raw":                            fixed("bytea", nil, nil, false),
	"long raw":                       fixed("bytea", nil, nil, false),
	"rowid":                          fixed("varchar", intPointer(18), nil, true),
}

var postgresToOracleDefaults = []defaultRule{
	{regexp.MustCompile(`(?i)^\s*(now\(\)|current_timestamp|localtimestamp)\s*$`), "CURRENT_TIMESTAMP"},
	{regexp.MustCompile(`(?i)^\s*current_date\s*$`), "CURRENT_DATE"},
	{regexp.MustCompile(`(?i)^\s*true\s*$`), "1"},
	{regexp.MustCompile(`(?i)^\s*false\s*$`), "0"},
	{regexp.MustCompile(`(?i)^\s*(gen_random_uuid|uuid_generate_v4)\(\)\s*$`), "SYS_GUID()"},
	{regexp.MustCompile(`(?i)^\s*nextval\('([^']+)'(::regclass)?\)\s*$`), "$1.NEXTVAL"},
}

var oracleToPostgresDefaults = []defaultRule{
	{regexp.MustCompile(`(?i)^\s*(sysdate|systimestamp|current_timestamp)\s*$`), "CURRENT_TIMESTAMP"},
	{regexp.MustCompile(`(?i)^\s*current_date\s*$`), "CURRENT_DATE"},
	{regexp.MustCompile(`(?i)^\s*sys_guid\(\)\s*$`), "gen_random_uuid()"},
	{regexp.MustCompile(`(?i)^\s*([\w$#."]+)\.nextval\s*$`), "nextval('$1')"},
}

var portableDefault = regexp.MustCompile(`^\s*(-?\d+(\.\d+)?|'([^']|'')*'|NULL)\s*$`)

func convertDefault(value string, rules []defaultRule) (string, bool) {
	if strings.TrimSpace(value) == "" || portableDefault.MatchString(value) {
		return value, true
	}
	for _, rule := range rules {
		if rule.pattern.MatchString(value) {
			return rule.pattern.ReplaceAllString(strings.TrimSpace(value), rule.replacement), true
		}
	}
	return value, false
}

var postgresOnlyIndexMethods = wordSet([]string{"GIN", "GIST", "BRIN", "HASH", "SPGIST"})

func cloneModel(model lynxmodelerDtos.ModelDto) lynxmodelerDtos.ModelDto {
	content, _ := json.Marshal(model)
	var clone lynxmodelerDtos.ModelDto
	_ = json.Unmarshal(content, &clone)
	return clone
}

type conversionRules struct {
	types    map[string]typeConverter
	defaults []defaultRule
}

type dialectPair struct {
	source string
	target string
}

var conversionsByPair = map[dialectPair]conversionRules{
	{lynxmodelerDtos.DialectPostgres, lynxmodelerDtos.DialectOracle}: {postgresToOracle, postgresToOracleDefaults},
	{lynxmodelerDtos.DialectOracle, lynxmodelerDtos.DialectPostgres}: {oracleToPostgres, oracleToPostgresDefaults},
	{lynxmodelerDtos.DialectPostgres, lynxmodelerDtos.DialectMysql}:  {postgresToMysql, postgresToMysqlDefaults},
	{lynxmodelerDtos.DialectMysql, lynxmodelerDtos.DialectPostgres}:  {mysqlToPostgres, mysqlToPostgresDefaults},
}

var arrayTargetTypes = map[string]string{
	lynxmodelerDtos.DialectMysql:  "json",
	lynxmodelerDtos.DialectOracle: "CLOB",
}

func convertThroughPostgres(model lynxmodelerDtos.ModelDto, targetDialect string) (lynxmodelerDtos.ModelDto, []lynxmodelerDtos.IssueDto, error) {
	intermediate, firstIssues, err := ConvertModel(model, lynxmodelerDtos.DialectPostgres)
	if err != nil {
		return model, nil, err
	}
	converted, secondIssues, err := ConvertModel(intermediate, targetDialect)
	if err != nil {
		return model, nil, err
	}
	return converted, append(firstIssues, secondIssues...), nil
}

func removedIndexMethod(target *Dialect, method string) bool {
	switch target {
	case oracleDialect:
		return postgresOnlyIndexMethods[method] || mysqlOnlyIndexMethods[method]
	case mysqlDialect:
		return mysqlUnsupportedIndexMethods[method]
	}
	return method == "BITMAP" || mysqlOnlyIndexMethods[method]
}

func ConvertModel(model lynxmodelerDtos.ModelDto, targetDialect string) (lynxmodelerDtos.ModelDto, []lynxmodelerDtos.IssueDto, error) {
	source, sourceSupported := DialectByName(model.Dialect)
	if !sourceSupported {
		return model, nil, errUnsupportedDialect.With("dialect", model.Dialect)
	}
	target, supported := DialectByName(targetDialect)
	if !supported {
		return model, nil, errUnsupportedDialect.With("dialect", targetDialect)
	}
	issues := []lynxmodelerDtos.IssueDto{}
	if model.Dialect == targetDialect {
		return model, issues, nil
	}
	report := func(code string, table string, column string, params map[string]string) {
		issues = append(issues, lynxmodelerDtos.IssueDto{Code: code, Table: table, Column: column, Params: params, Severity: lynxmodelerDtos.SeverityWarning})
	}

	rules, direct := conversionsByPair[dialectPair{model.Dialect, targetDialect}]
	if !direct {
		return convertThroughPostgres(model, targetDialect)
	}
	converters, defaultRules := rules.types, rules.defaults

	converted := cloneModel(model)
	NormalizeModel(&converted)
	converted.Dialect = targetDialect

	convertSchema := func(schema string) string {
		if target == mysqlDialect {
			return ""
		}
		if target == oracleDialect && schema == lynxmodelerDtos.DefaultPostgresSchema {
			return ""
		}
		if target == postgresDialect && schema == "" {
			return lynxmodelerDtos.DefaultPostgresSchema
		}
		return schema
	}

	keptTypes := make([]lynxmodelerDtos.UserTypeDto, 0, len(converted.Types))
	removedTypes := []lynxmodelerDtos.UserTypeDto{}
	for _, userType := range converted.Types {
		if !target.SupportsTypeKind(userType.Kind) {
			removedTypes = append(removedTypes, userType)
			continue
		}
		userType.Schema = convertSchema(userType.Schema)
		for attributeIndex := range userType.Attributes {
			attribute := &userType.Attributes[attributeIndex]
			attributeColumn := lynxmodelerDtos.ColumnDto{DataType: attribute.DataType, Length: attribute.Length, Scale: attribute.Scale}
			if converter, known := converters[strings.ToLower(strings.TrimSpace(attribute.DataType))]; known {
				result := converter(attributeColumn)
				attribute.DataType, attribute.Length, attribute.Scale = result.name, result.length, result.scale
			} else if findUserType(model.Types, attribute.DataType) == nil {
				report("typeNotConverted", userType.Name, attribute.Name, map[string]string{"type": source.FormatType(attributeColumn)})
			}
		}
		keptTypes = append(keptTypes, userType)
	}
	converted.Types = keptTypes
	keptSchemas := make([]string, 0, len(converted.Schemas))
	for _, schema := range converted.Schemas {
		if convertedSchema := convertSchema(schema); convertedSchema != "" && convertedSchema != lynxmodelerDtos.DefaultPostgresSchema {
			keptSchemas = append(keptSchemas, convertedSchema)
		}
	}
	converted.Schemas = keptSchemas
	if target == mysqlDialect {
		if mergedSchemas := modelSchemas(model); len(mergedSchemas) > 0 {
			report("schemasMerged", "", "", map[string]string{"schemas": strings.Join(mergedSchemas, ", ")})
		}
		converted.Schemas = []string{}
	}
	for _, userType := range removedTypes {
		report("userTypeRemoved", "", "", map[string]string{"typeName": userType.Name, "kind": userType.Kind})
	}

	for tableIndex := range converted.Tables {
		table := &converted.Tables[tableIndex]
		table.Schema = convertSchema(table.Schema)
		for columnIndex := range table.Columns {
			column := &table.Columns[columnIndex]
			if removedType := findUserType(removedTypes, column.DataType); removedType != nil {
				inlineUserType(table, column, *removedType, target)
				report("userTypeInlined", table.Name, column.Name, map[string]string{"typeName": removedType.Name, "type": source.FormatType(*column)})
			}
			originalType := source.FormatType(*column)
			arrayType, arraysReplaced := arrayTargetTypes[targetDialect]
			if userType := findUserType(model.Types, column.DataType); userType != nil && target.SupportsTypeKind(userType.Kind) {
				column.DataType = userType.Name
				if typeSchema := convertSchema(userType.Schema); typeSchema != "" && typeSchema != lynxmodelerDtos.DefaultPostgresSchema {
					column.DataType = typeSchema + "." + userType.Name
				}
			} else if column.Dimensions > 0 && arraysReplaced {
				column.DataType, column.Length, column.Scale, column.Dimensions = arrayType, nil, nil, 0
				report("arrayConverted", table.Name, column.Name, map[string]string{"type": originalType, "to": arrayType})
			} else if converter, known := converters[strings.ToLower(strings.TrimSpace(column.DataType))]; known {
				result := converter(*column)
				column.DataType, column.Length, column.Scale = result.name, result.length, result.scale
				if result.identity {
					column.Identity = true
					column.DefaultValue = ""
				}
				if result.lossy {
					report("typeConvertedWithLoss", table.Name, column.Name, map[string]string{
						"from": originalType,
						"to":   target.FormatType(*column),
					})
				}
			} else {
				report("typeNotConverted", table.Name, column.Name, map[string]string{"type": originalType})
			}
			if convertedDefault, portable := convertDefault(column.DefaultValue, defaultRules); portable {
				column.DefaultValue = convertedDefault
			} else {
				report("defaultNotConverted", table.Name, column.Name, map[string]string{"value": column.DefaultValue})
			}
		}
		for foreignKeyIndex := range table.ForeignKeys {
			foreignKey := &table.ForeignKeys[foreignKeyIndex]
			onDelete := strings.ToUpper(strings.TrimSpace(foreignKey.OnDelete))
			if onDelete != "" && !target.deleteActions[onDelete] {
				report("deleteActionRemoved", table.Name, "", map[string]string{"constraint": foreignKey.Name, "action": onDelete})
				foreignKey.OnDelete = ""
			}
			onUpdate := strings.ToUpper(strings.TrimSpace(foreignKey.OnUpdate))
			if onUpdate != "" && onUpdate != actionNone && !target.supportsOnUpdate {
				report("updateActionRemoved", table.Name, "", map[string]string{"constraint": foreignKey.Name, "action": onUpdate})
				foreignKey.OnUpdate = ""
			}
		}
		for indexPosition := range table.Indexes {
			index := &table.Indexes[indexPosition]
			method := strings.ToUpper(strings.TrimSpace(index.Method))
			if method != "" && removedIndexMethod(target, method) {
				report("indexMethodRemoved", table.Name, "", map[string]string{"index": index.Name, "method": method})
				index.Method = ""
			}
		}
		adjustConstraintOptions(table, target, report)
		for _, trigger := range table.Triggers {
			report("triggerRemoved", table.Name, "", map[string]string{"name": trigger.Name})
		}
		for _, rule := range table.Rules {
			report("ruleRemoved", table.Name, "", map[string]string{"name": rule.Name})
		}
		table.Rules = []lynxmodelerDtos.RuleDto{}
		table.Triggers = []lynxmodelerDtos.TriggerDto{}
	}
	for sequenceIndex := range converted.Sequences {
		sequence := &converted.Sequences[sequenceIndex]
		sequence.Schema = convertSchema(sequence.Schema)
	}
	if source == postgresDialect {
		dedupeConstraintNames(&converted, target, report)
	}
	if target == mysqlDialect {
		for _, sequence := range converted.Sequences {
			report("sequenceRemoved", "", "", map[string]string{"name": sequence.Name})
		}
		converted.Sequences = []lynxmodelerDtos.SequenceDto{}
	}
	return converted, issues, nil
}

var domainValuePlaceholder = regexp.MustCompile(`(?i)\bVALUE\b`)

func inlineUserType(table *lynxmodelerDtos.TableDto, column *lynxmodelerDtos.ColumnDto, userType lynxmodelerDtos.UserTypeDto, target *Dialect) {
	quotedColumn := target.QuoteIdentifier(column.Name)
	checkExpression := ""
	switch userType.Kind {
	case lynxmodelerDtos.TypeKindEnum:
		longestValue := 1
		labels := make([]string, len(userType.Values))
		for valueIndex, value := range userType.Values {
			labels[valueIndex] = sqlLiteral(value)
			longestValue = max(longestValue, len([]rune(value)))
		}
		column.DataType, column.Length, column.Scale = "varchar", intPointer(longestValue), nil
		if len(labels) > 0 {
			checkExpression = quotedColumn + " IN (" + strings.Join(labels, ", ") + ")"
		}
	case lynxmodelerDtos.TypeKindDomain:
		column.DataType, column.Length, column.Scale = userType.BaseType, userType.Length, userType.Scale
		column.NotNull = column.NotNull || userType.NotNull
		if strings.TrimSpace(column.DefaultValue) == "" {
			column.DefaultValue = userType.DefaultValue
		}
		if strings.TrimSpace(userType.Check) != "" {
			checkExpression = domainValuePlaceholder.ReplaceAllLiteralString(userType.Check, quotedColumn)
		}
	}
	if checkExpression == "" {
		return
	}
	existingNames := make([]string, 0, len(table.Checks))
	for _, check := range table.Checks {
		existingNames = append(existingNames, strings.ToLower(check.Name))
	}
	checkName := table.Name + "_" + column.Name + "_ck"
	for suffix := 2; containsName(existingNames, checkName); suffix++ {
		checkName = table.Name + "_" + column.Name + "_ck" + strconv.Itoa(suffix)
	}
	table.Checks = append(table.Checks, lynxmodelerDtos.CheckConstraintDto{Name: checkName, Expression: checkExpression})
}

func containsName(names []string, name string) bool {
	for _, candidate := range names {
		if candidate == strings.ToLower(name) {
			return true
		}
	}
	return false
}

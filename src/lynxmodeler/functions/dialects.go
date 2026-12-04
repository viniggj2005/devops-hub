package lynxmodelerFunctions

import (
	"regexp"
	"strconv"
	"strings"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

const (
	lengthNone     = "none"
	lengthOptional = "optional"
	lengthRequired = "required"
)

type dataType struct {
	name     string
	scale    bool
	length   string
	category string
}

type Dialect struct {
	name                string
	quote               string
	catalog             []dataType
	reserved            map[string]bool
	plainName           *regexp.Regexp
	maxIdentifier       int
	legacyMaxIdentifier int
	maxTimePrecision    int
	supportsOnUpdate    bool
	supportsSchemas     bool
	typeKinds           map[string]bool
	deleteActions       map[string]bool
}

var postgresReservedWords = strings.Fields(`
	ALL ANALYSE ANALYZE AND ANY ARRAY AS ASC ASYMMETRIC AUTHORIZATION BINARY BOTH CASE CAST CHECK COLLATE
	COLLATION COLUMN CONCURRENTLY CONSTRAINT CREATE CROSS CURRENT_CATALOG CURRENT_DATE CURRENT_ROLE
	CURRENT_SCHEMA CURRENT_TIME CURRENT_TIMESTAMP CURRENT_USER DEFAULT DEFERRABLE DESC DISTINCT DO ELSE END
	EXCEPT FALSE FETCH FOR FOREIGN FREEZE FROM FULL GRANT GROUP HAVING ILIKE IN INITIALLY INNER INTERSECT INTO
	IS ISNULL JOIN LATERAL LEADING LEFT LIKE LIMIT LOCALTIME LOCALTIMESTAMP NATURAL NOT NOTNULL NULL OFFSET ON
	ONLY OR ORDER OUTER OVERLAPS PLACING PRIMARY REFERENCES RETURNING RIGHT SELECT SESSION_USER SIMILAR SOME
	SYMMETRIC SYSTEM_USER TABLE TABLESAMPLE THEN TO TRAILING TRUE UNION UNIQUE USER USING VARIADIC VERBOSE
	WHEN WHERE WINDOW WITH`)

var oracleReservedWords = strings.Fields(`
	ACCESS ADD ALL ALTER AND ANY AS ASC AUDIT BETWEEN BY CHAR CHECK CLUSTER COLUMN COMMENT COMPRESS CONNECT
	CREATE CURRENT DATE DECIMAL DEFAULT DELETE DESC DISTINCT DROP ELSE EXCLUSIVE EXISTS FILE FLOAT FOR FROM
	GRANT GROUP HAVING IDENTIFIED IMMEDIATE IN INCREMENT INDEX INITIAL INSERT INTEGER INTERSECT INTO IS LEVEL
	LIKE LOCK LONG MAXEXTENTS MINUS MLSLABEL MODE MODIFY NOAUDIT NOCOMPRESS NOT NOWAIT NULL NUMBER OF OFFLINE
	ON ONLINE OPTION OR ORDER PCTFREE PRIOR PUBLIC RAW RENAME RESOURCE REVOKE ROW ROWID ROWNUM ROWS SELECT
	SESSION SET SHARE SIZE SMALLINT START SUCCESSFUL SYNONYM SYSDATE TABLE THEN TO TRIGGER UID UNION UNIQUE
	UPDATE USER VALIDATE VALUES VARCHAR VARCHAR2 VIEW WHENEVER WHERE WITH`)

var postgresDialect = &Dialect{
	name:             lynxmodelerDtos.DialectPostgres,
	quote:            `"`,
	reserved:         wordSet(postgresReservedWords),
	plainName:        regexp.MustCompile(`^[a-z_][a-z0-9_$]*$`),
	maxIdentifier:    63,
	maxTimePrecision: 6,
	supportsSchemas:  true,
	supportsOnUpdate: true,
	typeKinds:        wordSet([]string{lynxmodelerDtos.TypeKindEnum, lynxmodelerDtos.TypeKindDomain, lynxmodelerDtos.TypeKindComposite}),
	deleteActions:    wordSet([]string{"NO ACTION", "RESTRICT", "CASCADE", "SET NULL", "SET DEFAULT"}),
	catalog: []dataType{
		{name: "smallint", length: lengthNone, category: "numeric"},
		{name: "integer", length: lengthNone, category: "numeric"},
		{name: "bigint", length: lengthNone, category: "numeric"},
		{name: "smallserial", length: lengthNone, category: "numeric"},
		{name: "serial", length: lengthNone, category: "numeric"},
		{name: "bigserial", length: lengthNone, category: "numeric"},
		{name: "numeric", length: lengthOptional, scale: true, category: "numeric"},
		{name: "real", length: lengthNone, category: "numeric"},
		{name: "double precision", length: lengthNone, category: "numeric"},
		{name: "money", length: lengthNone, category: "numeric"},
		{name: "varchar", length: lengthOptional, category: "text"},
		{name: "char", length: lengthOptional, category: "text"},
		{name: "text", length: lengthNone, category: "text"},
		{name: "citext", length: lengthNone, category: "text"},
		{name: "boolean", length: lengthNone, category: "boolean"},
		{name: "date", length: lengthNone, category: "datetime"},
		{name: "time", length: lengthOptional, category: "datetime"},
		{name: "timetz", length: lengthOptional, category: "datetime"},
		{name: "timestamp", length: lengthOptional, category: "datetime"},
		{name: "timestamptz", length: lengthOptional, category: "datetime"},
		{name: "interval", length: lengthNone, category: "datetime"},
		{name: "uuid", length: lengthNone, category: "other"},
		{name: "json", length: lengthNone, category: "document"},
		{name: "jsonb", length: lengthNone, category: "document"},
		{name: "xml", length: lengthNone, category: "document"},
		{name: "bytea", length: lengthNone, category: "binary"},
		{name: "bit", length: lengthOptional, category: "binary"},
		{name: "varbit", length: lengthOptional, category: "binary"},
		{name: "inet", length: lengthNone, category: "network"},
		{name: "cidr", length: lengthNone, category: "network"},
		{name: "macaddr", length: lengthNone, category: "network"},
		{name: "tsvector", length: lengthNone, category: "other"},
		{name: "point", length: lengthNone, category: "other"},
	},
}

var oracleDialect = &Dialect{
	name:                lynxmodelerDtos.DialectOracle,
	quote:               `"`,
	reserved:            wordSet(oracleReservedWords),
	plainName:           regexp.MustCompile(`^[A-Za-z][A-Za-z0-9_$#]*$`),
	maxIdentifier:       128,
	maxTimePrecision:    9,
	legacyMaxIdentifier: 30,
	typeKinds:           wordSet([]string{lynxmodelerDtos.TypeKindComposite}),
	deleteActions:       wordSet([]string{"NO ACTION", "CASCADE", "SET NULL"}),
	catalog: []dataType{
		{name: "NUMBER", length: lengthOptional, scale: true, category: "numeric"},
		{name: "FLOAT", length: lengthOptional, category: "numeric"},
		{name: "BINARY_FLOAT", length: lengthNone, category: "numeric"},
		{name: "BINARY_DOUBLE", length: lengthNone, category: "numeric"},
		{name: "VARCHAR2", length: lengthRequired, category: "text"},
		{name: "NVARCHAR2", length: lengthRequired, category: "text"},
		{name: "CHAR", length: lengthOptional, category: "text"},
		{name: "NCHAR", length: lengthOptional, category: "text"},
		{name: "CLOB", length: lengthNone, category: "text"},
		{name: "NCLOB", length: lengthNone, category: "text"},
		{name: "BOOLEAN", length: lengthNone, category: "boolean"},
		{name: "DATE", length: lengthNone, category: "datetime"},
		{name: "TIMESTAMP", length: lengthOptional, category: "datetime"},
		{name: "TIMESTAMP WITH TIME ZONE", length: lengthOptional, category: "datetime"},
		{name: "TIMESTAMP WITH LOCAL TIME ZONE", length: lengthOptional, category: "datetime"},
		{name: "INTERVAL YEAR TO MONTH", length: lengthNone, category: "datetime"},
		{name: "INTERVAL DAY TO SECOND", length: lengthNone, category: "datetime"},
		{name: "JSON", length: lengthNone, category: "document"},
		{name: "XMLTYPE", length: lengthNone, category: "document"},
		{name: "BLOB", length: lengthNone, category: "binary"},
		{name: "RAW", length: lengthRequired, category: "binary"},
		{name: "ROWID", length: lengthNone, category: "other"},
	},
}

func wordSet(words []string) map[string]bool {
	set := make(map[string]bool, len(words))
	for _, word := range words {
		set[word] = true
	}
	return set
}

func DialectByName(name string) (*Dialect, bool) {
	switch name {
	case lynxmodelerDtos.DialectPostgres:
		return postgresDialect, true
	case lynxmodelerDtos.DialectOracle:
		return oracleDialect, true
	case lynxmodelerDtos.DialectMysql:
		return mysqlDialect, true
	}
	return nil, false
}

func TypeCatalog(dialectName string) ([]lynxmodelerDtos.DataTypeDto, error) {
	dialect, supported := DialectByName(dialectName)
	if !supported {
		return nil, errUnsupportedDialect.With("dialect", dialectName)
	}
	catalog := make([]lynxmodelerDtos.DataTypeDto, 0, len(dialect.catalog))
	for _, entry := range dialect.catalog {
		catalog = append(catalog, lynxmodelerDtos.DataTypeDto{
			Name:     entry.name,
			Scale:    entry.scale,
			Length:   entry.length,
			Category: entry.category,
		})
	}
	return catalog, nil
}

func (dialect *Dialect) findType(name string) (dataType, bool) {
	for _, entry := range dialect.catalog {
		if strings.EqualFold(entry.name, name) {
			return entry, true
		}
	}
	return dataType{}, false
}

func (dialect *Dialect) typeInfo(name string) (dataType, bool) {
	if known, found := dialect.findType(name); found {
		return known, true
	}
	normalized := strings.ToLower(strings.TrimSpace(name))
	aliases := typeAliases
	if dialect == mysqlDialect {
		aliases = mysqlTypeAliases
	}
	if alias, aliased := aliases[normalized]; aliased && dialect != oracleDialect {
		return dialect.findType(alias)
	}
	return dataType{}, false
}

func (dialect *Dialect) SupportsTypeKind(kind string) bool {
	return dialect.typeKinds[kind]
}

func (dialect *Dialect) isReserved(name string) bool {
	return dialect.reserved[strings.ToUpper(name)]
}

func (dialect *Dialect) QuoteIdentifier(name string) string {
	if dialect.plainName.MatchString(name) && !dialect.isReserved(name) {
		return name
	}
	return dialect.quote + strings.ReplaceAll(name, dialect.quote, dialect.quote+dialect.quote) + dialect.quote
}

func (dialect *Dialect) QualifiedName(schema string, name string) string {
	if schema == "" {
		return dialect.QuoteIdentifier(name)
	}
	return dialect.QuoteIdentifier(schema) + "." + dialect.QuoteIdentifier(name)
}

func (dialect *Dialect) FormatSizedType(dataType string, length *int, scale *int) string {
	return dialect.FormatType(lynxmodelerDtos.ColumnDto{DataType: dataType, Length: length, Scale: scale})
}

var identityBaseTypes = map[string]map[string]bool{
	lynxmodelerDtos.DialectPostgres: {
		"int": true, "int2": true, "int4": true, "int8": true, "serial": true, "bigint": true,
		"integer": true, "smallint": true, "bigserial": true, "smallserial": true,
	},
	lynxmodelerDtos.DialectMysql: {
		"int": true, "float": true, "bigint": true, "double": true,
		"integer": true, "tinyint": true, "smallint": true, "mediumint": true,
	},
	lynxmodelerDtos.DialectOracle: {
		"int": true, "float": true, "number": true, "decimal": true,
		"integer": true, "numeric": true, "smallint": true,
	},
}

func supportsIdentity(dialectName string, column lynxmodelerDtos.ColumnDto) bool {
	baseTypes, knownDialect := identityBaseTypes[dialectName]
	typeWords := strings.Fields(strings.ToLower(column.DataType))
	if !knownDialect || len(typeWords) == 0 {
		return true
	}
	return column.Dimensions == 0 && baseTypes[typeWords[0]]
}

func isSerialType(dataType string) bool {
	_, isSerial := serialBaseTypes[strings.ToLower(strings.TrimSpace(dataType))]
	return isSerial
}

func storageColumn(column lynxmodelerDtos.ColumnDto) lynxmodelerDtos.ColumnDto {
	if baseType, isSerial := serialBaseTypes[strings.ToLower(strings.TrimSpace(column.DataType))]; isSerial {
		column.DataType = baseType
	}
	return column
}

func (dialect *Dialect) DefinitionType(column lynxmodelerDtos.ColumnDto) string {
	if column.Identity || column.Dimensions > 0 {
		return dialect.FormatType(storageColumn(column))
	}
	return dialect.FormatType(column)
}

func (dialect *Dialect) StorageType(column lynxmodelerDtos.ColumnDto) string {
	return dialect.FormatType(storageColumn(column))
}

func (dialect *Dialect) FormatType(column lynxmodelerDtos.ColumnDto) string {
	typeName := strings.TrimSpace(column.DataType)
	if known, found := dialect.typeInfo(typeName); found && known.length == lengthNone {
		column.Length, column.Scale = nil, nil
	}
	arraySuffix := strings.Repeat("[]", column.Dimensions)
	if column.Length == nil {
		return typeName + arraySuffix
	}
	arguments := strconv.Itoa(*column.Length)
	if column.Scale != nil {
		arguments += "," + strconv.Itoa(*column.Scale)
	}
	const timestampPrefix = "TIMESTAMP "
	if len(typeName) > len(timestampPrefix) && strings.EqualFold(typeName[:len(timestampPrefix)], timestampPrefix) {
		return typeName[:len(timestampPrefix)-1] + "(" + arguments + ")" + typeName[len(timestampPrefix)-1:] + arraySuffix
	}
	return typeName + "(" + arguments + ")" + arraySuffix
}

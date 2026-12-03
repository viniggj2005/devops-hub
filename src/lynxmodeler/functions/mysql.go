package lynxmodelerFunctions

import (
	"regexp"
	"strconv"
	"strings"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

const (
	mysqlHashMethod     = "HASH"
	mysqlBtreeMethod    = "BTREE"
	mysqlSpatialMethod  = "SPATIAL"
	mysqlFulltextMethod = "FULLTEXT"
)

var mysqlReservedWords = strings.Fields(`
	ACCESSIBLE ADD ALL ALTER ANALYZE AND AS ASC ASENSITIVE BEFORE BETWEEN BIGINT BINARY BLOB BOTH BY CALL
	CASCADE CASE CHANGE CHAR CHARACTER CHECK COLLATE COLUMN CONDITION CONSTRAINT CONTINUE CONVERT CREATE CROSS
	CUBE CUME_DIST CURRENT_DATE CURRENT_ROLE CURRENT_TIME CURRENT_TIMESTAMP CURRENT_USER CURSOR DATABASE DATABASES
	DAY_HOUR DAY_MICROSECOND DAY_MINUTE DAY_SECOND DEC DECIMAL DECLARE DEFAULT DELAYED DELETE DENSE_RANK DESC
	DESCRIBE DETERMINISTIC DISTINCT DISTINCTROW DIV DOUBLE DROP DUAL EACH ELSE ELSEIF EMPTY ENCLOSED ESCAPED
	EXCEPT EXISTS EXIT EXPLAIN FALSE FETCH FIRST_VALUE FLOAT FLOAT4 FLOAT8 FOR FORCE FOREIGN FROM FULLTEXT
	FUNCTION GENERATED GET GRANT GROUP GROUPING GROUPS HAVING HIGH_PRIORITY HOUR_MICROSECOND HOUR_MINUTE
	HOUR_SECOND IF IGNORE IN INDEX INFILE INNER INOUT INSENSITIVE INSERT INT INT1 INT2 INT3 INT4 INT8 INTEGER
	INTERSECT INTERVAL INTO IS ITERATE JOIN JSON_TABLE KEY KEYS KILL LAG LAST_VALUE LATERAL LEAD LEADING LEAVE
	LEFT LIKE LIMIT LINEAR LINES LOAD LOCALTIME LOCALTIMESTAMP LOCK LONG LONGBLOB LONGTEXT LOOP LOW_PRIORITY
	MATCH MAXVALUE MEDIUMBLOB MEDIUMINT MEDIUMTEXT MIDDLEINT MINUTE_MICROSECOND MINUTE_SECOND MOD MODIFIES
	NATURAL NOT NO_WRITE_TO_BINLOG NTH_VALUE NTILE NULL NUMERIC OF OFFSET ON OPTIMIZE OPTION OPTIONALLY OR ORDER
	OUT OUTER OUTFILE OVER PARTITION PERCENT_RANK PRECISION PRIMARY PROCEDURE PURGE RANGE RANK READ READS
	READ_WRITE REAL RECURSIVE REFERENCES REGEXP RELEASE RENAME REPEAT REPLACE REQUIRE RESIGNAL RESTRICT RETURN
	RETURNING REVOKE RIGHT RLIKE ROW ROWS ROW_NUMBER SCHEMA SCHEMAS SECOND_MICROSECOND SELECT SENSITIVE
	SEPARATOR SET SHOW SIGNAL SMALLINT SPATIAL SPECIFIC SQL SQLEXCEPTION SQLSTATE SQLWARNING SQL_BIG_RESULT
	SQL_CALC_FOUND_ROWS SQL_SMALL_RESULT SSL STARTING STORED STRAIGHT_JOIN SYSTEM TABLE TERMINATED THEN
	TINYBLOB TINYINT TINYTEXT TO TRAILING TRIGGER TRUE UNDO UNION UNIQUE UNLOCK UNSIGNED UPDATE USAGE USE USING
	UTC_DATE UTC_TIME UTC_TIMESTAMP VALUES VARBINARY VARCHAR VARCHARACTER VARYING VIRTUAL WHEN WHERE WHILE
	WINDOW WITH WRITE XOR YEAR_MONTH ZEROFILL`)

var mysqlDialect = &Dialect{
	name:             lynxmodelerDtos.DialectMysql,
	quote:            "`",
	reserved:         wordSet(mysqlReservedWords),
	plainName:        regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_$]*$`),
	maxIdentifier:    64,
	maxTimePrecision: 6,
	supportsOnUpdate: true,
	typeKinds:        wordSet([]string{lynxmodelerDtos.TypeKindEnum}),
	deleteActions:    wordSet([]string{"NO ACTION", "RESTRICT", "CASCADE", "SET NULL"}),
	catalog: []dataType{
		{name: "tinyint", length: lengthNone, category: "numeric"},
		{name: "smallint", length: lengthNone, category: "numeric"},
		{name: "mediumint", length: lengthNone, category: "numeric"},
		{name: "int", length: lengthNone, category: "numeric"},
		{name: "bigint", length: lengthNone, category: "numeric"},
		{name: "tinyint unsigned", length: lengthNone, category: "numeric"},
		{name: "smallint unsigned", length: lengthNone, category: "numeric"},
		{name: "mediumint unsigned", length: lengthNone, category: "numeric"},
		{name: "int unsigned", length: lengthNone, category: "numeric"},
		{name: "bigint unsigned", length: lengthNone, category: "numeric"},
		{name: "decimal", length: lengthOptional, scale: true, category: "numeric"},
		{name: "float", length: lengthNone, category: "numeric"},
		{name: "double", length: lengthNone, category: "numeric"},
		{name: "varchar", length: lengthRequired, category: "text"},
		{name: "char", length: lengthOptional, category: "text"},
		{name: "tinytext", length: lengthNone, category: "text"},
		{name: "text", length: lengthNone, category: "text"},
		{name: "mediumtext", length: lengthNone, category: "text"},
		{name: "longtext", length: lengthNone, category: "text"},
		{name: "boolean", length: lengthNone, category: "boolean"},
		{name: "date", length: lengthNone, category: "datetime"},
		{name: "time", length: lengthOptional, category: "datetime"},
		{name: "datetime", length: lengthOptional, category: "datetime"},
		{name: "timestamp", length: lengthOptional, category: "datetime"},
		{name: "year", length: lengthNone, category: "datetime"},
		{name: "json", length: lengthNone, category: "document"},
		{name: "binary", length: lengthOptional, category: "binary"},
		{name: "varbinary", length: lengthRequired, category: "binary"},
		{name: "tinyblob", length: lengthNone, category: "binary"},
		{name: "blob", length: lengthNone, category: "binary"},
		{name: "mediumblob", length: lengthNone, category: "binary"},
		{name: "longblob", length: lengthNone, category: "binary"},
		{name: "bit", length: lengthOptional, category: "binary"},
		{name: "geometry", length: lengthNone, category: "other"},
		{name: "point", length: lengthNone, category: "other"},
		{name: "linestring", length: lengthNone, category: "other"},
		{name: "polygon", length: lengthNone, category: "other"},
	},
}

func mysqlLiteral(value string) string {
	return sqlLiteral(strings.ReplaceAll(value, `\`, `\\`))
}

func (writer *ddlWriter) literal(value string) string {
	if writer.dialect == mysqlDialect {
		return mysqlLiteral(value)
	}
	return sqlLiteral(value)
}

func mysqlEnumType(userType lynxmodelerDtos.UserTypeDto) string {
	labels := make([]string, len(userType.Values))
	for valueIndex, value := range userType.Values {
		labels[valueIndex] = mysqlLiteral(value)
	}
	return "ENUM(" + strings.Join(labels, ", ") + ")"
}

func (writer *ddlWriter) columnTypeIn(types []lynxmodelerDtos.UserTypeDto, column lynxmodelerDtos.ColumnDto) string {
	if writer.dialect == mysqlDialect {
		if userType := findUserType(types, column.DataType); userType != nil && userType.Kind == lynxmodelerDtos.TypeKindEnum {
			return mysqlEnumType(*userType)
		}
	}
	return writer.dialect.DefinitionType(column)
}

func (writer *ddlWriter) mysqlColumnDefinitionIn(types []lynxmodelerDtos.UserTypeDto, column lynxmodelerDtos.ColumnDto) string {
	parts := []string{writer.dialect.QuoteIdentifier(column.Name), writer.columnTypeIn(types, column)}
	if column.NotNull || column.Identity {
		parts = append(parts, "NOT NULL")
	}
	if defaultValue := strings.TrimSpace(column.DefaultValue); defaultValue != "" && !column.Identity {
		parts = append(parts, "DEFAULT "+defaultValue)
	}
	if column.Identity {
		parts = append(parts, "AUTO_INCREMENT")
	}
	if column.Comment != "" {
		parts = append(parts, "COMMENT "+mysqlLiteral(column.Comment))
	}
	return strings.Join(parts, " ")
}

func (writer *ddlWriter) mysqlIndexElements(table *lynxmodelerDtos.TableDto, elements []string) string {
	rendered := make([]string, len(elements))
	for elementIndex, element := range elements {
		if findColumn(table, element) != nil {
			rendered[elementIndex] = writer.dialect.QuoteIdentifier(element)
		} else {
			rendered[elementIndex] = "(" + element + ")"
		}
	}
	return strings.Join(rendered, ", ")
}

func (writer *ddlWriter) mysqlCreateIndex(table *lynxmodelerDtos.TableDto, index lynxmodelerDtos.IndexDto) {
	method := strings.ToUpper(strings.TrimSpace(index.Method))
	kind := "INDEX"
	switch {
	case method == mysqlFulltextMethod || method == mysqlSpatialMethod:
		kind = method + " INDEX"
	case index.Unique:
		kind = "UNIQUE INDEX"
	}
	statement := "CREATE " + kind + " " + writer.dialect.QuoteIdentifier(index.Name) +
		" ON " + writer.dialect.QualifiedName(table.Schema, table.Name) +
		" (" + writer.mysqlIndexElements(table, index.Columns) + ")"
	if method == mysqlBtreeMethod || method == mysqlHashMethod {
		statement += " USING " + method
	}
	writer.add(statement)
}

func (writer *migrationWriter) mysqlModifyColumn(table *lynxmodelerDtos.TableDto, base lynxmodelerDtos.ColumnDto, current lynxmodelerDtos.ColumnDto) {
	name := tableDisplayName(table) + "." + current.Name
	baseType, currentType := writer.columnTypeIn(writer.base.Types, base), writer.columnTypeIn(writer.current.Types, current)
	changed := false
	compare := func(property string, from string, to string) {
		if from != to {
			writer.record(diffChanged, objectColumn, name, property, from, to)
			changed = true
		}
	}
	compare("type", strings.ToLower(baseType), strings.ToLower(currentType))
	compare("identity", strconv.FormatBool(base.Identity), strconv.FormatBool(current.Identity))
	compare("default", strings.TrimSpace(base.DefaultValue), strings.TrimSpace(current.DefaultValue))
	compare("notNull", strconv.FormatBool(base.NotNull), strconv.FormatBool(current.NotNull))
	compare("comment", base.Comment, current.Comment)
	if changed {
		writer.add(writer.alterTable(table) + " MODIFY COLUMN " + writer.mysqlColumnDefinitionIn(writer.current.Types, current))
	}
}

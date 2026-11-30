package lynxmodelerFunctions

import (
	"regexp"
	"strconv"
	"strings"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

const (
	mysqlVarcharLimit   = 16383
	mysqlDefaultVarchar = 255
)

func identityType(name string) typeConverter {
	return func(lynxmodelerDtos.ColumnDto) convertedType {
		return convertedType{name: name, identity: true}
	}
}

func sized(name string) typeConverter {
	return func(column lynxmodelerDtos.ColumnDto) convertedType {
		return keepSize(name, column)
	}
}

func toMysqlVarchar(column lynxmodelerDtos.ColumnDto) convertedType {
	if column.Length == nil {
		return convertedType{name: "varchar", length: intPointer(mysqlDefaultVarchar), lossy: true}
	}
	if *column.Length > mysqlVarcharLimit {
		return convertedType{name: "mediumtext", lossy: true}
	}
	return convertedType{name: "varchar", length: column.Length}
}

var postgresToMysql = map[string]typeConverter{
	"smallint":                    fixed("smallint", nil, nil, false),
	"int2":                        fixed("smallint", nil, nil, false),
	"integer":                     fixed("int", nil, nil, false),
	"int":                         fixed("int", nil, nil, false),
	"int4":                        fixed("int", nil, nil, false),
	"bigint":                      fixed("bigint", nil, nil, false),
	"int8":                        fixed("bigint", nil, nil, false),
	"smallserial":                 identityType("smallint"),
	"serial":                      identityType("int"),
	"bigserial":                   identityType("bigint"),
	"numeric":                     sized("decimal"),
	"decimal":                     sized("decimal"),
	"real":                        fixed("float", nil, nil, false),
	"double precision":            fixed("double", nil, nil, false),
	"money":                       fixed("decimal", intPointer(19), intPointer(4), true),
	"varchar":                     toMysqlVarchar,
	"character varying":           toMysqlVarchar,
	"char":                        sized("char"),
	"character":                   sized("char"),
	"text":                        fixed("longtext", nil, nil, false),
	"citext":                      fixed("longtext", nil, nil, true),
	"boolean":                     fixed("boolean", nil, nil, false),
	"bool":                        fixed("boolean", nil, nil, false),
	"date":                        fixed("date", nil, nil, false),
	"time":                        sized("time"),
	"timetz":                      fixed("time", nil, nil, true),
	"timestamp":                   sized("datetime"),
	"timestamp without time zone": sized("datetime"),
	"timestamptz": func(column lynxmodelerDtos.ColumnDto) convertedType {
		return convertedType{name: "datetime", length: column.Length, lossy: true}
	},
	"timestamp with time zone": func(column lynxmodelerDtos.ColumnDto) convertedType {
		return convertedType{name: "datetime", length: column.Length, lossy: true}
	},
	"interval": fixed("varchar", intPointer(64), nil, true),
	"uuid":     fixed("char", intPointer(36), nil, false),
	"json":     fixed("json", nil, nil, false),
	"jsonb":    fixed("json", nil, nil, false),
	"xml":      fixed("longtext", nil, nil, true),
	"bytea":    fixed("longblob", nil, nil, false),
	"bit":      sized("bit"),
	"varbit":   fixed("bit", intPointer(64), nil, true),
	"inet":     fixed("varchar", intPointer(45), nil, true),
	"cidr":     fixed("varchar", intPointer(45), nil, true),
	"macaddr":  fixed("varchar", intPointer(17), nil, true),
	"tsvector": fixed("longtext", nil, nil, true),
	"point":    fixed("point", nil, nil, false),
}

var mysqlToPostgres = map[string]typeConverter{
	"tinyint":            fixed("smallint", nil, nil, false),
	"smallint":           fixed("smallint", nil, nil, false),
	"mediumint":          fixed("integer", nil, nil, false),
	"int":                fixed("integer", nil, nil, false),
	"integer":            fixed("integer", nil, nil, false),
	"bigint":             fixed("bigint", nil, nil, false),
	"tinyint unsigned":   fixed("smallint", nil, nil, false),
	"smallint unsigned":  fixed("integer", nil, nil, false),
	"mediumint unsigned": fixed("integer", nil, nil, false),
	"int unsigned":       fixed("bigint", nil, nil, false),
	"bigint unsigned":    fixed("numeric", intPointer(20), nil, false),
	"decimal":            sized("numeric"),
	"numeric":            sized("numeric"),
	"float":              fixed("real", nil, nil, false),
	"double":             fixed("double precision", nil, nil, false),
	"double precision":   fixed("double precision", nil, nil, false),
	"real":               fixed("double precision", nil, nil, false),
	"bit":                sized("bit"),
	"boolean":            fixed("boolean", nil, nil, false),
	"bool":               fixed("boolean", nil, nil, false),
	"char":               sized("char"),
	"varchar":            sized("varchar"),
	"tinytext":           fixed("text", nil, nil, false),
	"text":               fixed("text", nil, nil, false),
	"mediumtext":         fixed("text", nil, nil, false),
	"longtext":           fixed("text", nil, nil, false),
	"binary":             fixed("bytea", nil, nil, false),
	"varbinary":          fixed("bytea", nil, nil, false),
	"tinyblob":           fixed("bytea", nil, nil, false),
	"blob":               fixed("bytea", nil, nil, false),
	"mediumblob":         fixed("bytea", nil, nil, false),
	"longblob":           fixed("bytea", nil, nil, false),
	"date":               fixed("date", nil, nil, false),
	"time":               sized("time"),
	"datetime":           sized("timestamp"),
	"timestamp":          sized("timestamptz"),
	"year":               fixed("smallint", nil, nil, false),
	"json":               fixed("jsonb", nil, nil, false),
	"point":              fixed("point", nil, nil, false),
	"geometry":           fixed("text", nil, nil, true),
	"linestring":         fixed("text", nil, nil, true),
	"polygon":            fixed("text", nil, nil, true),
}

var postgresToMysqlDefaults = []defaultRule{
	{regexp.MustCompile(`(?i)^\s*(now\(\)|current_timestamp|localtimestamp)\s*$`), "CURRENT_TIMESTAMP"},
	{regexp.MustCompile(`(?i)^\s*current_date\s*$`), "(CURRENT_DATE)"},
	{regexp.MustCompile(`(?i)^\s*true\s*$`), "TRUE"},
	{regexp.MustCompile(`(?i)^\s*false\s*$`), "FALSE"},
	{regexp.MustCompile(`(?i)^\s*(gen_random_uuid|uuid_generate_v4)\(\)\s*$`), "(UUID())"},
}

var mysqlToPostgresDefaults = []defaultRule{
	{regexp.MustCompile(`(?i)^\s*(now\(\d*\)|current_timestamp(\(\d*\))?|localtimestamp(\(\d*\))?)\s*$`), "CURRENT_TIMESTAMP"},
	{regexp.MustCompile(`(?i)^\s*\(?\s*(current_date|curdate\(\))\s*\)?\s*$`), "CURRENT_DATE"},
	{regexp.MustCompile(`(?i)^\s*\(?\s*uuid\(\)\s*\)?\s*$`), "gen_random_uuid()"},
	{regexp.MustCompile(`(?i)^\s*true\s*$`), "true"},
	{regexp.MustCompile(`(?i)^\s*false\s*$`), "false"},
}

var mysqlOnlyIndexMethods = wordSet([]string{mysqlFulltextMethod, mysqlSpatialMethod})

var mysqlUnsupportedIndexMethods = wordSet([]string{"GIN", "GIST", "BRIN", "SPGIST", "BITMAP"})

func truncateIdentifier(name string, limit int) string {
	runes := []rune(name)
	if len(runes) <= limit {
		return name
	}
	return string(runes[:limit])
}

func renameLayoutEdge(layout *lynxmodelerDtos.DiagramLayoutDto, tableID string, previousName string, nextName string) {
	previousKey, nextKey := edgeKey(tableID, previousName), edgeKey(tableID, nextName)
	if points, found := layout.Edges[previousKey]; found {
		delete(layout.Edges, previousKey)
		layout.Edges[nextKey] = points
	}
	if anchors, found := layout.Anchors[previousKey]; found {
		delete(layout.Anchors, previousKey)
		layout.Anchors[nextKey] = anchors
	}
}

func dedupeConstraintNames(model *lynxmodelerDtos.ModelDto, target *Dialect, report func(code string, table string, column string, params map[string]string)) {
	taken := map[string]bool{}
	claim := func(table *lynxmodelerDtos.TableDto, name string) string {
		if name == "" || !taken[strings.ToLower(name)] {
			taken[strings.ToLower(name)] = true
			return name
		}
		base := truncateIdentifier(table.Name+"_"+name, target.maxIdentifier)
		renamed := base
		for suffix := 2; taken[strings.ToLower(renamed)]; suffix++ {
			ending := "_" + strconv.Itoa(suffix)
			renamed = truncateIdentifier(base, target.maxIdentifier-len(ending)) + ending
		}
		taken[strings.ToLower(renamed)] = true
		report("constraintRenamed", table.Name, "", map[string]string{"from": name, "to": renamed})
		return renamed
	}
	for tableIndex := range model.Tables {
		table := &model.Tables[tableIndex]
		for foreignKeyIndex := range table.ForeignKeys {
			foreignKey := &table.ForeignKeys[foreignKeyIndex]
			if renamed := claim(table, foreignKey.Name); renamed != foreignKey.Name {
				renameLayoutEdge(&model.Layout, table.ID, foreignKey.Name, renamed)
				foreignKey.Name = renamed
			}
		}
		for checkIndex := range table.Checks {
			table.Checks[checkIndex].Name = claim(table, table.Checks[checkIndex].Name)
		}
	}
}

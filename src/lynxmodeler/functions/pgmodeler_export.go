package lynxmodelerFunctions

import (
	"bytes"
	"cmp"
	"encoding/xml"
	"errors"
	"io"
	"strconv"
	"strings"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

const pgModelerVersion = "1.1.3"

var earlyPreservedKinds = wordSet([]string{"role", "tablespace", "extension", "collation", "language", "cast", "conversion"})

var defaultRootAttributes = []xml.Attr{
	{Name: xml.Name{Local: "pgmodeler-ver"}, Value: pgModelerVersion},
	{Name: xml.Name{Local: "use-changelog"}, Value: "false"},
	{Name: xml.Name{Local: "layers"}, Value: "Default layer"},
	{Name: xml.Name{Local: "active-layers"}, Value: "0"},
	{Name: xml.Name{Local: "layer-name-colors"}, Value: "#000000"},
	{Name: xml.Name{Local: "layer-rect-colors"}, Value: "#b4b4b4"},
	{Name: xml.Name{Local: "show-layer-names"}, Value: "false"},
	{Name: xml.Name{Local: "show-layer-rects"}, Value: "false"},
}

type pgModelerHeader struct {
	owner      string
	database   string
	attributes []xml.Attr
}

type pgModelerWriter struct {
	header   pgModelerHeader
	model    lynxmodelerDtos.ModelDto
	builder  strings.Builder
	tables   map[string]*lynxmodelerDtos.TableDto
	relNames map[string]bool
}

func readPgModelerHeader(original []byte) pgModelerHeader {
	header := pgModelerHeader{}
	if len(original) == 0 {
		return header
	}
	decoder := xml.NewDecoder(bytes.NewReader(original))
	decoder.Strict = false
	foundRoot := false
	for {
		startOffset := decoder.InputOffset()
		token, err := decoder.Token()
		if errors.Is(err, io.EOF) || err != nil {
			return header
		}
		start, isStart := token.(xml.StartElement)
		if !isStart {
			continue
		}
		if !foundRoot {
			if start.Name.Local != "dbmodel" {
				return header
			}
			foundRoot = true
			header.attributes = append([]xml.Attr{}, start.Attr...)
			for _, attribute := range start.Attr {
				if attribute.Name.Local == "default-owner" {
					header.owner = attribute.Value
				}
			}
			continue
		}
		if start.Name.Local != "database" {
			if err := decoder.Skip(); err != nil {
				return header
			}
			continue
		}
		if err := decoder.Skip(); err != nil {
			return header
		}
		header.database = strings.TrimSpace(string(original[startOffset:decoder.InputOffset()]))
		return header
	}
}

func escapeAttribute(value string) string {
	var buffer bytes.Buffer
	_ = xml.EscapeText(&buffer, []byte(value))
	return buffer.String()
}

func cdata(value string) string {
	return "<![CDATA[" + strings.ReplaceAll(value, "]]>", "]]]]><![CDATA[>") + "]]>"
}

func (writer *pgModelerWriter) line(indent int, text string) {
	writer.builder.WriteString(strings.Repeat("\t", indent))
	writer.builder.WriteString(text)
	writer.builder.WriteString("\n")
}

func attribute(name string, value string) string {
	return " " + name + "=\"" + escapeAttribute(value) + "\""
}

func formatCoordinate(value float64) string {
	return strconv.FormatFloat(value, 'f', -1, 64)
}

func (writer *pgModelerWriter) schemaOf(schema string) string {
	if schema == "" {
		return lynxmodelerDtos.DefaultPostgresSchema
	}
	return schema
}

func (writer *pgModelerWriter) qualifiedTable(table *lynxmodelerDtos.TableDto) string {
	return writer.schemaOf(table.Schema) + "." + table.Name
}

func (writer *pgModelerWriter) ownership(indent int, schema string) {
	writer.line(indent, "<schema"+attribute("name", writer.schemaOf(schema))+"/>")
	if writer.header.owner != "" {
		writer.line(indent, "<role"+attribute("name", writer.header.owner)+"/>")
	}
}

func (writer *pgModelerWriter) comment(indent int, text string) {
	if strings.TrimSpace(text) != "" {
		writer.line(indent, "<comment> "+cdata(text)+" </comment>")
	}
}

func (writer *pgModelerWriter) typeReference(dataType string) string {
	if userType := findUserType(writer.model.Types, dataType); userType != nil {
		return writer.schemaOf(userType.Schema) + "." + userType.Name
	}
	return strings.TrimSpace(dataType)
}

func (writer *pgModelerWriter) typeElement(indent int, dataType string, length *int, scale *int, dimensions int) {
	name := writer.typeReference(dataType)
	element := "<type" + attribute("name", name)
	lengthValue := "0"
	if datetimeTypes[strings.ToLower(name)] {
		element += attribute("length", lengthValue)
		if length != nil {
			element += attribute("precision", strconv.Itoa(*length))
		}
	} else {
		if length != nil {
			lengthValue = strconv.Itoa(*length)
		}
		element += attribute("length", lengthValue)
		if scale != nil {
			element += attribute("precision", strconv.Itoa(*scale))
		}
	}
	if dimensions > 0 {
		element += attribute("dimension", strconv.Itoa(dimensions))
	}
	writer.line(indent, element+"/>")
}

func (writer *pgModelerWriter) writeRoot() {
	attributes := writer.header.attributes
	if len(attributes) == 0 {
		attributes = append([]xml.Attr{}, defaultRootAttributes...)
		schemas := modelSchemas(writer.model)
		if len(schemas) > 0 {
			attributes = append(attributes, xml.Attr{Name: xml.Name{Local: "default-schema"}, Value: schemas[0]})
		}
	}
	root := "<dbmodel"
	for _, rootAttribute := range attributes {
		root += attribute(rootAttribute.Name.Local, rootAttribute.Value)
	}
	writer.line(0, "<?xml version=\"1.0\" encoding=\"UTF-8\"?>")
	writer.line(0, "<!--")
	writer.line(0, "CAUTION: Do not modify this file unless you know what you are doing.")
	writer.line(0, " Unexpected results may occur if the code is changed deliberately.")
	writer.line(0, "-->")
	writer.line(0, root+">")
	if writer.header.database != "" {
		writer.line(0, writer.header.database)
	} else {
		writer.line(0, "<database"+attribute("name", writer.model.Name)+attribute("is-template", "false")+attribute("allow-conns", "true")+">")
		writer.line(0, "</database>")
	}
	writer.line(0, "")
}

func (writer *pgModelerWriter) writeSchemas() {
	writer.line(0, "<schema"+attribute("name", lynxmodelerDtos.DefaultPostgresSchema)+attribute("layers", "0")+attribute("fill-color", "#e1e1e1")+attribute("name-color", "#000000")+attribute("sql-disabled", "true")+">")
	writer.line(0, "</schema>")
	writer.line(0, "")
	for _, schema := range modelSchemas(writer.model) {
		writer.line(0, "<schema"+attribute("name", schema)+attribute("layers", "0")+attribute("rect-visible", "true")+attribute("fill-color", "#e1e1e1")+attribute("name-color", "#31363b")+">")
		if writer.header.owner != "" {
			writer.line(1, "<role"+attribute("name", writer.header.owner)+"/>")
		}
		writer.line(0, "</schema>")
		writer.line(0, "")
	}
}

func (writer *pgModelerWriter) writeTypes() {
	for _, userType := range orderedTypes(writer.model.Types) {
		switch userType.Kind {
		case lynxmodelerDtos.TypeKindEnum:
			writer.line(0, "<usertype"+attribute("name", userType.Name)+attribute("configuration", "enumeration")+">")
			writer.ownership(1, userType.Schema)
			writer.comment(1, userType.Comment)
			for _, value := range userType.Values {
				writer.line(1, "<enumeration"+attribute("label", value)+"/>")
			}
			writer.line(0, "</usertype>")
		case lynxmodelerDtos.TypeKindComposite:
			writer.line(0, "<usertype"+attribute("name", userType.Name)+attribute("configuration", "composite")+">")
			writer.ownership(1, userType.Schema)
			writer.comment(1, userType.Comment)
			for _, typeAttribute := range userType.Attributes {
				writer.line(1, "<typeattrib"+attribute("name", typeAttribute.Name)+">")
				writer.typeElement(2, typeAttribute.DataType, typeAttribute.Length, typeAttribute.Scale, 0)
				writer.line(1, "</typeattrib>")
			}
			writer.line(0, "</usertype>")
		case lynxmodelerDtos.TypeKindDomain:
			element := "<domain" + attribute("name", userType.Name) + attribute("not-null", strconv.FormatBool(userType.NotNull))
			if strings.TrimSpace(userType.DefaultValue) != "" {
				element += attribute("default-value", strings.TrimSpace(userType.DefaultValue))
			}
			writer.line(0, element+">")
			writer.ownership(1, userType.Schema)
			writer.comment(1, userType.Comment)
			writer.typeElement(1, userType.BaseType, userType.Length, userType.Scale, 0)
			if check := strings.TrimSpace(userType.Check); check != "" {
				writer.line(1, "<constraint"+attribute("name", userType.Name+"_ck")+attribute("type", "ck-constr")+">")
				writer.line(2, "<expression> "+cdata(check)+" </expression>")
				writer.line(1, "</constraint>")
			}
			writer.line(0, "</domain>")
		default:
			continue
		}
		writer.line(0, "")
	}
}

func (writer *pgModelerWriter) writeSequences() {
	for _, sequence := range writer.model.Sequences {
		minimum, maximum := sequence.MinValue, sequence.MaxValue
		if minimum == "" {
			minimum = "1"
		}
		if maximum == "" {
			maximum = "9223372036854775807"
		}
		cache := sequence.Cache
		if cache < 1 {
			cache = 1
		}
		writer.line(0, "<sequence"+attribute("name", sequence.Name)+attribute("cycle", strconv.FormatBool(sequence.Cycle))+
			attribute("start", strconv.FormatInt(sequence.Start, 10))+attribute("increment", strconv.FormatInt(sequence.Increment, 10))+
			attribute("min-value", minimum)+attribute("max-value", maximum)+attribute("cache", strconv.FormatInt(cache, 10))+">")
		writer.ownership(1, sequence.Schema)
		writer.line(0, "</sequence>")
		writer.line(0, "")
	}
}

func (writer *pgModelerWriter) columnList(indent int, names []string, refType string) {
	writer.line(indent, "<columns"+attribute("names", strings.Join(names, ","))+attribute("ref-type", refType)+"/>")
}

func (writer *pgModelerWriter) writeTable(table *lynxmodelerDtos.TableDto) {
	objectCount := len(table.Columns) + len(table.Uniques) + len(table.Checks)
	if table.PrimaryKey != nil && len(table.PrimaryKey.Columns) > 0 {
		objectCount++
	}
	writer.line(0, "<table"+attribute("name", table.Name)+attribute("layers", "0")+attribute("collapse-mode", "2")+
		attribute("max-obj-count", strconv.Itoa(objectCount))+attribute("z-value", "0")+">")
	writer.ownership(1, table.Schema)
	writer.comment(1, table.Comment)
	if position, positioned := writer.model.Layout.Positions[table.ID]; positioned {
		writer.line(1, "<position"+attribute("x", formatCoordinate(position.X))+attribute("y", formatCoordinate(position.Y))+"/>")
	}
	for _, column := range table.Columns {
		element := "<column" + attribute("name", column.Name)
		if column.NotNull {
			element += attribute("not-null", "true")
		}
		if column.Identity {
			element += attribute("identity-type", "BY DEFAULT")
		} else if strings.TrimSpace(column.DefaultValue) != "" {
			element += attribute("default-value", strings.TrimSpace(column.DefaultValue))
		}
		writer.line(1, element+">")
		writer.typeElement(2, column.DataType, column.Length, column.Scale, column.Dimensions)
		writer.comment(2, column.Comment)
		writer.line(1, "</column>")
	}
	qualified := writer.qualifiedTable(table)
	if table.PrimaryKey != nil && len(table.PrimaryKey.Columns) > 0 {
		writer.line(1, "<constraint"+attribute("name", table.PrimaryKey.Name)+attribute("type", "pk-constr")+
			deferrableAttributes(table.PrimaryKey.Deferrable, table.PrimaryKey.InitiallyDeferred)+attribute("table", qualified)+">")
		writer.columnList(2, table.PrimaryKey.Columns, "src-columns")
		writer.comment(2, table.PrimaryKey.Comment)
		writer.line(1, "</constraint>")
	}
	for _, unique := range table.Uniques {
		if len(unique.Columns) == 0 {
			continue
		}
		writer.line(1, "<constraint"+attribute("name", unique.Name)+attribute("type", "uq-constr")+
			deferrableAttributes(unique.Deferrable, unique.InitiallyDeferred)+attribute("table", qualified)+">")
		writer.columnList(2, unique.Columns, "src-columns")
		writer.comment(2, unique.Comment)
		writer.line(1, "</constraint>")
	}
	for _, check := range table.Checks {
		expression := strings.TrimSpace(check.Expression)
		if expression == "" {
			continue
		}
		writer.line(1, "<constraint"+attribute("name", check.Name)+attribute("type", "ck-constr")+attribute("table", qualified)+">")
		writer.line(2, "<expression> "+cdata(expression)+" </expression>")
		writer.comment(2, check.Comment)
		writer.line(1, "</constraint>")
	}
	writer.line(0, "</table>")
	writer.line(0, "")
}

func referentialAction(action string) string {
	return normalizedAction(action)
}

func (writer *pgModelerWriter) relationshipName(table *lynxmodelerDtos.TableDto, referenced *lynxmodelerDtos.TableDto) string {
	base := referenced.Name + "_has_many_" + table.Name
	name := base
	for attempt := 2; writer.relNames[name]; attempt++ {
		name = base + "_" + strconv.Itoa(attempt)
	}
	writer.relNames[name] = true
	return name
}

func (writer *pgModelerWriter) writeForeignKeys() {
	for tableIndex := range writer.model.Tables {
		table := &writer.model.Tables[tableIndex]
		for _, foreignKey := range table.ForeignKeys {
			referenced, found := writer.tables[foreignKey.ReferencedTableID]
			if !found || len(foreignKey.Columns) == 0 || len(foreignKey.Columns) != len(foreignKey.ReferencedColumns) {
				continue
			}
			writer.line(0, "<constraint"+attribute("name", foreignKey.Name)+attribute("type", "fk-constr")+attribute("comparison-type", matchType(foreignKey.Match))+
				attribute("upd-action", referentialAction(foreignKey.OnUpdate))+attribute("del-action", referentialAction(foreignKey.OnDelete))+
				deferrableAttributes(foreignKey.Deferrable, foreignKey.InitiallyDeferred)+
				attribute("ref-table", writer.qualifiedTable(referenced))+attribute("table", writer.qualifiedTable(table))+">")
			writer.columnList(1, foreignKey.Columns, "src-columns")
			writer.columnList(1, foreignKey.ReferencedColumns, "dst-columns")
			writer.comment(1, foreignKey.Comment)
			writer.line(0, "</constraint>")
			writer.line(0, "")
		}
	}
}

func (writer *pgModelerWriter) writeRelationships() {
	for tableIndex := range writer.model.Tables {
		table := &writer.model.Tables[tableIndex]
		for _, foreignKey := range table.ForeignKeys {
			referenced, found := writer.tables[foreignKey.ReferencedTableID]
			if !found || len(foreignKey.Columns) == 0 || len(foreignKey.Columns) != len(foreignKey.ReferencedColumns) {
				continue
			}
			required := true
			for _, columnName := range foreignKey.Columns {
				if column := findColumn(table, columnName); column == nil || !column.NotNull {
					required = false
				}
			}
			element := "<relationship" + attribute("name", writer.relationshipName(table, referenced)) + attribute("type", "relfk") + attribute("layers", "0") +
				attribute("src-table", writer.qualifiedTable(table)) + attribute("dst-table", writer.qualifiedTable(referenced)) +
				attribute("reference-fk", foreignKey.Name) + attribute("src-required", "false") + attribute("dst-required", strconv.FormatBool(required))
			if color := cmp.Or(foreignKey.Color, writer.model.EdgeColor); color != "" {
				element += attribute("custom-color", color)
			}
			points := writer.model.Layout.Edges[edgeKey(table.ID, foreignKey.Name)]
			movedLabel := foreignKey.Label != nil && (foreignKey.Label.X != 0 || foreignKey.Label.Y != 0)
			if len(points) == 0 && !movedLabel {
				writer.line(0, element+"/>")
				writer.line(0, "")
				continue
			}
			writer.line(0, element+">")
			if len(points) > 0 {
				writer.line(1, "<line>")
				for _, point := range points {
					writer.line(2, "<position"+attribute("x", formatCoordinate(point.X))+attribute("y", formatCoordinate(point.Y))+"/>")
				}
				writer.line(1, "</line>")
			}
			writer.writeNameLabel(1, foreignKey.Label)
			writer.line(0, "</relationship>")
			writer.line(0, "")
		}
	}
}

func (writer *pgModelerWriter) writeIndexes() {
	for tableIndex := range writer.model.Tables {
		table := &writer.model.Tables[tableIndex]
		for _, index := range table.Indexes {
			if definition := indexDefinition(index); definition != "" {
				writer.writeGenericSql(index.Name, definition)
				continue
			}
			if len(index.Columns) == 0 {
				continue
			}
			method := strings.ToLower(strings.TrimSpace(index.Method))
			if method == "" {
				method = "btree"
			}
			writer.line(0, "<index"+attribute("name", index.Name)+attribute("table", writer.qualifiedTable(table)))
			writer.line(1, " "+strings.TrimSpace(attribute("concurrent", "false")+attribute("unique", strconv.FormatBool(index.Unique))+
				attribute("fast-update", "false")+attribute("buffering", "false")+attribute("nulls-not-distinct", "false")))
			writer.line(1, " "+strings.TrimSpace(attribute("index-type", method)+attribute("factor", "0"))+">")
			for _, element := range index.Columns {
				writer.line(2, "<idxelement"+attribute("use-sorting", "false")+">")
				if findColumn(table, element) != nil {
					writer.line(3, "<column"+attribute("name", element)+"/>")
				} else {
					writer.line(3, "<expression> "+cdata(element)+" </expression>")
				}
				writer.line(2, "</idxelement>")
			}
			if where := strings.TrimSpace(index.Where); where != "" {
				writer.line(1, "<predicate> "+cdata(where)+" </predicate>")
			}
			writer.line(0, "</index>")
			writer.line(0, "")
		}
	}
}

func (writer *pgModelerWriter) writePreserved(early bool) {
	for _, preserved := range writer.model.Preserved {
		if earlyPreservedKinds[preserved.Kind] != early {
			continue
		}
		definition := strings.TrimSpace(preserved.Definition)
		if !strings.HasPrefix(definition, "<"+preserved.Kind) {
			continue
		}
		writer.line(0, definition)
		writer.line(0, "")
	}
}

func ExportPgModeler(model lynxmodelerDtos.ModelDto, original []byte) ([]byte, error) {
	if model.Dialect != lynxmodelerDtos.DialectPostgres {
		return nil, errUnsupportedDialect.With("dialect", model.Dialect)
	}
	NormalizeModel(&model)
	writer := &pgModelerWriter{
		model:    model,
		header:   readPgModelerHeader(original),
		tables:   tablesByID(model),
		relNames: map[string]bool{},
	}
	writer.writeRoot()
	writer.writePreserved(true)
	writer.writeSchemas()
	writer.writeTypes()
	writer.writeSequences()
	for tableIndex := range writer.model.Tables {
		writer.writeTable(&writer.model.Tables[tableIndex])
	}
	writer.writeForeignKeys()
	writer.writeExcludes()
	writer.writeIndexes()
	writer.writePreserved(false)
	writer.writeTriggers()
	writer.writeRules()
	writer.writeRelationships()
	writer.writeNotes()
	writer.line(0, "</dbmodel>")
	return []byte(writer.builder.String()), nil
}

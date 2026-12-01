package lynxmodelerFunctions

import (
	"bytes"
	"encoding/xml"
	"errors"
	"io"
	"sort"
	"strconv"
	"strings"

	"docker-manager-go/src/appErrors"
	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

var errInvalidPgModelerFile = appErrors.New("lynxmodeler.invalidPgModelerFile", "o arquivo não é um modelo do pgModeler (.dbm) válido")

const (
	defaultSourceColumnPattern = "{sc}_{st}"
	defaultTargetColumnPattern = "{sc}_{dt}"
	defaultSourceFkPattern     = "{st}_fk"
	defaultTargetFkPattern     = "{dt}_fk"
	defaultUniquePattern       = "{dt}_uq"
	defaultPrimaryKeyPattern   = "{gt}_pk"
)

type dbmNamedReference struct {
	Name string `xml:"name,attr"`
}

type dbmPosition struct {
	X float64 `xml:"x,attr"`
	Y float64 `xml:"y,attr"`
}

type dbmType struct {
	Name         string `xml:"name,attr"`
	Length       string `xml:"length,attr"`
	Precision    string `xml:"precision,attr"`
	Dimension    string `xml:"dimension,attr"`
	WithTimezone string `xml:"with-timezone,attr"`
}

type dbmColumn struct {
	Name         string  `xml:"name,attr"`
	Type         dbmType `xml:"type"`
	NotNull      string  `xml:"not-null,attr"`
	Comment      string  `xml:"comment"`
	IdentityType string  `xml:"identity-type,attr"`
	DefaultValue string  `xml:"default-value,attr"`
}

type dbmColumnList struct {
	Names   string `xml:"names,attr"`
	RefType string `xml:"ref-type,attr"`
}

type dbmExcludeElement struct {
	Column     dbmNamedReference    `xml:"column"`
	Operator   dbmFunctionReference `xml:"operator"`
	Expression string               `xml:"expression"`
}

type dbmConstraint struct {
	Name           string              `xml:"name,attr"`
	Type           string              `xml:"type,attr"`
	Table          string              `xml:"table,attr"`
	Comment        string              `xml:"comment"`
	Columns        []dbmColumnList     `xml:"columns"`
	Elements       []dbmExcludeElement `xml:"excelement"`
	RefTable       string              `xml:"ref-table,attr"`
	DelAction      string              `xml:"del-action,attr"`
	UpdAction      string              `xml:"upd-action,attr"`
	IndexType      string              `xml:"index-type,attr"`
	DeferType      string              `xml:"defer-type,attr"`
	Expression     string              `xml:"expression"`
	Deferrable     string              `xml:"deferrable,attr"`
	ComparisonType string              `xml:"comparison-type,attr"`
}

type dbmIndexElement struct {
	Column     dbmNamedReference `xml:"column"`
	Expression string            `xml:"expression"`
}

type dbmIndex struct {
	Name      string            `xml:"name,attr"`
	Predicate string            `xml:"predicate"`
	Table     string            `xml:"table,attr"`
	Unique    string            `xml:"unique,attr"`
	Elements  []dbmIndexElement `xml:"idxelement"`
	IndexType string            `xml:"index-type,attr"`
}

type dbmCustomIndex struct {
	Name  string `xml:"name,attr"`
	Index int    `xml:"index,attr"`
}

type dbmCustomIndexes struct {
	Objects    []dbmCustomIndex `xml:"object"`
	ObjectType string           `xml:"object-type,attr"`
}

type dbmTable struct {
	Name          string             `xml:"name,attr"`
	Rules         []dbmRule          `xml:"rule"`
	Schema        dbmNamedReference  `xml:"schema"`
	Comment       string             `xml:"comment"`
	Columns       []dbmColumn        `xml:"column"`
	Indexes       []dbmIndex         `xml:"index"`
	Triggers      []dbmTrigger       `xml:"trigger"`
	Position      *dbmPosition       `xml:"position"`
	Constraints   []dbmConstraint    `xml:"constraint"`
	CustomIndexes []dbmCustomIndexes `xml:"customidxs"`
}

type dbmEnumeration struct {
	Label string `xml:"label,attr"`
}

type dbmTypeAttribute struct {
	Name string  `xml:"name,attr"`
	Type dbmType `xml:"type"`
}

type dbmUserType struct {
	XMLName       xml.Name
	Name          string             `xml:"name,attr"`
	Schema        dbmNamedReference  `xml:"schema"`
	Comment       string             `xml:"comment"`
	Attributes    []dbmTypeAttribute `xml:"typeattrib"`
	Enumerations  []dbmEnumeration   `xml:"enumeration"`
	Configuration string             `xml:"configuration,attr"`
}

type dbmDomain struct {
	Name         string            `xml:"name,attr"`
	Type         dbmType           `xml:"type"`
	Schema       dbmNamedReference `xml:"schema"`
	NotNull      string            `xml:"not-null,attr"`
	Comment      string            `xml:"comment"`
	Expression   string            `xml:"expression"`
	Constraints  []dbmConstraint   `xml:"constraint"`
	DefaultValue string            `xml:"default-value,attr"`
}

type dbmLine struct {
	Positions []dbmPosition `xml:"position"`
}

type dbmSequence struct {
	Name      string            `xml:"name,attr"`
	Cache     string            `xml:"cache,attr"`
	Cycle     string            `xml:"cycle,attr"`
	Start     string            `xml:"start,attr"`
	Schema    dbmNamedReference `xml:"schema"`
	MinValue  string            `xml:"min-value,attr"`
	MaxValue  string            `xml:"max-value,attr"`
	Increment string            `xml:"increment,attr"`
}

type dbmRelationship struct {
	Name          string      `xml:"name,attr"`
	Type          string      `xml:"type,attr"`
	Line          *dbmLine    `xml:"line"`
	Labels        []dbmLabel  `xml:"label"`
	CustomColor   string      `xml:"custom-color,attr"`
	Columns       []dbmColumn `xml:"column"`
	ReferenceFk   string      `xml:"reference-fk,attr"`
	SrcTable      string      `xml:"src-table,attr"`
	DstTable      string      `xml:"dst-table,attr"`
	TableName     string      `xml:"table-name,attr"`
	DelAction     string      `xml:"del-action,attr"`
	UpdAction     string      `xml:"upd-action,attr"`
	Identifier    string      `xml:"identifier,attr"`
	SrcRequired   string      `xml:"src-required,attr"`
	PkPattern     string      `xml:"pk-pattern,attr"`
	UqPattern     string      `xml:"uq-pattern,attr"`
	SrcFkPattern  string      `xml:"src-fk-pattern,attr"`
	DstFkPattern  string      `xml:"dst-fk-pattern,attr"`
	SrcColPattern string      `xml:"src-col-pattern,attr"`
	DstColPattern string      `xml:"dst-col-pattern,attr"`
}

type dbmGenericObject struct {
	XMLName xml.Name
	Name    string            `xml:"name,attr"`
	Schema  dbmNamedReference `xml:"schema"`
	Raw     string            `xml:"-"`
}

type pgModelerImport struct {
	model         lynxmodelerDtos.ModelDto
	issues        []lynxmodelerDtos.IssueDto
	colors        map[string]string
	labels        map[string]lynxmodelerDtos.PointDto
	tables        map[string]*lynxmodelerDtos.TableDto
	defaultSchema string
	preserved     map[string]int
}

func (importer *pgModelerImport) schemaOf(schema string) string {
	if schema == "" {
		return importer.defaultSchema
	}
	return schema
}

func convertDbmType(source dbmType) (string, *int, *int) {
	converted := convertDbmColumn(dbmColumn{Type: source})
	return converted.DataType, converted.Length, converted.Scale
}

func (importer *pgModelerImport) addUserType(userType dbmUserType, raw string) {
	converted := lynxmodelerDtos.UserTypeDto{
		ID:         NewID(),
		Name:       userType.Name,
		Schema:     importer.schemaOf(userType.Schema.Name),
		Values:     []string{},
		Comment:    strings.TrimSpace(userType.Comment),
		Attributes: []lynxmodelerDtos.TypeAttributeDto{},
	}
	switch userType.Configuration {
	case "enumeration":
		converted.Kind = lynxmodelerDtos.TypeKindEnum
		for _, enumeration := range userType.Enumerations {
			converted.Values = append(converted.Values, enumeration.Label)
		}
	case "composite":
		converted.Kind = lynxmodelerDtos.TypeKindComposite
		for _, attribute := range userType.Attributes {
			dataType, length, scale := convertDbmType(attribute.Type)
			converted.Attributes = append(converted.Attributes, lynxmodelerDtos.TypeAttributeDto{
				ID:       NewID(),
				Name:     attribute.Name,
				Scale:    scale,
				Length:   length,
				DataType: dataType,
			})
		}
	default:
		importer.preserve(dbmGenericObject{XMLName: userType.XMLName, Name: userType.Name, Schema: userType.Schema, Raw: raw})
		return
	}
	importer.model.Types = append(importer.model.Types, converted)
}

func (importer *pgModelerImport) addDomain(domain dbmDomain) {
	checks := []string{}
	if expression := strings.TrimSpace(domain.Expression); expression != "" {
		checks = append(checks, expression)
	}
	for _, constraint := range domain.Constraints {
		if expression := strings.TrimSpace(constraint.Expression); expression != "" {
			checks = append(checks, expression)
		}
	}
	if len(checks) > 1 {
		for checkIndex, check := range checks {
			checks[checkIndex] = "(" + check + ")"
		}
	}
	baseType, length, scale := convertDbmType(domain.Type)
	importer.model.Types = append(importer.model.Types, lynxmodelerDtos.UserTypeDto{
		ID:           NewID(),
		Kind:         lynxmodelerDtos.TypeKindDomain,
		Name:         domain.Name,
		Check:        strings.Join(checks, " AND "),
		Scale:        scale,
		Length:       length,
		Schema:       importer.schemaOf(domain.Schema.Name),
		Values:       []string{},
		NotNull:      isTrue(domain.NotNull),
		Comment:      strings.TrimSpace(domain.Comment),
		BaseType:     baseType,
		Attributes:   []lynxmodelerDtos.TypeAttributeDto{},
		DefaultValue: strings.TrimSpace(domain.DefaultValue),
	})
}

func (importer *pgModelerImport) applyColumnOrder(tables []dbmTable) {
	for _, source := range tables {
		table, found := importer.tables[importer.schemaOf(source.Schema.Name)+"."+source.Name]
		if !found {
			continue
		}
		for _, customIndexes := range source.CustomIndexes {
			if customIndexes.ObjectType != "column" {
				continue
			}
			placements := append([]dbmCustomIndex{}, customIndexes.Objects...)
			sort.SliceStable(placements, func(first int, second int) bool { return placements[first].Index < placements[second].Index })
			for _, placement := range placements {
				moveColumn(table, placement.Name, placement.Index)
			}
		}
	}
}

func moveColumn(table *lynxmodelerDtos.TableDto, columnName string, position int) {
	for columnIndex, column := range table.Columns {
		if column.Name != columnName {
			continue
		}
		remaining := append(append([]lynxmodelerDtos.ColumnDto{}, table.Columns[:columnIndex]...), table.Columns[columnIndex+1:]...)
		position = max(0, min(position, len(remaining)))
		table.Columns = append(append(append([]lynxmodelerDtos.ColumnDto{}, remaining[:position]...), column), remaining[position:]...)
		return
	}
}

func (importer *pgModelerImport) recordLine(relationship dbmRelationship, owner *lynxmodelerDtos.TableDto, foreignKeyName string) {
	importer.recordLabel(relationship, owner, foreignKeyName)
	if relationship.Line == nil || len(relationship.Line.Positions) == 0 || owner == nil || foreignKeyName == "" {
		return
	}
	points := make([]lynxmodelerDtos.PointDto, 0, len(relationship.Line.Positions))
	for _, position := range relationship.Line.Positions {
		points = append(points, lynxmodelerDtos.PointDto{X: position.X, Y: position.Y})
	}
	importer.model.Layout.Edges[owner.ID+":"+foreignKeyName] = points
}

func relationshipActions(relationship dbmRelationship, notNull bool) (string, string) {
	onDelete := strings.TrimSpace(relationship.DelAction)
	if onDelete == "" {
		switch {
		case isTrue(relationship.Identifier):
			onDelete = "CASCADE"
		case notNull:
			onDelete = "RESTRICT"
		default:
			onDelete = "SET NULL"
		}
	}
	onUpdate := strings.TrimSpace(relationship.UpdAction)
	if onUpdate == "" {
		onUpdate = "CASCADE"
	}
	return onDelete, onUpdate
}

func isTrue(value string) bool {
	return strings.EqualFold(strings.TrimSpace(value), "true")
}

func positiveNumber(value string) *int {
	number, err := strconv.Atoi(strings.TrimSpace(value))
	if err != nil || number <= 0 {
		return nil
	}
	return &number
}

func splitNames(names string) []string {
	parts := strings.Split(names, ",")
	columns := make([]string, 0, len(parts))
	for _, part := range parts {
		if trimmed := strings.TrimSpace(part); trimmed != "" {
			columns = append(columns, trimmed)
		}
	}
	return columns
}

var datetimeTypes = wordSet([]string{"time", "timetz", "timestamp", "timestamptz", "interval"})

var typeAliases = map[string]string{
	"timestamp with time zone":    "timestamptz",
	"timestamp without time zone": "timestamp",
	"time with time zone":         "timetz",
	"time without time zone":      "time",
	"character varying":           "varchar",
	"bit varying":                 "varbit",
	"character":                   "char",
	"int4":                        "integer",
	"int8":                        "bigint",
	"int2":                        "smallint",
	"int":                         "integer",
	"bool":                        "boolean",
	"float8":                      "double precision",
	"float4":                      "real",
	"decimal":                     "numeric",
}

func convertDbmColumn(column dbmColumn) lynxmodelerDtos.ColumnDto {
	typeName := strings.TrimSpace(column.Type.Name)
	if alias, known := typeAliases[strings.ToLower(typeName)]; known {
		typeName = alias
	}
	if isTrue(column.Type.WithTimezone) {
		switch typeName {
		case "timestamp":
			typeName = "timestamptz"
		case "time":
			typeName = "timetz"
		}
	}
	converted := lynxmodelerDtos.ColumnDto{
		ID:           NewID(),
		Name:         column.Name,
		NotNull:      isTrue(column.NotNull),
		Comment:      strings.TrimSpace(column.Comment),
		Identity:     column.IdentityType != "",
		DataType:     typeName,
		DefaultValue: column.DefaultValue,
	}
	if dimensions := positiveNumber(column.Type.Dimension); dimensions != nil {
		converted.Dimensions = *dimensions
	}
	if datetimeTypes[strings.ToLower(typeName)] {
		converted.Length = positiveNumber(column.Type.Precision)
		return converted
	}
	converted.Length = positiveNumber(column.Type.Length)
	if converted.Length != nil {
		converted.Scale = positiveNumber(column.Type.Precision)
	}
	return converted
}

func (importer *pgModelerImport) warn(code string, table string, params map[string]string) {
	importer.issues = append(importer.issues, lynxmodelerDtos.IssueDto{
		Code:     code,
		Table:    table,
		Params:   params,
		Severity: lynxmodelerDtos.SeverityWarning,
	})
}

func (importer *pgModelerImport) qualified(reference string) string {
	if strings.Contains(reference, ".") {
		return reference
	}
	return importer.defaultSchema + "." + reference
}

func (importer *pgModelerImport) addTable(table dbmTable) {
	schema := table.Schema.Name
	if schema == "" {
		schema = importer.defaultSchema
	}
	converted := lynxmodelerDtos.TableDto{
		ID:          NewID(),
		Name:        table.Name,
		Schema:      schema,
		Comment:     strings.TrimSpace(table.Comment),
		Columns:     make([]lynxmodelerDtos.ColumnDto, 0, len(table.Columns)),
		Indexes:     []lynxmodelerDtos.IndexDto{},
		Checks:      []lynxmodelerDtos.CheckConstraintDto{},
		Uniques:     []lynxmodelerDtos.UniqueConstraintDto{},
		ForeignKeys: []lynxmodelerDtos.ForeignKeyDto{},
	}
	for _, column := range table.Columns {
		converted.Columns = append(converted.Columns, convertDbmColumn(column))
	}
	importer.model.Tables = append(importer.model.Tables, converted)
	if table.Position != nil {
		importer.model.Layout.Positions[converted.ID] = lynxmodelerDtos.PointDto{X: table.Position.X, Y: table.Position.Y}
	}
}

func (importer *pgModelerImport) indexTables() {
	importer.tables = make(map[string]*lynxmodelerDtos.TableDto, len(importer.model.Tables))
	for tableIndex := range importer.model.Tables {
		table := &importer.model.Tables[tableIndex]
		importer.tables[table.Schema+"."+table.Name] = table
	}
}

func columnsByRef(lists []dbmColumnList, refType string) []string {
	for _, list := range lists {
		if list.RefType == refType {
			return splitNames(list.Names)
		}
	}
	return nil
}

func (importer *pgModelerImport) addConstraint(constraint dbmConstraint, ownerTable string) {
	tableReference := constraint.Table
	if tableReference == "" {
		tableReference = ownerTable
	}
	table, found := importer.tables[importer.qualified(tableReference)]
	if !found {
		importer.warn("constraintTableMissing", tableReference, map[string]string{"constraint": constraint.Name})
		return
	}
	sourceColumns := columnsByRef(constraint.Columns, "src-columns")
	comment := strings.TrimSpace(constraint.Comment)
	deferrable := isTrue(constraint.Deferrable)
	initiallyDeferred := deferrable && strings.EqualFold(strings.TrimSpace(constraint.DeferType), "INITIALLY DEFERRED")
	switch constraint.Type {
	case "pk-constr":
		table.PrimaryKey = &lynxmodelerDtos.PrimaryKeyDto{Name: constraint.Name, Columns: sourceColumns, Comment: comment, Deferrable: deferrable, InitiallyDeferred: initiallyDeferred}
	case "uq-constr":
		table.Uniques = append(table.Uniques, lynxmodelerDtos.UniqueConstraintDto{Name: constraint.Name, Columns: sourceColumns, Comment: comment, Deferrable: deferrable, InitiallyDeferred: initiallyDeferred})
	case "ck-constr":
		table.Checks = append(table.Checks, lynxmodelerDtos.CheckConstraintDto{Name: constraint.Name, Comment: comment, Expression: strings.TrimSpace(constraint.Expression)})
	case "ex-constr":
		table.Excludes = append(table.Excludes, excludeFromDbm(constraint, comment, deferrable, initiallyDeferred))
	case "fk-constr":
		referenced, referencedFound := importer.tables[importer.qualified(constraint.RefTable)]
		if !referencedFound {
			importer.warn("constraintTableMissing", constraint.RefTable, map[string]string{"constraint": constraint.Name})
			return
		}
		table.ForeignKeys = append(table.ForeignKeys, lynxmodelerDtos.ForeignKeyDto{
			Name:              constraint.Name,
			Match:             constraint.ComparisonType,
			Columns:           sourceColumns,
			Comment:           comment,
			OnDelete:          constraint.DelAction,
			OnUpdate:          constraint.UpdAction,
			Deferrable:        deferrable,
			InitiallyDeferred: initiallyDeferred,
			ReferencedTableID: referenced.ID,
			ReferencedColumns: columnsByRef(constraint.Columns, "dst-columns"),
		})
	default:
		importer.warn("constraintNotSupported", table.Name, map[string]string{"constraint": constraint.Name, "type": constraint.Type})
	}
}

func (importer *pgModelerImport) addIndex(index dbmIndex, ownerTable string) {
	tableReference := index.Table
	if tableReference == "" {
		tableReference = ownerTable
	}
	table, found := importer.tables[importer.qualified(tableReference)]
	if !found {
		importer.warn("constraintTableMissing", tableReference, map[string]string{"constraint": index.Name})
		return
	}
	elements := make([]string, 0, len(index.Elements))
	for _, element := range index.Elements {
		if element.Column.Name != "" {
			elements = append(elements, element.Column.Name)
		} else if expression := strings.TrimSpace(element.Expression); expression != "" {
			elements = append(elements, expression)
		}
	}
	table.Indexes = append(table.Indexes, lynxmodelerDtos.IndexDto{
		Name:    index.Name,
		Where:   strings.TrimSpace(index.Predicate),
		Method:  index.IndexType,
		Unique:  isTrue(index.Unique),
		Columns: elements,
	})
}

func (importer *pgModelerImport) addSequence(sequence dbmSequence) {
	parse := func(value string, fallback int64) int64 {
		number, err := strconv.ParseInt(strings.TrimSpace(value), 10, 64)
		if err != nil {
			return fallback
		}
		return number
	}
	schema := sequence.Schema.Name
	if schema == "" {
		schema = importer.defaultSchema
	}
	importer.model.Sequences = append(importer.model.Sequences, lynxmodelerDtos.SequenceDto{
		ID:        NewID(),
		Name:      sequence.Name,
		Cycle:     isTrue(sequence.Cycle),
		Cache:     parse(sequence.Cache, 1),
		Start:     parse(sequence.Start, 1),
		Schema:    schema,
		MinValue:  strings.TrimSpace(sequence.MinValue),
		MaxValue:  strings.TrimSpace(sequence.MaxValue),
		Increment: parse(sequence.Increment, 1),
	})
}

func applyPattern(pattern string, fallback string, replacements map[string]string) string {
	if strings.TrimSpace(pattern) == "" {
		pattern = fallback
	}
	for token, value := range replacements {
		pattern = strings.ReplaceAll(pattern, token, value)
	}
	return pattern
}

func generatedColumn(primaryKeyColumn *lynxmodelerDtos.ColumnDto, name string, notNull bool) lynxmodelerDtos.ColumnDto {
	dataType := primaryKeyColumn.DataType
	if baseType, isSerial := serialBaseTypes[strings.ToLower(dataType)]; isSerial {
		dataType = baseType
	}
	return lynxmodelerDtos.ColumnDto{
		ID:         NewID(),
		Name:       name,
		Scale:      primaryKeyColumn.Scale,
		Length:     primaryKeyColumn.Length,
		NotNull:    notNull,
		DataType:   dataType,
		Dimensions: primaryKeyColumn.Dimensions,
	}
}

func (importer *pgModelerImport) copyPrimaryKey(source *lynxmodelerDtos.TableDto, target *lynxmodelerDtos.TableDto, columnPattern string, fallbackPattern string, replacements map[string]string, notNull bool) ([]string, []string) {
	targetColumns := make([]string, 0, len(source.PrimaryKey.Columns))
	for _, primaryKeyColumnName := range source.PrimaryKey.Columns {
		primaryKeyColumn := findColumn(source, primaryKeyColumnName)
		if primaryKeyColumn == nil {
			continue
		}
		replacements["{sc}"] = primaryKeyColumnName
		columnName := applyPattern(columnPattern, fallbackPattern, replacements)
		if findColumn(target, columnName) == nil {
			target.Columns = append(target.Columns, generatedColumn(primaryKeyColumn, columnName, notNull))
		}
		targetColumns = append(targetColumns, columnName)
	}
	return targetColumns, source.PrimaryKey.Columns
}

func (importer *pgModelerImport) relationshipTables(relationship dbmRelationship) (*lynxmodelerDtos.TableDto, *lynxmodelerDtos.TableDto, bool) {
	source, sourceFound := importer.tables[importer.qualified(relationship.SrcTable)]
	target, targetFound := importer.tables[importer.qualified(relationship.DstTable)]
	return source, target, sourceFound && targetFound
}

func hasPrimaryKey(table *lynxmodelerDtos.TableDto) bool {
	return table.PrimaryKey != nil && len(table.PrimaryKey.Columns) > 0
}

func (importer *pgModelerImport) applyOneToMany(relationship dbmRelationship, oneToOne bool) bool {
	source, target, found := importer.relationshipTables(relationship)
	if !found || !hasPrimaryKey(source) {
		return false
	}
	replacements := map[string]string{"{st}": source.Name, "{dt}": target.Name}
	notNull := isTrue(relationship.SrcRequired) || isTrue(relationship.Identifier)
	columns, referencedColumns := importer.copyPrimaryKey(source, target, relationship.SrcColPattern, defaultSourceColumnPattern, replacements, notNull)
	onDelete, onUpdate := relationshipActions(relationship, notNull)
	foreignKeyName := applyPattern(relationship.SrcFkPattern, defaultSourceFkPattern, replacements)
	target.ForeignKeys = append(target.ForeignKeys, lynxmodelerDtos.ForeignKeyDto{
		Name:              foreignKeyName,
		Columns:           columns,
		OnDelete:          onDelete,
		OnUpdate:          onUpdate,
		ReferencedTableID: source.ID,
		ReferencedColumns: referencedColumns,
	})
	importer.recordLine(relationship, target, foreignKeyName)
	if isTrue(relationship.Identifier) {
		if target.PrimaryKey == nil {
			target.PrimaryKey = &lynxmodelerDtos.PrimaryKeyDto{Name: target.Name + "_pk"}
		}
		target.PrimaryKey.Columns = append(target.PrimaryKey.Columns, columns...)
	} else if oneToOne {
		target.Uniques = append(target.Uniques, lynxmodelerDtos.UniqueConstraintDto{
			Name:    applyPattern(relationship.UqPattern, defaultUniquePattern, replacements),
			Columns: columns,
		})
	}
	for _, column := range relationship.Columns {
		if findColumn(target, column.Name) == nil {
			target.Columns = append(target.Columns, convertDbmColumn(column))
		}
	}
	return true
}

func (importer *pgModelerImport) applyManyToMany(relationship dbmRelationship) bool {
	source, target, found := importer.relationshipTables(relationship)
	if !found || !hasPrimaryKey(source) || !hasPrimaryKey(target) {
		return false
	}
	tableName := relationship.TableName
	if tableName == "" {
		tableName = relationship.Name
	}
	junction := lynxmodelerDtos.TableDto{
		ID:          NewID(),
		Name:        tableName,
		Schema:      source.Schema,
		Columns:     []lynxmodelerDtos.ColumnDto{},
		Indexes:     []lynxmodelerDtos.IndexDto{},
		Checks:      []lynxmodelerDtos.CheckConstraintDto{},
		Uniques:     []lynxmodelerDtos.UniqueConstraintDto{},
		ForeignKeys: []lynxmodelerDtos.ForeignKeyDto{},
	}
	replacements := map[string]string{"{st}": source.Name, "{dt}": target.Name, "{gt}": tableName}
	onDelete, onUpdate := relationshipActions(relationship, true)
	sourceColumns, sourceReferenced := importer.copyPrimaryKey(source, &junction, relationship.SrcColPattern, defaultSourceColumnPattern, replacements, true)
	targetColumns, targetReferenced := importer.copyPrimaryKey(target, &junction, relationship.DstColPattern, defaultTargetColumnPattern, replacements, true)
	junction.PrimaryKey = &lynxmodelerDtos.PrimaryKeyDto{
		Name:    applyPattern(relationship.PkPattern, defaultPrimaryKeyPattern, replacements),
		Columns: append(append([]string{}, sourceColumns...), targetColumns...),
	}
	junction.ForeignKeys = append(junction.ForeignKeys,
		lynxmodelerDtos.ForeignKeyDto{
			Name:              applyPattern(relationship.SrcFkPattern, defaultSourceFkPattern, replacements),
			Columns:           sourceColumns,
			OnDelete:          onDelete,
			OnUpdate:          onUpdate,
			ReferencedTableID: source.ID,
			ReferencedColumns: sourceReferenced,
		},
		lynxmodelerDtos.ForeignKeyDto{
			Name:              applyPattern(relationship.DstFkPattern, defaultTargetFkPattern, replacements),
			Columns:           targetColumns,
			OnDelete:          onDelete,
			OnUpdate:          onUpdate,
			ReferencedTableID: target.ID,
			ReferencedColumns: targetReferenced,
		},
	)
	for _, column := range relationship.Columns {
		junction.Columns = append(junction.Columns, convertDbmColumn(column))
	}
	importer.model.Tables = append(importer.model.Tables, junction)
	importer.indexTables()
	return true
}

func (importer *pgModelerImport) applyRelationships(relationships []dbmRelationship) {
	pending := make([]dbmRelationship, 0, len(relationships))
	for _, relationship := range relationships {
		switch relationship.Type {
		case "relfk":
			owner, _, found := importer.relationshipTables(relationship)
			if found {
				importer.recordLine(relationship, owner, relationship.ReferenceFk)
			}
		case "rel11", "rel1n", "relnn":
			pending = append(pending, relationship)
		default:
			importer.warn("relationshipNotSupported", relationship.SrcTable, map[string]string{"name": relationship.Name, "type": relationship.Type})
		}
	}
	for len(pending) > 0 {
		remaining := pending[:0:0]
		for _, relationship := range pending {
			applied := false
			if relationship.Type == "relnn" {
				applied = importer.applyManyToMany(relationship)
			} else {
				applied = importer.applyOneToMany(relationship, relationship.Type == "rel11")
			}
			if !applied {
				remaining = append(remaining, relationship)
			}
		}
		if len(remaining) == len(pending) {
			for _, relationship := range remaining {
				importer.warn("relationshipSkipped", relationship.SrcTable, map[string]string{"name": relationship.Name})
			}
			return
		}
		pending = remaining
	}
}

func (importer *pgModelerImport) preserve(object dbmGenericObject) {
	kind := object.XMLName.Local
	importer.preserved[kind]++
	importer.model.Preserved = append(importer.model.Preserved, lynxmodelerDtos.PreservedObjectDto{
		Kind:       kind,
		Name:       object.Name,
		Schema:     object.Schema.Name,
		Definition: strings.TrimSpace(object.Raw),
	})
}

func ImportPgModeler(content []byte, modelName string) (lynxmodelerDtos.ModelDto, []lynxmodelerDtos.IssueDto, error) {
	importer := &pgModelerImport{
		colors:        map[string]string{},
		labels:        map[string]lynxmodelerDtos.PointDto{},
		issues:        []lynxmodelerDtos.IssueDto{},
		preserved:     map[string]int{},
		defaultSchema: lynxmodelerDtos.DefaultPostgresSchema,
		model:         lynxmodelerDtos.ModelDto{Name: modelName, Dialect: lynxmodelerDtos.DialectPostgres},
	}
	NormalizeModel(&importer.model)

	decoder := xml.NewDecoder(bytes.NewReader(content))
	decoder.Strict = false
	var (
		rules         []dbmRule
		tables        []dbmTable
		indexes       []dbmIndex
		triggers      []dbmTrigger
		foundRoot     bool
		constraints   []dbmConstraint
		relationships []dbmRelationship
	)
	rawElement := func(startOffset int64) string {
		return strings.TrimSpace(string(content[startOffset:decoder.InputOffset()]))
	}
	for {
		startOffset := decoder.InputOffset()
		token, err := decoder.Token()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return importer.model, nil, errInvalidPgModelerFile
		}
		start, isStart := token.(xml.StartElement)
		if !isStart {
			continue
		}
		if !foundRoot {
			if start.Name.Local != "dbmodel" {
				return importer.model, nil, errInvalidPgModelerFile
			}
			foundRoot = true
			for _, attribute := range start.Attr {
				if attribute.Name.Local == "default-schema" && attribute.Value != "" {
					importer.defaultSchema = attribute.Value
				}
			}
			continue
		}
		var decodeErr error
		switch start.Name.Local {
		case "database":
			var database dbmNamedReference
			decodeErr = decoder.DecodeElement(&database, &start)
			if database.Name != "" && importer.model.Name == "" {
				importer.model.Name = database.Name
			}
		case "table":
			var table dbmTable
			decodeErr = decoder.DecodeElement(&table, &start)
			tables = append(tables, table)
		case "constraint":
			var constraint dbmConstraint
			decodeErr = decoder.DecodeElement(&constraint, &start)
			constraints = append(constraints, constraint)
		case "index":
			var index dbmIndex
			decodeErr = decoder.DecodeElement(&index, &start)
			indexes = append(indexes, index)
		case "trigger":
			var trigger dbmTrigger
			decodeErr = decoder.DecodeElement(&trigger, &start)
			triggers = append(triggers, trigger)
		case "textbox":
			var textbox dbmTextbox
			decodeErr = decoder.DecodeElement(&textbox, &start)
			importer.addNote(textbox)
		case "rule":
			var rule dbmRule
			decodeErr = decoder.DecodeElement(&rule, &start)
			rules = append(rules, rule)
		case "sequence":
			var sequence dbmSequence
			decodeErr = decoder.DecodeElement(&sequence, &start)
			importer.addSequence(sequence)
		case "relationship":
			var relationship dbmRelationship
			decodeErr = decoder.DecodeElement(&relationship, &start)
			relationships = append(relationships, relationship)
		case "usertype":
			var userType dbmUserType
			decodeErr = decoder.DecodeElement(&userType, &start)
			importer.addUserType(userType, rawElement(startOffset))
		case "domain":
			var domain dbmDomain
			decodeErr = decoder.DecodeElement(&domain, &start)
			importer.addDomain(domain)
		case "schema":
			var schema dbmNamedReference
			decodeErr = decoder.DecodeElement(&schema, &start)
			if schema.Name != "" && schema.Name != lynxmodelerDtos.DefaultPostgresSchema {
				importer.model.Schemas = append(importer.model.Schemas, schema.Name)
			}
		default:
			var object dbmGenericObject
			decodeErr = decoder.DecodeElement(&object, &start)
			object.Raw = rawElement(startOffset)
			importer.preserve(object)
		}
		if decodeErr != nil {
			return importer.model, nil, errInvalidPgModelerFile
		}
	}
	if !foundRoot {
		return importer.model, nil, errInvalidPgModelerFile
	}

	for _, table := range tables {
		importer.addTable(table)
	}
	importer.indexTables()
	for _, table := range tables {
		ownerTable := importer.qualified(table.Name)
		if table.Schema.Name != "" {
			ownerTable = table.Schema.Name + "." + table.Name
		}
		for _, constraint := range table.Constraints {
			importer.addConstraint(constraint, ownerTable)
		}
		for _, index := range table.Indexes {
			importer.addIndex(index, ownerTable)
		}
		for _, trigger := range table.Triggers {
			importer.addTrigger(trigger, ownerTable)
		}
		for _, rule := range table.Rules {
			importer.addRule(rule, ownerTable)
		}
	}
	for _, constraint := range constraints {
		if constraint.Type != "fk-constr" {
			importer.addConstraint(constraint, "")
		}
	}
	importer.applyRelationships(relationships)
	for _, constraint := range constraints {
		if constraint.Type == "fk-constr" {
			importer.addConstraint(constraint, "")
		}
	}
	importer.applyColumnOrder(tables)
	for _, index := range indexes {
		importer.addIndex(index, "")
	}
	for _, trigger := range triggers {
		importer.addTrigger(trigger, "")
	}
	for _, rule := range rules {
		importer.addRule(rule, "")
	}
	importer.applyLabels()

	kinds := make([]string, 0, len(importer.preserved))
	for kind := range importer.preserved {
		kinds = append(kinds, kind)
	}
	sort.Strings(kinds)
	for _, kind := range kinds {
		importer.warn("objectsPreserved", "", map[string]string{"kind": kind, "count": strconv.Itoa(importer.preserved[kind])})
	}
	if importer.model.Name == "" {
		importer.model.Name = "pgmodeler"
	}
	NormalizeModel(&importer.model)
	return importer.model, importer.issues, nil
}

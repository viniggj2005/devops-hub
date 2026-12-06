package lynxmodelerFunctions

import (
	"bytes"
	_ "embed"
	"html/template"
	"sort"
	"strconv"
	"strings"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

//go:embed templates/data_dictionary.html
var dataDictionarySource string

var dataDictionaryTemplate = template.Must(template.New("dataDictionary").Parse(dataDictionarySource))

type dictionaryColumn struct {
	Name       string
	Type       string
	Comment    string
	Default    string
	TypeAnchor string
	Unique     bool
	Primary    bool
	Foreign    bool
	Nullable   bool
	Identity   bool
}

type dictionaryReference struct {
	Name          string
	Table         string
	Anchor        string
	Columns       string
	Comment       string
	OnDelete      string
	OnUpdate      string
	TargetColumns string
}

type dictionaryConstraint struct {
	Name    string
	Detail  string
	Comment string
}

type dictionaryIndex struct {
	Name    string
	Method  string
	Columns string
	Unique  bool
}

type dictionaryTrigger struct {
	Name    string
	Events  string
	Timing  string
	Comment string
}

type dictionaryTable struct {
	Name         string
	Anchor       string
	Comment      string
	Checks       []dictionaryConstraint
	Uniques      []dictionaryConstraint
	Columns      []dictionaryColumn
	Indexes      []dictionaryIndex
	Triggers     []dictionaryTrigger
	PrimaryKey   *dictionaryConstraint
	ForeignKeys  []dictionaryReference
	ReferencedBy []dictionaryReference
}

type dictionaryAttribute struct {
	Name string
	Type string
}

type dictionaryType struct {
	Name       string
	Kind       string
	Anchor     string
	Values     []string
	Comment    string
	BaseType   string
	Attributes []dictionaryAttribute
}

type dictionarySequence struct {
	Name      string
	Start     string
	Cycle     bool
	MinValue  string
	MaxValue  string
	Increment string
}

type dataDictionaryView struct {
	Name        string
	Types       []dictionaryType
	Labels      lynxmodelerDtos.DataDictionaryLabelsDto
	Tables      []dictionaryTable
	Schemas     []string
	Sequences   []dictionarySequence
	ColumnCount int
}

type dictionaryBuilder struct {
	model        *lynxmodelerDtos.ModelDto
	dialect      *Dialect
	typeAnchors  map[string]string
	tableAnchors map[string]string
}

func joinedNames(names []string) string {
	return strings.Join(names, ", ")
}

func foreignKeyAction(action string) string {
	normalized := strings.ToUpper(strings.TrimSpace(action))
	if normalized == "" {
		return actionNone
	}
	return normalized
}

func columnSet(columnGroups ...[]string) map[string]bool {
	set := map[string]bool{}
	for _, columns := range columnGroups {
		for _, column := range columns {
			set[column] = true
		}
	}
	return set
}

func (builder *dictionaryBuilder) columnType(column lynxmodelerDtos.ColumnDto) (string, string) {
	columnType := builder.dialect.DefinitionType(column)
	if userType := findUserType(builder.model.Types, column.DataType); userType != nil {
		return columnType, builder.typeAnchors[userType.ID]
	}
	return columnType, ""
}

func (builder *dictionaryBuilder) columns(table *lynxmodelerDtos.TableDto) []dictionaryColumn {
	primary := map[string]bool{}
	if table.PrimaryKey != nil {
		primary = columnSet(table.PrimaryKey.Columns)
	}
	foreignColumns := make([][]string, len(table.ForeignKeys))
	for foreignKeyIndex, foreignKey := range table.ForeignKeys {
		foreignColumns[foreignKeyIndex] = foreignKey.Columns
	}
	foreign := columnSet(foreignColumns...)
	unique := map[string]bool{}
	for _, constraint := range table.Uniques {
		if len(constraint.Columns) == 1 {
			unique[constraint.Columns[0]] = true
		}
	}
	columns := make([]dictionaryColumn, len(table.Columns))
	for columnIndex, column := range table.Columns {
		columnType, typeAnchor := builder.columnType(column)
		columns[columnIndex] = dictionaryColumn{
			Name:       column.Name,
			Type:       columnType,
			Comment:    column.Comment,
			Default:    strings.TrimSpace(column.DefaultValue),
			TypeAnchor: typeAnchor,
			Unique:     unique[column.Name],
			Primary:    primary[column.Name],
			Foreign:    foreign[column.Name],
			Nullable:   !column.NotNull && !primary[column.Name],
			Identity:   column.Identity || isSerialType(column.DataType),
		}
	}
	return columns
}

func (builder *dictionaryBuilder) reference(other *lynxmodelerDtos.TableDto, foreignKey lynxmodelerDtos.ForeignKeyDto) dictionaryReference {
	return dictionaryReference{
		Name:          foreignKey.Name,
		Table:         tableDisplayName(other),
		Anchor:        builder.tableAnchors[other.ID],
		Columns:       joinedNames(foreignKey.Columns),
		Comment:       foreignKey.Comment,
		OnDelete:      foreignKeyAction(foreignKey.OnDelete),
		OnUpdate:      foreignKeyAction(foreignKey.OnUpdate),
		TargetColumns: joinedNames(foreignKey.ReferencedColumns),
	}
}

func (builder *dictionaryBuilder) indexes(table *lynxmodelerDtos.TableDto) []dictionaryIndex {
	indexes := make([]dictionaryIndex, 0, len(table.Indexes))
	for _, index := range table.Indexes {
		columns := joinedNames(index.Columns)
		if columns == "" {
			columns = indexDefinition(index)
		}
		indexes = append(indexes, dictionaryIndex{
			Name:    index.Name,
			Method:  strings.ToUpper(strings.TrimSpace(index.Method)),
			Columns: columns,
			Unique:  index.Unique,
		})
	}
	return indexes
}

func (builder *dictionaryBuilder) constraints(table *lynxmodelerDtos.TableDto) ([]dictionaryConstraint, []dictionaryConstraint) {
	uniques := make([]dictionaryConstraint, 0, len(table.Uniques))
	for _, constraint := range table.Uniques {
		uniques = append(uniques, dictionaryConstraint{Name: constraint.Name, Detail: joinedNames(constraint.Columns), Comment: constraint.Comment})
	}
	checks := make([]dictionaryConstraint, 0, len(table.Checks))
	for _, check := range table.Checks {
		checks = append(checks, dictionaryConstraint{Name: check.Name, Detail: strings.TrimSpace(check.Expression), Comment: check.Comment})
	}
	return uniques, checks
}

func (builder *dictionaryBuilder) triggers(table *lynxmodelerDtos.TableDto) []dictionaryTrigger {
	triggers := make([]dictionaryTrigger, 0, len(table.Triggers))
	for _, trigger := range table.Triggers {
		triggers = append(triggers, dictionaryTrigger{
			Name:    trigger.Name,
			Events:  strings.Join(trigger.Events, " OR "),
			Timing:  strings.TrimSpace(trigger.Timing + " / " + trigger.ForEach),
			Comment: trigger.Comment,
		})
	}
	return triggers
}

func (builder *dictionaryBuilder) tables() []dictionaryTable {
	tables := make([]dictionaryTable, len(builder.model.Tables))
	positions := make(map[string]int, len(builder.model.Tables))
	for tableIndex := range builder.model.Tables {
		table := &builder.model.Tables[tableIndex]
		positions[table.ID] = tableIndex
		uniques, checks := builder.constraints(table)
		tables[tableIndex] = dictionaryTable{
			Name:     tableDisplayName(table),
			Anchor:   builder.tableAnchors[table.ID],
			Comment:  table.Comment,
			Checks:   checks,
			Uniques:  uniques,
			Columns:  builder.columns(table),
			Indexes:  builder.indexes(table),
			Triggers: builder.triggers(table),
		}
		if primaryKey := table.PrimaryKey; primaryKey != nil && len(primaryKey.Columns) > 0 {
			tables[tableIndex].PrimaryKey = &dictionaryConstraint{Name: primaryKey.Name, Detail: joinedNames(primaryKey.Columns), Comment: primaryKey.Comment}
		}
	}
	tablesByID := tablesByID(*builder.model)
	for tableIndex := range builder.model.Tables {
		table := &builder.model.Tables[tableIndex]
		for _, foreignKey := range table.ForeignKeys {
			referenced, found := tablesByID[foreignKey.ReferencedTableID]
			if !found {
				continue
			}
			tables[tableIndex].ForeignKeys = append(tables[tableIndex].ForeignKeys, builder.reference(referenced, foreignKey))
			referencedPosition := positions[referenced.ID]
			tables[referencedPosition].ReferencedBy = append(tables[referencedPosition].ReferencedBy, builder.reference(table, foreignKey))
		}
	}
	return tables
}

func (builder *dictionaryBuilder) userTypes() []dictionaryType {
	types := make([]dictionaryType, len(builder.model.Types))
	for typeIndex, userType := range builder.model.Types {
		attributes := make([]dictionaryAttribute, len(userType.Attributes))
		for attributeIndex, attribute := range userType.Attributes {
			attributes[attributeIndex] = dictionaryAttribute{
				Name: attribute.Name,
				Type: builder.dialect.FormatSizedType(attribute.DataType, attribute.Length, attribute.Scale),
			}
		}
		baseType := ""
		if userType.Kind == lynxmodelerDtos.TypeKindDomain {
			baseType = builder.dialect.FormatSizedType(userType.BaseType, userType.Length, userType.Scale)
		}
		types[typeIndex] = dictionaryType{
			Name:       displayName(userType.Schema, userType.Name),
			Kind:       userType.Kind,
			Anchor:     builder.typeAnchors[userType.ID],
			Values:     userType.Values,
			Comment:    userType.Comment,
			BaseType:   baseType,
			Attributes: attributes,
		}
	}
	return types
}

func (builder *dictionaryBuilder) sequences() []dictionarySequence {
	sequences := make([]dictionarySequence, len(builder.model.Sequences))
	for sequenceIndex, sequence := range builder.model.Sequences {
		sequences[sequenceIndex] = dictionarySequence{
			Name:      displayName(sequence.Schema, sequence.Name),
			Start:     strconv.FormatInt(sequence.Start, 10),
			Cycle:     sequence.Cycle,
			MinValue:  sequence.MinValue,
			MaxValue:  sequence.MaxValue,
			Increment: strconv.FormatInt(sequence.Increment, 10),
		}
	}
	return sequences
}

func GenerateDataDictionary(model lynxmodelerDtos.ModelDto, labels lynxmodelerDtos.DataDictionaryLabelsDto) (string, error) {
	dialect, supported := DialectByName(model.Dialect)
	if !supported {
		return "", errUnsupportedDialect.With("dialect", model.Dialect)
	}
	NormalizeModel(&model)
	sort.SliceStable(model.Tables, func(left int, right int) bool {
		return strings.ToLower(tableDisplayName(&model.Tables[left])) < strings.ToLower(tableDisplayName(&model.Tables[right]))
	})
	builder := &dictionaryBuilder{
		model:        &model,
		dialect:      dialect,
		typeAnchors:  make(map[string]string, len(model.Types)),
		tableAnchors: make(map[string]string, len(model.Tables)),
	}
	for tableIndex, table := range model.Tables {
		builder.tableAnchors[table.ID] = "table-" + strconv.Itoa(tableIndex+1)
	}
	for typeIndex, userType := range model.Types {
		builder.typeAnchors[userType.ID] = "type-" + strconv.Itoa(typeIndex+1)
	}
	view := dataDictionaryView{
		Name:      model.Name,
		Types:     builder.userTypes(),
		Labels:    labels,
		Tables:    builder.tables(),
		Schemas:   modelSchemas(model),
		Sequences: builder.sequences(),
	}
	for _, table := range model.Tables {
		view.ColumnCount += len(table.Columns)
	}
	var output bytes.Buffer
	if err := dataDictionaryTemplate.Execute(&output, view); err != nil {
		return "", err
	}
	return output.String(), nil
}

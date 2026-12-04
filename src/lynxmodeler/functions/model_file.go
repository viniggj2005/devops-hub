package lynxmodelerFunctions

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"regexp"
	"strings"

	"docker-manager-go/src/appErrors"
	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

var (
	errInvalidModelFile   = appErrors.New("lynxmodeler.invalidModelFile", "o arquivo não é um modelo do LynxModeler válido")
	errUnsupportedDialect = appErrors.New("lynxmodeler.unsupportedDialect", "dialeto não suportado: {dialect}")
	errNewerModelVersion  = appErrors.New("lynxmodeler.newerModelVersion", "o modelo foi salvo por uma versão mais nova do LynxModeler (formato {version})")
)

func NewID() string {
	bytes := make([]byte, 8)
	if _, err := rand.Read(bytes); err != nil {
		panic(err)
	}
	return hex.EncodeToString(bytes)
}

var anchorSides = map[string]bool{"top": true, "left": true, "right": true, "bottom": true}

func validAnchor(anchor *lynxmodelerDtos.EdgeAnchorDto) *lynxmodelerDtos.EdgeAnchorDto {
	if anchor == nil || !anchorSides[anchor.Side] {
		return nil
	}
	if anchor.Offset != nil && (*anchor.Offset < 0 || *anchor.Offset > 1) {
		return nil
	}
	return anchor
}

func normalizeAnchors(anchors map[string]lynxmodelerDtos.EdgeAnchorsDto) {
	for edgeKey, edgeAnchors := range anchors {
		edgeAnchors.Source = validAnchor(edgeAnchors.Source)
		edgeAnchors.Target = validAnchor(edgeAnchors.Target)
		if edgeAnchors.Source == nil && edgeAnchors.Target == nil {
			delete(anchors, edgeKey)
			continue
		}
		anchors[edgeKey] = edgeAnchors
	}
}

var noteColors = wordSet([]string{lynxmodelerDtos.NoteColorDefault, "blue", "green", "pink", "gray"})

func normalizeNote(note *lynxmodelerDtos.NoteDto) {
	if note.ID == "" {
		note.ID = NewID()
	}
	if !noteColors[note.Color] {
		note.Color = lynxmodelerDtos.NoteColorDefault
	}
	note.Width = max(note.Width, lynxmodelerDtos.NoteMinWidth)
	note.Height = max(note.Height, lynxmodelerDtos.NoteMinHeight)
}

var hexColorPattern = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

func normalizedHexColor(color string) string {
	trimmed := strings.TrimSpace(color)
	if !hexColorPattern.MatchString(trimmed) {
		return ""
	}
	return strings.ToLower(trimmed)
}

func NormalizeModel(model *lynxmodelerDtos.ModelDto) {
	model.Format = lynxmodelerDtos.ModelFormat
	model.Version = lynxmodelerDtos.ModelFormatVersion
	if model.Tables == nil {
		model.Tables = []lynxmodelerDtos.TableDto{}
	}
	if model.Sequences == nil {
		model.Sequences = []lynxmodelerDtos.SequenceDto{}
	}
	if model.Preserved == nil {
		model.Preserved = []lynxmodelerDtos.PreservedObjectDto{}
	}
	if model.Types == nil {
		model.Types = []lynxmodelerDtos.UserTypeDto{}
	}
	if model.Schemas == nil {
		model.Schemas = []string{}
	}
	if model.Notes == nil {
		model.Notes = []lynxmodelerDtos.NoteDto{}
	}
	for noteIndex := range model.Notes {
		normalizeNote(&model.Notes[noteIndex])
	}
	if model.Layout.LineStyle == "" {
		model.Layout.LineStyle = "curved"
	}
	model.EdgeColor = normalizedHexColor(model.EdgeColor)
	if model.Layout.Edges == nil {
		model.Layout.Edges = map[string][]lynxmodelerDtos.PointDto{}
	}
	if model.Layout.Anchors == nil {
		model.Layout.Anchors = map[string]lynxmodelerDtos.EdgeAnchorsDto{}
	}
	normalizeAnchors(model.Layout.Anchors)
	if model.Layout.Positions == nil {
		model.Layout.Positions = map[string]lynxmodelerDtos.PointDto{}
	}
	for tableIndex := range model.Tables {
		table := &model.Tables[tableIndex]
		if table.ID == "" {
			table.ID = NewID()
		}
		if table.Columns == nil {
			table.Columns = []lynxmodelerDtos.ColumnDto{}
		}
		if table.Indexes == nil {
			table.Indexes = []lynxmodelerDtos.IndexDto{}
		}
		if table.Checks == nil {
			table.Checks = []lynxmodelerDtos.CheckConstraintDto{}
		}
		if table.Uniques == nil {
			table.Uniques = []lynxmodelerDtos.UniqueConstraintDto{}
		}
		if table.ForeignKeys == nil {
			table.ForeignKeys = []lynxmodelerDtos.ForeignKeyDto{}
		}
		if table.Rules == nil {
			table.Rules = []lynxmodelerDtos.RuleDto{}
		}
		if table.Excludes == nil {
			table.Excludes = []lynxmodelerDtos.ExcludeConstraintDto{}
		}
		for excludeIndex := range table.Excludes {
			normalizeExclude(&table.Excludes[excludeIndex])
		}
		for foreignKeyIndex := range table.ForeignKeys {
			foreignKey := &table.ForeignKeys[foreignKeyIndex]
			foreignKey.Match = strings.TrimPrefix(strings.ToUpper(strings.TrimSpace(foreignKey.Match)), "MATCH ")
			if foreignKey.Match != lynxmodelerDtos.MatchFull {
				foreignKey.Match = ""
			}
			foreignKey.InitiallyDeferred = foreignKey.InitiallyDeferred && foreignKey.Deferrable
			foreignKey.Color = normalizedHexColor(foreignKey.Color)
		}
		if table.Triggers == nil {
			table.Triggers = []lynxmodelerDtos.TriggerDto{}
		}
		for triggerIndex := range table.Triggers {
			normalizeTrigger(&table.Triggers[triggerIndex])
		}
		for ruleIndex := range table.Rules {
			if table.Rules[ruleIndex].Commands == nil {
				table.Rules[ruleIndex].Commands = []string{}
			}
		}
		for columnIndex := range table.Columns {
			column := &table.Columns[columnIndex]
			if column.ID == "" {
				column.ID = NewID()
			}
			if findUserType(model.Types, column.DataType) != nil {
				column.Length, column.Scale = nil, nil
			}
			if column.Identity && !supportsIdentity(model.Dialect, *column) {
				column.Identity = false
			}
		}
	}
	for typeIndex := range model.Types {
		userType := &model.Types[typeIndex]
		if userType.ID == "" {
			userType.ID = NewID()
		}
		if userType.Values == nil {
			userType.Values = []string{}
		}
		if userType.Attributes == nil {
			userType.Attributes = []lynxmodelerDtos.TypeAttributeDto{}
		}
		for attributeIndex := range userType.Attributes {
			if userType.Attributes[attributeIndex].ID == "" {
				userType.Attributes[attributeIndex].ID = NewID()
			}
		}
	}
	for sequenceIndex := range model.Sequences {
		if model.Sequences[sequenceIndex].ID == "" {
			model.Sequences[sequenceIndex].ID = NewID()
		}
	}
}

func ParseModelFile(content []byte) (lynxmodelerDtos.ModelDto, error) {
	var model lynxmodelerDtos.ModelDto
	if err := json.Unmarshal(content, &model); err != nil || model.Format != lynxmodelerDtos.ModelFormat {
		return model, errInvalidModelFile
	}
	if model.Version > lynxmodelerDtos.ModelFormatVersion {
		return model, errNewerModelVersion.With("version", model.Version)
	}
	if _, supported := DialectByName(model.Dialect); !supported {
		return model, errUnsupportedDialect.With("dialect", model.Dialect)
	}
	NormalizeModel(&model)
	return model, nil
}

func MarshalModelFile(model lynxmodelerDtos.ModelDto) ([]byte, error) {
	if _, supported := DialectByName(model.Dialect); !supported {
		return nil, errUnsupportedDialect.With("dialect", model.Dialect)
	}
	NormalizeModel(&model)
	return json.MarshalIndent(model, "", "  ")
}

func tablesByID(model lynxmodelerDtos.ModelDto) map[string]*lynxmodelerDtos.TableDto {
	tables := make(map[string]*lynxmodelerDtos.TableDto, len(model.Tables))
	for tableIndex := range model.Tables {
		tables[model.Tables[tableIndex].ID] = &model.Tables[tableIndex]
	}
	return tables
}

func findUserType(types []lynxmodelerDtos.UserTypeDto, dataType string) *lynxmodelerDtos.UserTypeDto {
	name := strings.ToLower(strings.TrimSpace(dataType))
	if name == "" {
		return nil
	}
	for typeIndex := range types {
		userType := &types[typeIndex]
		typeName := strings.ToLower(userType.Name)
		if name == typeName || (userType.Schema != "" && name == strings.ToLower(userType.Schema)+"."+typeName) {
			return userType
		}
	}
	return nil
}

func findColumn(table *lynxmodelerDtos.TableDto, name string) *lynxmodelerDtos.ColumnDto {
	for columnIndex := range table.Columns {
		if table.Columns[columnIndex].Name == name {
			return &table.Columns[columnIndex]
		}
	}
	return nil
}

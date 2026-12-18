package lynxmodelerDtos

const (
	ModelFormat           = "lynxmodeler"
	ModelFormatVersion    = 1
	DialectMysql          = "mysql"
	DialectOracle         = "oracle"
	DialectPostgres       = "postgres"
	DefaultPostgresSchema = "public"
	TypeKindEnum          = "enum"
	TypeKindDomain        = "domain"
	TypeKindComposite     = "composite"
	NoteColorDefault      = "yellow"
	NoteMinWidth          = 120
	NoteMinHeight         = 60
	TriggerForEachRow     = "ROW"
	TriggerTimingAfter    = "AFTER"
	TriggerTimingBefore   = "BEFORE"
	TriggerTimingInstead  = "INSTEAD OF"
	MatchFull             = "FULL"
	DefaultExcludeMethod  = "gist"
	TriggerForEachStmt    = "STATEMENT"
)

type PointDto struct {
	X        float64 `json:"x"`
	Y        float64 `json:"y"`
	Rotation float64 `json:"rotation,omitempty"`
}

type EdgeAnchorDto struct {
	Side   string   `json:"side"`
	Offset *float64 `json:"offset"`
}

type EdgeAnchorsDto struct {
	Source *EdgeAnchorDto `json:"source,omitempty"`
	Target *EdgeAnchorDto `json:"target,omitempty"`
}

type DiagramLayoutDto struct {
	KeysOnly  bool                      `json:"keysOnly"`
	LineStyle string                    `json:"lineStyle"`
	Edges     map[string][]PointDto     `json:"edges"`
	Positions map[string]PointDto       `json:"positions"`
	Anchors   map[string]EdgeAnchorsDto `json:"anchors"`
}

type ColumnDto struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	Scale        *int   `json:"scale,omitempty"`
	Length       *int   `json:"length,omitempty"`
	NotNull      bool   `json:"notNull"`
	Comment      string `json:"comment,omitempty"`
	Identity     bool   `json:"identity"`
	DataType     string `json:"dataType"`
	Dimensions   int    `json:"dimensions,omitempty"`
	DefaultValue string `json:"defaultValue,omitempty"`
}

type PrimaryKeyDto struct {
	Name              string   `json:"name"`
	Columns           []string `json:"columns"`
	Comment           string   `json:"comment,omitempty"`
	Deferrable        bool     `json:"deferrable,omitempty"`
	InitiallyDeferred bool     `json:"initiallyDeferred,omitempty"`
}

type UniqueConstraintDto struct {
	Name              string   `json:"name"`
	Columns           []string `json:"columns"`
	Comment           string   `json:"comment,omitempty"`
	Deferrable        bool     `json:"deferrable,omitempty"`
	InitiallyDeferred bool     `json:"initiallyDeferred,omitempty"`
}

type CheckConstraintDto struct {
	Name       string `json:"name"`
	Comment    string `json:"comment,omitempty"`
	Expression string `json:"expression"`
}

type ExcludeElementDto struct {
	Operator   string `json:"operator"`
	Expression string `json:"expression"`
}

type ExcludeConstraintDto struct {
	Name              string              `json:"name"`
	Where             string              `json:"where,omitempty"`
	Method            string              `json:"method,omitempty"`
	Comment           string              `json:"comment,omitempty"`
	Elements          []ExcludeElementDto `json:"elements"`
	Deferrable        bool                `json:"deferrable,omitempty"`
	InitiallyDeferred bool                `json:"initiallyDeferred,omitempty"`
}

type ForeignKeyDto struct {
	Name              string    `json:"name"`
	Color             string    `json:"color,omitempty"`
	Match             string    `json:"match,omitempty"`
	Label             *PointDto `json:"label,omitempty"`
	Columns           []string  `json:"columns"`
	Comment           string    `json:"comment,omitempty"`
	OnDelete          string    `json:"onDelete,omitempty"`
	OnUpdate          string    `json:"onUpdate,omitempty"`
	Deferrable        bool      `json:"deferrable,omitempty"`
	InitiallyDeferred bool      `json:"initiallyDeferred,omitempty"`
	ReferencedTableID string    `json:"referencedTableId"`
	ReferencedColumns []string  `json:"referencedColumns"`
}

type IndexDto struct {
	Name              string   `json:"name"`
	Where             string   `json:"where,omitempty"`
	Method            string   `json:"method,omitempty"`
	Unique            bool     `json:"unique"`
	Columns           []string `json:"columns"`
	Definition        string   `json:"definition,omitempty"`
	CatalogDefinition string   `json:"-"`
}

type TriggerDto struct {
	Name              string   `json:"name"`
	Body              string   `json:"body,omitempty"`
	Events            []string `json:"events"`
	Timing            string   `json:"timing"`
	ForEach           string   `json:"forEach"`
	Columns           []string `json:"columns"`
	Comment           string   `json:"comment,omitempty"`
	OldTable          string   `json:"oldTable,omitempty"`
	NewTable          string   `json:"newTable,omitempty"`
	Function          string   `json:"function,omitempty"`
	Arguments         []string `json:"arguments"`
	Condition         string   `json:"condition,omitempty"`
	Constraint        bool     `json:"constraint,omitempty"`
	Deferrable        bool     `json:"deferrable,omitempty"`
	InitiallyDeferred bool     `json:"initiallyDeferred,omitempty"`
	ReferencedTableID string   `json:"referencedTableId,omitempty"`
}

type RuleDto struct {
	Name      string   `json:"name"`
	Event     string   `json:"event"`
	Instead   bool     `json:"instead"`
	Comment   string   `json:"comment,omitempty"`
	Commands  []string `json:"commands"`
	Condition string   `json:"condition,omitempty"`
}

type TableDto struct {
	ID          string                 `json:"id"`
	Name        string                 `json:"name"`
	Schema      string                 `json:"schema"`
	Comment     string                 `json:"comment,omitempty"`
	Columns     []ColumnDto            `json:"columns"`
	Indexes     []IndexDto             `json:"indexes"`
	Checks      []CheckConstraintDto   `json:"checks"`
	Rules       []RuleDto              `json:"rules"`
	Uniques     []UniqueConstraintDto  `json:"uniques"`
	Excludes    []ExcludeConstraintDto `json:"excludes"`
	Triggers    []TriggerDto           `json:"triggers"`
	PrimaryKey  *PrimaryKeyDto         `json:"primaryKey,omitempty"`
	ForeignKeys []ForeignKeyDto        `json:"foreignKeys"`
}

type SequenceDto struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Cycle     bool   `json:"cycle"`
	Cache     int64  `json:"cache,omitempty"`
	Start     int64  `json:"start"`
	Schema    string `json:"schema"`
	MinValue  string `json:"minValue,omitempty"`
	MaxValue  string `json:"maxValue,omitempty"`
	Increment int64  `json:"increment"`
}

type TypeAttributeDto struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Scale    *int   `json:"scale,omitempty"`
	Length   *int   `json:"length,omitempty"`
	DataType string `json:"dataType"`
}

type UserTypeDto struct {
	ID           string             `json:"id"`
	Kind         string             `json:"kind"`
	Name         string             `json:"name"`
	Check        string             `json:"check,omitempty"`
	Scale        *int               `json:"scale,omitempty"`
	Length       *int               `json:"length,omitempty"`
	Schema       string             `json:"schema"`
	Values       []string           `json:"values"`
	NotNull      bool               `json:"notNull"`
	Comment      string             `json:"comment,omitempty"`
	BaseType     string             `json:"baseType,omitempty"`
	Attributes   []TypeAttributeDto `json:"attributes"`
	DefaultValue string             `json:"defaultValue,omitempty"`
}

type NoteDto struct {
	X      float64 `json:"x"`
	Y      float64 `json:"y"`
	ID     string  `json:"id"`
	Text   string  `json:"text"`
	Color  string  `json:"color"`
	Width    float64 `json:"width"`
	Height   float64 `json:"height"`
	Rotation float64 `json:"rotation,omitempty"`
}

type PreservedObjectDto struct {
	Kind       string `json:"kind"`
	Name       string `json:"name"`
	Schema     string `json:"schema,omitempty"`
	Definition string `json:"definition,omitempty"`
}

type ModelDto struct {
	Name      string               `json:"name"`
	Format    string               `json:"format"`
	Version   int                  `json:"version"`
	Dialect   string               `json:"dialect"`
	Types     []UserTypeDto        `json:"types"`
	Tables    []TableDto           `json:"tables"`
	Notes     []NoteDto            `json:"notes"`
	Layout    DiagramLayoutDto     `json:"layout"`
	Schemas   []string             `json:"schemas"`
	Sequences []SequenceDto        `json:"sequences"`
	Preserved []PreservedObjectDto `json:"preserved"`
	EdgeColor string               `json:"edgeColor,omitempty"`
}

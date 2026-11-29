package lynxmodelerDtos

const (
	ModelFormat           = "lynxmodeler"
	ModelFormatVersion    = 1
	DialectOracle         = "oracle"
	DialectPostgres       = "postgres"
	DefaultPostgresSchema = "public"
	TypeKindEnum          = "enum"
	TypeKindDomain        = "domain"
	TypeKindComposite     = "composite"
)

type PointDto struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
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
	Name    string   `json:"name"`
	Columns []string `json:"columns"`
}

type UniqueConstraintDto struct {
	Name    string   `json:"name"`
	Columns []string `json:"columns"`
}

type CheckConstraintDto struct {
	Name       string `json:"name"`
	Expression string `json:"expression"`
}

type ForeignKeyDto struct {
	Name              string   `json:"name"`
	Columns           []string `json:"columns"`
	OnDelete          string   `json:"onDelete,omitempty"`
	OnUpdate          string   `json:"onUpdate,omitempty"`
	ReferencedTableID string   `json:"referencedTableId"`
	ReferencedColumns []string `json:"referencedColumns"`
}

type IndexDto struct {
	Name    string   `json:"name"`
	Method  string   `json:"method,omitempty"`
	Unique  bool     `json:"unique"`
	Columns []string `json:"columns"`
}

type TableDto struct {
	ID          string                `json:"id"`
	Name        string                `json:"name"`
	Schema      string                `json:"schema"`
	Comment     string                `json:"comment,omitempty"`
	Columns     []ColumnDto           `json:"columns"`
	Indexes     []IndexDto            `json:"indexes"`
	Checks      []CheckConstraintDto  `json:"checks"`
	Uniques     []UniqueConstraintDto `json:"uniques"`
	PrimaryKey  *PrimaryKeyDto        `json:"primaryKey,omitempty"`
	ForeignKeys []ForeignKeyDto       `json:"foreignKeys"`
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
	Layout    DiagramLayoutDto     `json:"layout"`
	Schemas   []string             `json:"schemas"`
	Sequences []SequenceDto        `json:"sequences"`
	Preserved []PreservedObjectDto `json:"preserved"`
}

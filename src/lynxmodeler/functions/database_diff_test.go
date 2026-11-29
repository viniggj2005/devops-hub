package lynxmodelerFunctions

import (
	"strings"
	"testing"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

func TestParsePostgresType(test *testing.T) {
	cases := []struct {
		formatted  string
		name       string
		length     int
		scale      int
		dimensions int
	}{
		{formatted: "character varying(255)", name: "varchar", length: 255},
		{formatted: "numeric(10,2)", name: "numeric", length: 10, scale: 2},
		{formatted: "timestamp(3) without time zone", name: "timestamp", length: 3},
		{formatted: "timestamp with time zone", name: "timestamptz"},
		{formatted: "integer[]", name: "integer", dimensions: 1},
		{formatted: "bit varying(8)", name: "varbit", length: 8},
	}
	for _, testCase := range cases {
		parsed := parsePostgresType(testCase.formatted)
		if parsed.name != testCase.name || parsed.dimensions != testCase.dimensions {
			test.Errorf("%q: got %q dims %d", testCase.formatted, parsed.name, parsed.dimensions)
		}
		if (testCase.length == 0) != (parsed.length == nil) || (parsed.length != nil && *parsed.length != testCase.length) {
			test.Errorf("%q: unexpected length %v", testCase.formatted, parsed.length)
		}
		if (testCase.scale == 0) != (parsed.scale == nil) || (parsed.scale != nil && *parsed.scale != testCase.scale) {
			test.Errorf("%q: unexpected scale %v", testCase.formatted, parsed.scale)
		}
	}
}

func databaseCopyOf(model lynxmodelerDtos.ModelDto) lynxmodelerDtos.ModelDto {
	database := cloneModel(model)
	tableIDs := map[string]string{}
	for tableIndex := range database.Tables {
		table := &database.Tables[tableIndex]
		tableIDs[table.ID] = NewID()
		table.ID = tableIDs[table.ID]
		for columnIndex := range table.Columns {
			table.Columns[columnIndex].ID = NewID()
		}
	}
	for tableIndex := range database.Tables {
		for foreignKeyIndex := range database.Tables[tableIndex].ForeignKeys {
			foreignKey := &database.Tables[tableIndex].ForeignKeys[foreignKeyIndex]
			foreignKey.ReferencedTableID = tableIDs[foreignKey.ReferencedTableID]
		}
	}
	for typeIndex := range database.Types {
		database.Types[typeIndex].ID = NewID()
	}
	return database
}

func TestAlignDatabaseModelWithoutChanges(test *testing.T) {
	model := modelWithTypes()
	database := databaseCopyOf(model)
	database.Tables[1].Columns[2].DataType = "public.order_status"
	database.Tables[0].PrimaryKey.Name = "customer_pkey"
	aligned := AlignDatabaseModel(database, model, lynxmodelerDtos.DatabaseDiffOptionsDto{})
	diff, err := DiffModels(aligned, model)
	if err != nil {
		test.Fatal(err)
	}
	if len(diff.Changes) != 0 {
		test.Fatalf("expected no changes, got %+v\n%s", diff.Changes, diff.Sql)
	}
}

func TestAlignDatabaseModelDetectsChanges(test *testing.T) {
	model := modelWithTypes()
	database := databaseCopyOf(model)
	database.Tables = append(database.Tables, lynxmodelerDtos.TableDto{
		ID: "legacy", Name: "legacy", Schema: "public",
		Columns: []lynxmodelerDtos.ColumnDto{{ID: "l1", Name: "id", DataType: "integer"}},
	})
	database.Tables[1].Columns = database.Tables[1].Columns[:2]
	database.Tables[0].Columns = append(database.Tables[0].Columns, lynxmodelerDtos.ColumnDto{ID: "x1", Name: "old_column", DataType: "text"})

	aligned := AlignDatabaseModel(database, model, lynxmodelerDtos.DatabaseDiffOptionsDto{})
	diff, err := DiffModels(aligned, model)
	if err != nil {
		test.Fatal(err)
	}
	expectFragments(test, diff.Sql, []string{
		"DROP TABLE public.legacy",
		"ALTER TABLE public.customer DROP COLUMN old_column",
		"ALTER TABLE public.orders ADD COLUMN status order_status",
	})

	kept := AlignDatabaseModel(database, model, lynxmodelerDtos.DatabaseDiffOptionsDto{KeepMissing: true})
	keptDiff, err := DiffModels(kept, model)
	if err != nil {
		test.Fatal(err)
	}
	if strings.Contains(keptDiff.Sql, "DROP") {
		test.Errorf("keepMissing should not drop anything:\n%s", keptDiff.Sql)
	}
	expectFragments(test, keptDiff.Sql, []string{"ALTER TABLE public.orders ADD COLUMN status order_status"})
}

func TestNormalizedDefaultIgnoresCasts(test *testing.T) {
	pairs := [][2]string{
		{"'active'::character varying", "'active'"},
		{"now()", "CURRENT_TIMESTAMP"},
		{"(0)::numeric", "0"},
	}
	for _, pair := range pairs {
		if normalizedDefault(pair[0]) != normalizedDefault(pair[1]) {
			test.Errorf("%q and %q should be equivalent (%q vs %q)", pair[0], pair[1], normalizedDefault(pair[0]), normalizedDefault(pair[1]))
		}
	}
	if normalizedExpression("CHECK ((price > (0)::numeric))") != normalizedExpression("CHECK (price > 0)") {
		test.Error("check expressions should be equivalent")
	}
}

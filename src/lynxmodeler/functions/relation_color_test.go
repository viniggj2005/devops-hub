package lynxmodelerFunctions

import (
	"testing"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

func TestRelationColorRoundTrip(test *testing.T) {
	model, _, err := ImportPgModeler([]byte(notesFixture), "")
	if err != nil {
		test.Fatal(err)
	}
	model.Tables[1].ForeignKeys[0].Color = "#3B82F6"
	NormalizeModel(&model)
	if color := model.Tables[1].ForeignKeys[0].Color; color != "#3b82f6" {
		test.Fatalf("colors must be normalized to lowercase hex, got %q", color)
	}
	exported, err := ExportPgModeler(model, nil)
	if err != nil {
		test.Fatal(err)
	}
	expectFragments(test, string(exported), []string{`custom-color="#3b82f6"`})
	imported, _, err := ImportPgModeler(exported, "")
	if err != nil {
		test.Fatal(err)
	}
	if color := imported.Tables[1].ForeignKeys[0].Color; color != "#3b82f6" {
		test.Errorf("relation color lost on the round trip, got %q", color)
	}

	invalid := lynxmodelerDtos.ModelDto{Name: "x", Dialect: lynxmodelerDtos.DialectPostgres, Tables: []lynxmodelerDtos.TableDto{{
		ID: "t", Name: "t", ForeignKeys: []lynxmodelerDtos.ForeignKeyDto{{Name: "fk", Color: "blue"}},
	}}}
	NormalizeModel(&invalid)
	if invalid.Tables[0].ForeignKeys[0].Color != "" {
		test.Errorf("invalid colors must be dropped, got %q", invalid.Tables[0].ForeignKeys[0].Color)
	}
}

func TestDefaultEdgeColorIsNormalized(test *testing.T) {
	cases := map[string]string{"#4F46E5": "#4f46e5", "indigo": "", "": ""}
	for input, expected := range cases {
		model := lynxmodelerDtos.ModelDto{Name: "x", Dialect: lynxmodelerDtos.DialectPostgres, EdgeColor: input}
		NormalizeModel(&model)
		if model.EdgeColor != expected {
			test.Errorf("edge color %q: expected %q, got %q", input, expected, model.EdgeColor)
		}
	}
}

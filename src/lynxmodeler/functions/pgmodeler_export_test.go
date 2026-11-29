package lynxmodelerFunctions

import (
	"os"
	"sort"
	"strings"
	"testing"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

func modelSignature(model lynxmodelerDtos.ModelDto) []string {
	tables := tablesByID(model)
	lines := []string{}
	for _, table := range model.Tables {
		prefix := table.Schema + "." + table.Name
		lines = append(lines, prefix+" comment="+table.Comment)
		for _, column := range table.Columns {
			lines = append(lines, prefix+"."+column.Name+" "+columnSignature(column))
		}
		if table.PrimaryKey != nil {
			lines = append(lines, prefix+" pk "+table.PrimaryKey.Name+" "+strings.Join(table.PrimaryKey.Columns, ","))
		}
		for _, unique := range table.Uniques {
			lines = append(lines, prefix+" uq "+unique.Name+" "+strings.Join(unique.Columns, ","))
		}
		for _, check := range table.Checks {
			lines = append(lines, prefix+" ck "+check.Name+" "+check.Expression)
		}
		for _, foreignKey := range table.ForeignKeys {
			referenced := tables[foreignKey.ReferencedTableID]
			lines = append(lines, prefix+" fk "+foreignKey.Name+" "+strings.Join(foreignKey.Columns, ",")+" -> "+referenced.Schema+"."+referenced.Name+
				" "+strings.Join(foreignKey.ReferencedColumns, ",")+" "+normalizedAction(foreignKey.OnDelete)+"/"+normalizedAction(foreignKey.OnUpdate))
		}
		for _, index := range table.Indexes {
			lines = append(lines, prefix+" idx "+index.Name+" "+strings.Join(index.Columns, ",")+" "+strings.ToLower(index.Method))
		}
		if position, found := model.Layout.Positions[table.ID]; found {
			lines = append(lines, prefix+" at "+formatCoordinate(position.X)+","+formatCoordinate(position.Y))
		}
	}
	for _, userType := range model.Types {
		lines = append(lines, "type "+userType.Schema+"."+userType.Name+" "+userType.Kind+" "+strings.Join(userType.Values, ","))
	}
	sort.Strings(lines)
	return lines
}

func columnSignature(column lynxmodelerDtos.ColumnDto) string {
	signature := postgresDialect.FormatType(column)
	if column.NotNull {
		signature += " NOT NULL"
	}
	if column.Identity {
		signature += " IDENTITY"
	}
	return signature + " default=" + column.DefaultValue + " comment=" + column.Comment
}

func assertRoundTrip(test *testing.T, content []byte) {
	test.Helper()
	imported, _, err := ImportPgModeler(content, "")
	if err != nil {
		test.Fatal(err)
	}
	exported, err := ExportPgModeler(imported, content)
	if err != nil {
		test.Fatal(err)
	}
	reimported, _, err := ImportPgModeler(exported, "")
	if err != nil {
		test.Fatalf("exported file could not be imported again: %v\n%s", err, exported)
	}
	before, after := modelSignature(imported), modelSignature(reimported)
	if strings.Join(before, "\n") != strings.Join(after, "\n") {
		missing, extra := []string{}, []string{}
		afterSet, beforeSet := wordSet(after), wordSet(before)
		for _, line := range before {
			if !afterSet[line] {
				missing = append(missing, line)
			}
		}
		for _, line := range after {
			if !beforeSet[line] {
				extra = append(extra, line)
			}
		}
		test.Fatalf("round trip changed the model\nmissing:\n%s\nextra:\n%s", strings.Join(missing, "\n"), strings.Join(extra, "\n"))
	}
	if len(imported.Preserved) != len(reimported.Preserved) {
		test.Errorf("preserved objects changed from %d to %d", len(imported.Preserved), len(reimported.Preserved))
	}
}

func TestExportPgModelerRoundTrip(test *testing.T) {
	assertRoundTrip(test, []byte(pgModelerSchemaSample))
}

func TestExportPgModelerKeepsHeader(test *testing.T) {
	exported, err := ExportPgModeler(mustImport(test, pgModelerSchemaSample), []byte(pgModelerSchemaSample))
	if err != nil {
		test.Fatal(err)
	}
	header := readPgModelerHeader([]byte(pgModelerSchemaSample))
	if header.database == "" || !strings.Contains(string(exported), header.database) {
		test.Errorf("expected the original database element to be kept\n%s", exported)
	}
}

func mustImport(test *testing.T, content string) lynxmodelerDtos.ModelDto {
	test.Helper()
	model, _, err := ImportPgModeler([]byte(content), "")
	if err != nil {
		test.Fatal(err)
	}
	return model
}

func TestExportPgModelerRealFile(test *testing.T) {
	path := os.Getenv("LYNX_TEST_DBM")
	if path == "" {
		test.Skip("LYNX_TEST_DBM not set")
	}
	content, err := os.ReadFile(path)
	if err != nil {
		test.Fatal(err)
	}
	assertRoundTrip(test, content)
}

package lynxmodelerFunctions

import (
	"strings"
	"testing"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

func webhookModel() lynxmodelerDtos.ModelDto {
	model := lynxmodelerDtos.ModelDto{
		Name:    "whats",
		Dialect: lynxmodelerDtos.DialectPostgres,
		Types:   []lynxmodelerDtos.UserTypeDto{{ID: "t1", Kind: lynxmodelerDtos.TypeKindEnum, Name: "webhook_logs_status", Schema: "whats_manager", Values: []string{"pending", "sent"}}},
		Tables: []lynxmodelerDtos.TableDto{{
			ID: "w", Name: "webhook_logs", Schema: "whats_manager",
			Columns: []lynxmodelerDtos.ColumnDto{
				{ID: "c1", Name: "id", DataType: "integer", NotNull: true, Identity: true},
				{ID: "c2", Name: "error_code", DataType: "integer", Length: intValue(255)},
				{ID: "c3", Name: "status", DataType: "whats_manager.webhook_logs_status", DefaultValue: "'pending'", NotNull: true},
				{ID: "c4", Name: "next_attempt_at", DataType: "timestamptz"},
			},
			PrimaryKey: &lynxmodelerDtos.PrimaryKeyDto{Name: "webhook_logs_pk", Columns: []string{"id"}},
			Indexes: []lynxmodelerDtos.IndexDto{
				{Name: "webhook_logs_pending_idx", Columns: []string{"next_attempt_at"}, Where: "status = 'pending'"},
				{Name: "webhook_logs_day_idx", Definition: "CREATE INDEX webhook_logs_day_idx ON whats_manager.webhook_logs (date_trunc('day', next_attempt_at));"},
			},
		}},
	}
	NormalizeModel(&model)
	return model
}

func TestLengthIsIgnoredForTypesWithoutSize(test *testing.T) {
	model := webhookModel()
	sql, err := GenerateDdl(model)
	if err != nil {
		test.Fatal(err)
	}
	if strings.Contains(sql, "integer(255)") {
		test.Errorf("integer must never receive a length\n%s", sql)
	}
	base := webhookModel()
	base.Tables[0].Columns[1].Length = nil
	diff, err := DiffModels(base, model)
	if err != nil {
		test.Fatal(err)
	}
	if len(diff.Changes) > 0 {
		test.Errorf("a length on integer is not a real change: %+v\n%s", diff.Changes, diff.Sql)
	}
	issues, _ := ValidateModel(model)
	if !hasIssue(issues, "lengthIgnored") {
		test.Errorf("the ignored length must be reported: %+v", issues)
	}
	alias := lynxmodelerDtos.ColumnDto{DataType: "int4", Length: intValue(11)}
	if formatted := postgresDialect.FormatType(alias); formatted != "int4" {
		test.Errorf("aliases of sizeless types must drop the length too, got %q", formatted)
	}
}

func TestEnumDefaultMustBeQuoted(test *testing.T) {
	model := webhookModel()
	model.Tables[0].Columns[2].DefaultValue = "pending"
	issues, _ := ValidateModel(model)
	if !hasIssue(issues, "enumDefaultUnquoted") {
		test.Errorf("an unquoted enum value as default must be an error: %+v", issues)
	}
	quoted, _ := ValidateModel(webhookModel())
	if hasIssue(quoted, "enumDefaultUnquoted") {
		test.Errorf("a quoted enum default is valid: %+v", quoted)
	}
}

func TestPartialAndCustomIndexes(test *testing.T) {
	sql, err := GenerateDdl(webhookModel())
	if err != nil {
		test.Fatal(err)
	}
	expectFragments(test, sql, []string{
		"CREATE INDEX webhook_logs_pending_idx ON whats_manager.webhook_logs (next_attempt_at) WHERE status = 'pending';",
		"CREATE INDEX webhook_logs_day_idx ON whats_manager.webhook_logs (date_trunc('day', next_attempt_at));",
	})
	if strings.Contains(sql, ");;") {
		test.Errorf("the custom definition semicolon must not be doubled\n%s", sql)
	}

	preview, err := IndexStatement(lynxmodelerDtos.DialectPostgres, webhookModel().Tables[0], webhookModel().Tables[0].Indexes[0])
	if err != nil || preview != "CREATE INDEX webhook_logs_pending_idx ON whats_manager.webhook_logs (next_attempt_at) WHERE status = 'pending';" {
		test.Errorf("unexpected index preview %q (%v)", preview, err)
	}

	current := webhookModel()
	current.Tables[0].Indexes[0].Where = "status = 'sent'"
	current.Tables[0].Indexes[1].Definition = "CREATE INDEX webhook_logs_day_idx ON whats_manager.webhook_logs (date_trunc('hour', next_attempt_at))"
	diff, err := DiffModels(webhookModel(), current)
	if err != nil {
		test.Fatal(err)
	}
	expectFragments(test, diff.Sql, []string{
		"DROP INDEX whats_manager.webhook_logs_pending_idx;",
		"WHERE status = 'sent';",
		"DROP INDEX whats_manager.webhook_logs_day_idx;",
		"date_trunc('hour', next_attempt_at)",
	})
}

func TestAlignIndexesWithCatalog(test *testing.T) {
	model := webhookModel()
	database := webhookModel()
	database.Tables[0].Indexes = []lynxmodelerDtos.IndexDto{
		{Name: "webhook_logs_pending_idx", Columns: []string{"next_attempt_at"}, Where: "status = 'pending'::whats_manager.webhook_logs_status"},
		{
			Name:              "webhook_logs_day_idx",
			Columns:           []string{"date_trunc('day'::text, next_attempt_at)"},
			CatalogDefinition: "CREATE INDEX webhook_logs_day_idx ON whats_manager.webhook_logs USING btree (date_trunc('day'::text, next_attempt_at))",
		},
	}
	aligned := AlignDatabaseModel(database, model, lynxmodelerDtos.DatabaseDiffOptionsDto{})
	diff, err := DiffModels(aligned, model)
	if err != nil {
		test.Fatal(err)
	}
	if len(diff.Changes) > 0 {
		test.Errorf("the catalog forms of the same indexes must not be changes: %+v\n%s", diff.Changes, diff.Sql)
	}
}

func TestValidateIndexes(test *testing.T) {
	model := mysqlModel()
	model.Tables[1].Indexes = append(model.Tables[1].Indexes,
		lynxmodelerDtos.IndexDto{Name: "order_open_idx", Columns: []string{"status"}, Where: "status = 'open'"},
		lynxmodelerDtos.IndexDto{Name: "order_custom_idx", Definition: "CREATE INDEX other_name ON `order` (total)"},
		lynxmodelerDtos.IndexDto{Name: "order_empty_idx"},
	)
	issues, _ := ValidateModel(model)
	for _, code := range []string{"partialIndexUnsupported", "indexDefinitionName", "indexWithoutColumns"} {
		if !hasIssue(issues, code) {
			test.Errorf("expected issue %s, got %+v", code, issues)
		}
	}
}

func TestPgModelerIndexPredicateRoundTrip(test *testing.T) {
	model := webhookModel()
	exported, err := ExportPgModeler(model, nil)
	if err != nil {
		test.Fatal(err)
	}
	expectFragments(test, string(exported), []string{
		"<predicate> <![CDATA[status = 'pending']]> </predicate>",
		`<genericsql name="webhook_logs_day_idx_sql">`,
	})
	imported, _, err := ImportPgModeler(exported, "whats")
	if err != nil {
		test.Fatal(err)
	}
	if indexes := imported.Tables[0].Indexes; len(indexes) != 1 || indexes[0].Where != "status = 'pending'" {
		test.Errorf("the partial index predicate was lost: %+v", indexes)
	}
}

func TestTimePrecisionAboveDialectLimitIsReported(test *testing.T) {
	model := webhookModel()
	model.Tables[0].Columns[1].Length = nil
	issues, _ := ValidateModel(model)
	if hasIssue(issues, "timePrecisionTooHigh") {
		test.Errorf("a timestamptz without precision must be valid: %+v", issues)
	}
	model.Tables[0].Columns[3].Length = intValue(6)
	issues, _ = ValidateModel(model)
	if hasIssue(issues, "timePrecisionTooHigh") {
		test.Errorf("timestamptz(6) is within the PostgreSQL limit: %+v", issues)
	}
	model.Tables[0].Columns[3].Length = intValue(255)
	issues, _ = ValidateModel(model)
	if !hasIssue(issues, "timePrecisionTooHigh") {
		test.Errorf("timestamptz(255) must be reported: %+v", issues)
	}
}

func TestLengthIsDroppedForUserTypeColumns(test *testing.T) {
	model := webhookModel()
	model.Tables[0].Columns[2].Length = intValue(255)
	sql, err := GenerateDdl(model)
	if err != nil {
		test.Fatal(err)
	}
	if strings.Contains(sql, "webhook_logs_status(255)") {
		test.Errorf("an enum column must never receive a length\n%s", sql)
	}
	diff, err := DiffModels(webhookModel(), model)
	if err != nil {
		test.Fatal(err)
	}
	if len(diff.Changes) > 0 {
		test.Errorf("a length on an enum column is not a real change: %+v\n%s", diff.Changes, diff.Sql)
	}
}

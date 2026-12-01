package lynxmodelerFunctions

import (
	"strings"
	"testing"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

func bookingModel() lynxmodelerDtos.ModelDto {
	model := lynxmodelerDtos.ModelDto{
		Name:    "hotel",
		Dialect: lynxmodelerDtos.DialectPostgres,
		Tables: []lynxmodelerDtos.TableDto{
			{
				ID: "room", Name: "room", Schema: "public",
				Columns:    []lynxmodelerDtos.ColumnDto{{ID: "r1", Name: "id", DataType: "bigint", NotNull: true}},
				PrimaryKey: &lynxmodelerDtos.PrimaryKeyDto{Name: "room_pk", Columns: []string{"id"}, Comment: "Quarto"},
			},
			{
				ID: "booking", Name: "booking", Schema: "public",
				Columns: []lynxmodelerDtos.ColumnDto{
					{ID: "b1", Name: "id", DataType: "bigint", NotNull: true},
					{ID: "b2", Name: "room_id", DataType: "bigint", NotNull: true},
					{ID: "b3", Name: "during", DataType: "tstzrange", NotNull: true},
					{ID: "b4", Name: "code", DataType: "varchar", Length: intValue(20)},
					{ID: "b5", Name: "canceled", DataType: "boolean"},
				},
				PrimaryKey: &lynxmodelerDtos.PrimaryKeyDto{Name: "booking_pk", Columns: []string{"id"}},
				Uniques:    []lynxmodelerDtos.UniqueConstraintDto{{Name: "booking_code_uq", Columns: []string{"code"}, Deferrable: true, InitiallyDeferred: true}},
				Checks:     []lynxmodelerDtos.CheckConstraintDto{{Name: "booking_code_ck", Expression: "code <> ''", Comment: "Código não vazio"}},
				Excludes: []lynxmodelerDtos.ExcludeConstraintDto{{
					Name:     "booking_no_overlap",
					Where:    "NOT canceled",
					Elements: []lynxmodelerDtos.ExcludeElementDto{{Expression: "room_id", Operator: "="}, {Expression: "during", Operator: "&&"}},
				}},
				ForeignKeys: []lynxmodelerDtos.ForeignKeyDto{{
					Name: "booking_room_fk", Columns: []string{"room_id"}, ReferencedTableID: "room", ReferencedColumns: []string{"id"},
					Match: "FULL", Deferrable: true, Comment: "Quarto da reserva",
				}},
				Triggers: []lynxmodelerDtos.TriggerDto{
					{Name: "booking_check", Timing: "AFTER", Events: []string{"INSERT"}, Function: "public.check_booking", Constraint: true, Deferrable: true, InitiallyDeferred: true, ReferencedTableID: "room"},
					{Name: "booking_audit", Timing: "AFTER", ForEach: "STATEMENT", Events: []string{"UPDATE"}, Function: "public.audit_booking", OldTable: "old_rows", NewTable: "new_rows"},
				},
			},
		},
	}
	NormalizeModel(&model)
	return model
}

func TestGenerateConstraintOptions(test *testing.T) {
	sql, err := GenerateDdl(bookingModel())
	if err != nil {
		test.Fatal(err)
	}
	expectFragments(test, sql, []string{
		"CONSTRAINT booking_code_uq UNIQUE (code) DEFERRABLE INITIALLY DEFERRED",
		"CONSTRAINT booking_no_overlap EXCLUDE USING gist (room_id WITH =, during WITH &&) WHERE (NOT canceled)",
		"COMMENT ON CONSTRAINT room_pk ON public.room IS 'Quarto';",
		"COMMENT ON CONSTRAINT booking_code_ck ON public.booking IS 'Código não vazio';",
		"REFERENCES public.room (id) MATCH FULL DEFERRABLE;",
		"COMMENT ON CONSTRAINT booking_room_fk ON public.booking IS 'Quarto da reserva';",
		"CREATE CONSTRAINT TRIGGER booking_check\n  AFTER INSERT ON public.booking\n  FROM public.room\n  DEFERRABLE INITIALLY DEFERRED\n  FOR EACH ROW\n  EXECUTE FUNCTION public.check_booking();",
		"CREATE TRIGGER booking_audit\n  AFTER UPDATE ON public.booking\n  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows\n  FOR EACH STATEMENT",
	})
	issues, _ := ValidateModel(bookingModel())
	for _, issue := range issues {
		if issue.Severity == lynxmodelerDtos.SeverityError {
			test.Errorf("unexpected error: %+v", issue)
		}
	}
}

func TestDiffConstraintOptions(test *testing.T) {
	base := bookingModel()
	current := bookingModel()
	booking := &current.Tables[1]
	booking.ForeignKeys[0].Match = ""
	booking.Uniques[0].InitiallyDeferred = false
	booking.Excludes[0].Where = ""
	booking.Checks[0].Comment = "Outro comentário"
	booking.Triggers[1].NewTable = ""
	NormalizeModel(&current)
	diff, err := DiffModels(base, current)
	if err != nil {
		test.Fatal(err)
	}
	expectFragments(test, diff.Sql, []string{
		"ALTER TABLE public.booking DROP CONSTRAINT booking_room_fk;",
		"REFERENCES public.room (id) DEFERRABLE;",
		"ALTER TABLE public.booking DROP CONSTRAINT booking_code_uq;",
		"ADD CONSTRAINT booking_code_uq UNIQUE (code) DEFERRABLE;",
		"ALTER TABLE public.booking DROP CONSTRAINT booking_no_overlap;",
		"ADD CONSTRAINT booking_no_overlap EXCLUDE USING gist (room_id WITH =, during WITH &&);",
		"COMMENT ON CONSTRAINT booking_code_ck ON public.booking IS 'Outro comentário';",
		"DROP TRIGGER booking_audit ON public.booking;",
		"REFERENCING OLD TABLE AS old_rows\n",
	})
	unchanged, _ := DiffModels(bookingModel(), bookingModel())
	if len(unchanged.Changes) > 0 {
		test.Errorf("identical models must not differ: %+v", unchanged.Changes)
	}
}

func TestValidateConstraintOptions(test *testing.T) {
	model := bookingModel()
	booking := &model.Tables[1]
	booking.Excludes = append(booking.Excludes, lynxmodelerDtos.ExcludeConstraintDto{Name: "booking_empty_ex"})
	booking.Triggers = append(booking.Triggers,
		lynxmodelerDtos.TriggerDto{Name: "bad_constraint", Timing: "BEFORE", Events: []string{"INSERT"}, Function: "f", Constraint: true},
		lynxmodelerDtos.TriggerDto{Name: "bad_transition", Timing: "BEFORE", Events: []string{"INSERT", "DELETE"}, Function: "f", OldTable: "old_rows"},
	)
	NormalizeModel(&model)
	issues, _ := ValidateModel(model)
	for _, code := range []string{"excludeElementsRequired", "constraintTriggerShape", "transitionTablesTiming", "transitionTablesEvents"} {
		if !hasIssue(issues, code) {
			test.Errorf("expected issue %s, got %+v", code, issues)
		}
	}

	mysql, conversionIssues, err := ConvertModel(bookingModel(), lynxmodelerDtos.DialectMysql)
	if err != nil {
		test.Fatal(err)
	}
	for _, code := range []string{"excludeRemoved", "deferrableRemoved", "matchRemoved"} {
		if !hasIssue(conversionIssues, code) {
			test.Errorf("expected conversion issue %s, got %+v", code, conversionIssues)
		}
	}
	mysqlIssues, _ := ValidateModel(mysql)
	for _, code := range []string{"deferrableUnsupported", "matchUnsupported", "excludeUnsupported"} {
		if hasIssue(mysqlIssues, code) {
			test.Errorf("the conversion must clear %s: %+v", code, mysqlIssues)
		}
	}
}

func TestParseExcludeDefinition(test *testing.T) {
	exclude, parsed := parseExcludeDefinition("EXCLUDE USING gist (room_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&) WHERE ((NOT canceled)) DEFERRABLE")
	if !parsed || exclude.Method != "gist" || len(exclude.Elements) != 2 || exclude.Where != "(NOT canceled)" {
		test.Fatalf("unexpected exclude: %+v", exclude)
	}
	if exclude.Elements[1].Expression != "tstzrange(starts_at, ends_at, '[)')" || exclude.Elements[1].Operator != "&&" {
		test.Errorf("unexpected element: %+v", exclude.Elements[1])
	}
}

func TestAlignConstraintOptionsWithCatalog(test *testing.T) {
	model := bookingModel()
	database := bookingModel()
	booking := &database.Tables[1]
	booking.Excludes[0].Where = "(NOT canceled)"
	booking.Excludes[0].Name = "booking_no_overlap"
	aligned := AlignDatabaseModel(database, model, lynxmodelerDtos.DatabaseDiffOptionsDto{})
	diff, err := DiffModels(aligned, model)
	if err != nil {
		test.Fatal(err)
	}
	if len(diff.Changes) > 0 {
		test.Errorf("the catalog form of the same constraints must not differ: %+v\n%s", diff.Changes, diff.Sql)
	}
}

func TestPgModelerConstraintOptionsRoundTrip(test *testing.T) {
	model := bookingModel()
	model.Preserved = []lynxmodelerDtos.PreservedObjectDto{
		{Kind: "function", Name: "check_booking", Schema: "public", Definition: `<function name="check_booking"></function>`},
		{Kind: "function", Name: "audit_booking", Schema: "public", Definition: `<function name="audit_booking"></function>`},
	}
	exported, err := ExportPgModeler(model, nil)
	if err != nil {
		test.Fatal(err)
	}
	xml := string(exported)
	expectFragments(test, xml, []string{
		`comparison-type="MATCH FULL"`,
		`deferrable="true" defer-type="INITIALLY DEFERRED"`,
		`<genericsql name="booking_no_overlap_sql">`,
		`constraint="true"`,
		`ref-table="public.room"`,
		`old-table-name="old_rows" new-table-name="new_rows"`,
	})
	imported, _, err := ImportPgModeler(exported, "hotel")
	if err != nil {
		test.Fatal(err)
	}
	var booking *lynxmodelerDtos.TableDto
	for tableIndex := range imported.Tables {
		if imported.Tables[tableIndex].Name == "booking" {
			booking = &imported.Tables[tableIndex]
		}
	}
	if booking == nil {
		test.Fatal("booking table lost")
	}
	foreignKey := booking.ForeignKeys[0]
	if foreignKey.Match != "FULL" || !foreignKey.Deferrable || foreignKey.Comment != "Quarto da reserva" {
		test.Errorf("foreign key options lost: %+v", foreignKey)
	}
	if unique := booking.Uniques[0]; !unique.Deferrable || !unique.InitiallyDeferred {
		test.Errorf("unique options lost: %+v", unique)
	}
	if booking.Checks[0].Comment != "Código não vazio" {
		test.Errorf("check comment lost: %+v", booking.Checks[0])
	}
	triggers := map[string]lynxmodelerDtos.TriggerDto{}
	for _, trigger := range booking.Triggers {
		triggers[trigger.Name] = trigger
	}
	if check := triggers["booking_check"]; !check.Constraint || !check.InitiallyDeferred || check.ReferencedTableID == "" {
		test.Errorf("constraint trigger options lost: %+v", check)
	}
	if audit := triggers["booking_audit"]; audit.OldTable != "old_rows" || audit.NewTable != "new_rows" {
		test.Errorf("transition tables lost: %+v", audit)
	}
	if !strings.Contains(xml, "EXCLUDE USING gist") {
		test.Error("the exclude constraint must be exported as SQL")
	}
}

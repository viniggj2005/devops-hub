package lynxmodelerFunctions

import (
	"strings"
	"testing"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

func modelWithTriggers(dialect string) lynxmodelerDtos.ModelDto {
	model := lynxmodelerDtos.ModelDto{
		Name:    "loja",
		Dialect: dialect,
		Tables: []lynxmodelerDtos.TableDto{{
			ID: "orders", Name: "orders", Schema: "sales",
			Columns: []lynxmodelerDtos.ColumnDto{
				{ID: "o1", Name: "id", DataType: "bigint", NotNull: true, Identity: true},
				{ID: "o2", Name: "status", DataType: "varchar", Length: intValue(20)},
				{ID: "o3", Name: "updated_at", DataType: "timestamptz"},
			},
			PrimaryKey: &lynxmodelerDtos.PrimaryKeyDto{Name: "orders_pk", Columns: []string{"id"}},
			Triggers: []lynxmodelerDtos.TriggerDto{{
				Name:      "orders_touch",
				Events:    []string{"update", "INSERT"},
				Timing:    "before",
				Columns:   []string{"status"},
				Comment:   "Atualiza updated_at",
				Function:  "sales.touch_updated_at()",
				Arguments: []string{"updated_at"},
				Condition: "NEW.status IS NOT NULL",
			}},
			Rules: []lynxmodelerDtos.RuleDto{{
				Name:     "orders_audit",
				Event:    "DELETE",
				Instead:  true,
				Commands: []string{"INSERT INTO sales.audit (order_id) VALUES (OLD.id);", "UPDATE sales.counter SET total = total - 1"},
			}},
		}},
	}
	NormalizeModel(&model)
	return model
}

func TestGenerateDdlWithTriggersAndRules(test *testing.T) {
	sql, err := GenerateDdl(modelWithTriggers(lynxmodelerDtos.DialectPostgres))
	if err != nil {
		test.Fatal(err)
	}
	expectFragments(test, sql, []string{
		"CREATE TRIGGER orders_touch\n  BEFORE INSERT OR UPDATE OF status ON sales.orders\n  FOR EACH ROW\n  WHEN (NEW.status IS NOT NULL)\n  EXECUTE FUNCTION sales.touch_updated_at('updated_at');",
		"COMMENT ON TRIGGER orders_touch ON sales.orders IS 'Atualiza updated_at';",
		"CREATE RULE orders_audit AS\n  ON DELETE TO sales.orders\n  DO INSTEAD (\n    INSERT INTO sales.audit (order_id) VALUES (OLD.id);\n    UPDATE sales.counter SET total = total - 1\n  );",
	})
}

func TestGenerateOracleTrigger(test *testing.T) {
	model := modelWithTriggers(lynxmodelerDtos.DialectOracle)
	model.Tables[0].Schema = ""
	model.Tables[0].Rules = nil
	model.Tables[0].Triggers[0].Body = "BEGIN\n  :NEW.updated_at := SYSTIMESTAMP;\nEND;"
	sql, err := GenerateDdl(model)
	if err != nil {
		test.Fatal(err)
	}
	expectFragments(test, sql, []string{
		"CREATE OR REPLACE TRIGGER orders_touch\n  BEFORE INSERT OR UPDATE OF status ON orders\n  FOR EACH ROW\n  WHEN (NEW.status IS NOT NULL)\nBEGIN\n  :NEW.updated_at := SYSTIMESTAMP;\nEND;\n/",
	})
	if strings.Contains(sql, "COMMENT ON TRIGGER") || strings.Contains(sql, "EXECUTE FUNCTION") {
		test.Errorf("oracle triggers must use the PL/SQL body\n%s", sql)
	}
}

func TestDiffTriggersAndRules(test *testing.T) {
	base := modelWithTriggers(lynxmodelerDtos.DialectPostgres)
	current := modelWithTriggers(lynxmodelerDtos.DialectPostgres)
	unchanged, err := DiffModels(base, current)
	if err != nil {
		test.Fatal(err)
	}
	if len(unchanged.Changes) > 0 {
		test.Fatalf("identical models must not differ: %+v", unchanged.Changes)
	}

	current.Tables[0].Triggers[0].Timing = lynxmodelerDtos.TriggerTimingAfter
	current.Tables[0].Rules = nil
	current.Tables[0].Triggers = append(current.Tables[0].Triggers, lynxmodelerDtos.TriggerDto{
		Name: "orders_notify", Events: []string{"DELETE"}, Timing: "AFTER", ForEach: "STATEMENT", Function: "sales.notify",
	})
	NormalizeModel(&current)
	diff, err := DiffModels(base, current)
	if err != nil {
		test.Fatal(err)
	}
	expectFragments(test, diff.Sql, []string{
		"DROP RULE orders_audit ON sales.orders;",
		"DROP TRIGGER orders_touch ON sales.orders;",
		"AFTER INSERT OR UPDATE OF status ON sales.orders",
		"CREATE TRIGGER orders_notify\n  AFTER DELETE ON sales.orders\n  FOR EACH STATEMENT\n  EXECUTE FUNCTION sales.notify();",
	})
	if strings.Index(diff.Sql, "DROP TRIGGER orders_touch") > strings.Index(diff.Sql, "CREATE TRIGGER orders_touch") {
		test.Errorf("changed triggers must be dropped before being recreated\n%s", diff.Sql)
	}
}

func TestValidateTriggersAndRules(test *testing.T) {
	model := modelWithTriggers(lynxmodelerDtos.DialectPostgres)
	table := &model.Tables[0]
	table.Triggers = append(table.Triggers,
		lynxmodelerDtos.TriggerDto{Name: "broken", Timing: "INSTEAD OF", ForEach: "ROW", Events: []string{"TRUNCATE"}, Columns: []string{"missing"}},
		lynxmodelerDtos.TriggerDto{Name: "orders_touch", Events: []string{"INSERT"}, Function: "fn"},
	)
	table.Rules = append(table.Rules, lynxmodelerDtos.RuleDto{Name: "no_event"})
	NormalizeModel(&model)
	issues, err := ValidateModel(model)
	if err != nil {
		test.Fatal(err)
	}
	codes := map[string]bool{}
	for _, issue := range issues {
		codes[issue.Code] = true
	}
	for _, code := range []string{
		"triggerFunctionRequired", "triggerInsteadOfTable", "triggerTruncatePerRow",
		"triggerColumnsWithoutUpdate", "triggerColumnMissing", "duplicateObjectName", "ruleEventRequired",
	} {
		if !codes[code] {
			test.Errorf("expected issue %s, got %+v", code, issues)
		}
	}

	oracle := modelWithTriggers(lynxmodelerDtos.DialectOracle)
	issues, err = ValidateModel(oracle)
	if err != nil {
		test.Fatal(err)
	}
	codes = map[string]bool{}
	for _, issue := range issues {
		codes[issue.Code] = true
	}
	if !codes["rulesUnsupported"] || !codes["triggerBodyRequired"] {
		test.Errorf("oracle must reject rules and triggers without body: %+v", issues)
	}
}

func TestConvertRemovesTriggersAndRules(test *testing.T) {
	converted, issues, err := ConvertModel(modelWithTriggers(lynxmodelerDtos.DialectPostgres), lynxmodelerDtos.DialectOracle)
	if err != nil {
		test.Fatal(err)
	}
	if len(converted.Tables[0].Triggers) != 0 || len(converted.Tables[0].Rules) != 0 {
		test.Fatalf("triggers and rules are not portable and must be removed: %+v", converted.Tables[0])
	}
	reported := 0
	for _, issue := range issues {
		if issue.Code == "triggerRemoved" || issue.Code == "ruleRemoved" {
			reported++
		}
	}
	if reported != 2 {
		test.Errorf("expected both removals to be reported, got %+v", issues)
	}
}

func TestPgModelerTriggerRoundTrip(test *testing.T) {
	model := modelWithTriggers(lynxmodelerDtos.DialectPostgres)
	model.Preserved = []lynxmodelerDtos.PreservedObjectDto{{Kind: "function", Name: "touch_updated_at", Schema: "sales", Definition: "<function name=\"touch_updated_at\"></function>"}}
	content, err := ExportPgModeler(model, nil)
	if err != nil {
		test.Fatal(err)
	}
	xml := string(content)
	expectFragments(test, xml, []string{
		`<function signature="sales.touch_updated_at()"/>`,
		`<rule name="orders_audit" event-type="ON DELETE" exec-type="DO INSTEAD" table="sales.orders">`,
	})
	if strings.Index(xml, "<function name=") > strings.Index(xml, "<trigger") {
		test.Errorf("the trigger function must be written before the trigger\n%s", xml)
	}

	imported, _, err := ImportPgModeler(content, "loja")
	if err != nil {
		test.Fatal(err)
	}
	table := imported.Tables[0]
	if len(table.Triggers) != 1 || len(table.Rules) != 1 {
		test.Fatalf("expected the trigger and the rule back, got %+v / %+v", table.Triggers, table.Rules)
	}
	trigger := table.Triggers[0]
	if trigger.Timing != "BEFORE" || trigger.ForEach != "ROW" || !sameStrings(trigger.Events, []string{"INSERT", "UPDATE"}) ||
		trigger.Function != "sales.touch_updated_at" || !sameStrings(trigger.Columns, []string{"status"}) ||
		!sameStrings(trigger.Arguments, []string{"updated_at"}) || trigger.Condition != "NEW.status IS NOT NULL" {
		test.Errorf("trigger changed on the round trip: %+v", trigger)
	}
	if rule := table.Rules[0]; !rule.Instead || rule.Event != "DELETE" || len(rule.Commands) != 2 {
		test.Errorf("rule changed on the round trip: %+v", rule)
	}

	model.Preserved = nil
	fallback, err := ExportPgModeler(model, nil)
	if err != nil {
		test.Fatal(err)
	}
	expectFragments(test, string(fallback), []string{`<genericsql name="orders_touch_sql">`})
}

func TestParseRuleDefinition(test *testing.T) {
	condition, commands := parseRuleDefinition("CREATE RULE r AS\n    ON UPDATE TO public.t\n   WHERE (old.x <> new.x) DO  INSERT INTO public.log (x)\n  VALUES (new.x);")
	if condition != "old.x <> new.x" || len(commands) != 1 || !strings.HasPrefix(commands[0], "INSERT INTO public.log") {
		test.Errorf("unexpected single command rule: %q %q", condition, commands)
	}
	condition, commands = parseRuleDefinition("CREATE RULE r AS\n    ON DELETE TO public.t DO INSTEAD NOTHING;")
	if condition != "" || len(commands) != 0 {
		test.Errorf("unexpected NOTHING rule: %q %q", condition, commands)
	}
	_, commands = parseRuleDefinition("CREATE RULE r AS\n    ON INSERT TO public.t DO INSTEAD ( INSERT INTO a VALUES ('x;y'); DELETE FROM b;\n);")
	if len(commands) != 2 || commands[0] != "INSERT INTO a VALUES ('x;y')" {
		test.Errorf("unexpected multi command rule: %q", commands)
	}
}

package lynxmodelerFunctions

import (
	"strings"
	"testing"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
	talpadbEngines "docker-manager-go/src/talpadb/engines"
)

func mysqlModelWithTriggers() lynxmodelerDtos.ModelDto {
	model := mysqlModel()
	orders := &model.Tables[1]
	orders.Triggers = []lynxmodelerDtos.TriggerDto{
		{Name: "order_touch", Timing: "BEFORE", Events: []string{"UPDATE"}, Body: "SET NEW.created_at = NOW()"},
		{Name: "order_guard", Timing: "BEFORE", Events: []string{"INSERT"}, Body: "BEGIN\n  IF NEW.customer_id IS NULL THEN\n    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'cliente obrigatório';\n  END IF;\nEND"},
	}
	NormalizeModel(&model)
	return model
}

func TestGenerateMysqlTriggers(test *testing.T) {
	sql, err := GenerateDdl(mysqlModelWithTriggers())
	if err != nil {
		test.Fatal(err)
	}
	expectFragments(test, sql, []string{
		"CREATE TRIGGER order_touch\n  BEFORE UPDATE ON `order`\n  FOR EACH ROW\nBEGIN\n  SET NEW.created_at = NOW();\nEND;",
		"CREATE TRIGGER order_guard\n  BEFORE INSERT ON `order`\n  FOR EACH ROW\nBEGIN\n  IF NEW.customer_id IS NULL THEN",
	})
	if strings.Contains(sql, "EXECUTE FUNCTION") || strings.Contains(sql, "\n/") {
		test.Errorf("mysql triggers must not use postgres or oracle syntax\n%s", sql)
	}

	statements := (&talpadbEngines.MysqlEngine{}).SplitStatements(sql)
	triggers := 0
	for _, statement := range statements {
		if strings.HasPrefix(statement.Text, "CREATE TRIGGER") {
			triggers++
			if !strings.HasSuffix(statement.Text, "END") {
				test.Errorf("trigger statement was cut by the splitter: %q", statement.Text)
			}
		}
	}
	if triggers != 2 {
		test.Errorf("expected the apply splitter to see 2 triggers, got %d", triggers)
	}
}

func TestValidateMysqlTriggers(test *testing.T) {
	model := mysqlModelWithTriggers()
	model.Tables[1].Triggers = append(model.Tables[1].Triggers, lynxmodelerDtos.TriggerDto{
		Name: "order_many", Timing: "AFTER", ForEach: "STATEMENT", Events: []string{"INSERT", "DELETE", "TRUNCATE"},
		Columns: []string{"status"}, Condition: "NEW.total > 0",
	})
	NormalizeModel(&model)
	issues, err := ValidateModel(model)
	if err != nil {
		test.Fatal(err)
	}
	codes := map[string]bool{}
	for _, issue := range issues {
		codes[issue.Code] = true
	}
	for _, code := range []string{"triggerSingleEvent", "triggerStatementUnsupported", "triggerConditionUnsupported", "triggerColumnsUnsupported", "triggerTruncateUnsupported", "triggerBodyRequired"} {
		if !codes[code] {
			test.Errorf("expected issue %s, got %+v", code, issues)
		}
	}

	clean, err := ValidateModel(mysqlModelWithTriggers())
	if err != nil {
		test.Fatal(err)
	}
	for _, issue := range clean {
		if issue.Severity == lynxmodelerDtos.SeverityError {
			test.Errorf("unexpected error for valid mysql triggers: %+v", issue)
		}
	}
}

func TestDiffMysqlTriggers(test *testing.T) {
	base := mysqlModelWithTriggers()
	current := mysqlModelWithTriggers()
	current.Tables[1].Triggers[0].Body = "SET NEW.created_at = UTC_TIMESTAMP()"
	current.Tables[1].Triggers = current.Tables[1].Triggers[:1]
	NormalizeModel(&current)
	diff, err := DiffModels(base, current)
	if err != nil {
		test.Fatal(err)
	}
	expectFragments(test, diff.Sql, []string{
		"DROP TRIGGER order_touch;",
		"DROP TRIGGER order_guard;",
		"CREATE TRIGGER order_touch\n  BEFORE UPDATE ON `order`\n  FOR EACH ROW\nBEGIN\n  SET NEW.created_at = UTC_TIMESTAMP();\nEND;",
	})
	if strings.Index(diff.Sql, "DROP TRIGGER order_touch") > strings.Index(diff.Sql, "CREATE TRIGGER order_touch") {
		test.Errorf("changed triggers must be dropped before being recreated\n%s", diff.Sql)
	}
}

func TestAlignMysqlTriggerBodies(test *testing.T) {
	model := mysqlModelWithTriggers()
	database := mysqlModelWithTriggers()
	database.Tables[1].Triggers[0].Body = "BEGIN\n  SET NEW.created_at = NOW();\nEND"
	NormalizeModel(&database)
	aligned := AlignDatabaseModel(database, model, lynxmodelerDtos.DatabaseDiffOptionsDto{})
	diff, err := DiffModels(aligned, model)
	if err != nil {
		test.Fatal(err)
	}
	if len(diff.Changes) > 0 {
		test.Errorf("a body wrapped in BEGIN/END by the database is the same trigger, got %+v\n%s", diff.Changes, diff.Sql)
	}
}

package talpadbEngines

import (
	"strings"
	"testing"
)

func TestMysqlSplitCompoundTriggers(test *testing.T) {
	engine := &MysqlEngine{}
	script := strings.Join([]string{
		"CREATE TRIGGER order_touch BEFORE UPDATE ON `order` FOR EACH ROW BEGIN",
		"  IF NEW.total < 0 THEN",
		"    SET NEW.total = 0;",
		"  END IF;",
		"  SET NEW.label = CASE WHEN NEW.total > 100 THEN 'big' ELSE 'small' END;",
		"  WHILE NEW.retries > 3 DO",
		"    SET NEW.retries = NEW.retries - 1;",
		"  END WHILE;",
		"END;",
		"CREATE TRIGGER order_trim BEFORE INSERT ON `order` FOR EACH ROW SET NEW.name = TRIM(NEW.name);",
		"CREATE TRIGGER order_audit AFTER INSERT ON `order` FOR EACH ROW FOLLOWS order_trim INSERT INTO audit (id) VALUES (NEW.id);",
		"SELECT 1",
	}, "\n")

	statements := engine.SplitStatements(script)
	if len(statements) != 4 {
		test.Fatalf("expected 4 statements, got %d: %+v", len(statements), statements)
	}
	if !strings.HasSuffix(statements[0].Text, "END") || !strings.Contains(statements[0].Text, "END WHILE") {
		test.Fatalf("compound trigger was split inside its body: %q", statements[0].Text)
	}
	if statements[1].Text != "CREATE TRIGGER order_trim BEFORE INSERT ON `order` FOR EACH ROW SET NEW.name = TRIM(NEW.name)" {
		test.Fatalf("single statement trigger must end at its semicolon: %q", statements[1].Text)
	}
	if !strings.HasSuffix(statements[2].Text, "VALUES (NEW.id)") || statements[3].Text != "SELECT 1" {
		test.Fatalf("unexpected statements after the triggers: %+v", statements[2:])
	}
}

func TestSqliteTriggerWithWhenStillNeedsBegin(test *testing.T) {
	engine := &SqliteEngine{}
	script := "CREATE TRIGGER t AFTER INSERT ON a FOR EACH ROW WHEN NEW.x > 0 BEGIN\n  UPDATE b SET y = 1;\n  DELETE FROM c;\nEND;\nSELECT 2"
	statements := engine.SplitStatements(script)
	if len(statements) != 2 || !strings.HasSuffix(statements[0].Text, "END") {
		test.Fatalf("sqlite trigger must keep its whole body: %+v", statements)
	}
}

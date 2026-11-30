package lynxmodelerFunctions

import (
	"context"
	"database/sql"
	"os"
	"strings"
	"testing"
	"time"

	_ "github.com/go-sql-driver/mysql"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

func TestParseMysqlColumnType(test *testing.T) {
	cases := []struct {
		input  string
		name   string
		length int
		scale  int
	}{
		{"int(11)", "int", -1, -1},
		{"int(10) unsigned", "int unsigned", -1, -1},
		{"bigint(20) unsigned zerofill", "bigint unsigned", -1, -1},
		{"tinyint(1)", "boolean", -1, -1},
		{"tinyint(3) unsigned", "tinyint unsigned", -1, -1},
		{"varchar(255)", "varchar", 255, -1},
		{"decimal(10,2)", "decimal", 10, 2},
		{"datetime(6)", "datetime", 6, -1},
		{"year(4)", "year", -1, -1},
		{"longtext", "longtext", -1, -1},
	}
	for _, testCase := range cases {
		parsed := parseMysqlColumnType(testCase.input)
		length, scale := -1, -1
		if parsed.length != nil {
			length = *parsed.length
		}
		if parsed.scale != nil {
			scale = *parsed.scale
		}
		if parsed.name != testCase.name || length != testCase.length || scale != testCase.scale {
			test.Errorf("%s: got %q(%d,%d)", testCase.input, parsed.name, length, scale)
		}
	}
	enum := parseMysqlColumnType(`enum('open','it''s','a,b')`)
	if !enum.isEnum || !sameStrings(enum.values, []string{"open", "it's", "a,b"}) {
		test.Errorf("unexpected enum values: %+v", enum)
	}
}

func TestMysqlDefaultValue(test *testing.T) {
	text := func(value string) sql.NullString { return sql.NullString{String: value, Valid: true} }
	cases := []struct {
		raw      sql.NullString
		extra    string
		typeName string
		mariadb  bool
		expected string
	}{
		{text("open"), "", "varchar", false, "'open'"},
		{text("0"), "", "int", false, "0"},
		{text("CURRENT_TIMESTAMP"), "DEFAULT_GENERATED on update CURRENT_TIMESTAMP", "datetime", false, "CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP"},
		{text("uuid()"), "DEFAULT_GENERATED", "char", false, "(uuid())"},
		{sql.NullString{}, "", "varchar", false, ""},
		{text("'open'"), "", "varchar", true, "'open'"},
		{text("NULL"), "", "varchar", true, ""},
		{text("current_timestamp()"), "on update current_timestamp()", "timestamp", true, "current_timestamp() ON UPDATE current_timestamp()"},
	}
	for _, testCase := range cases {
		if value := mysqlDefaultValue(testCase.raw, testCase.extra, testCase.typeName, testCase.mariadb); value != testCase.expected {
			test.Errorf("%+v: got %q", testCase, value)
		}
	}
}

func reversedMysqlModel(mariadb bool) lynxmodelerDtos.ModelDto {
	createdDefault, statusDefault := "CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP", "'open'"
	if mariadb {
		createdDefault = "current_timestamp() ON UPDATE current_timestamp()"
	}
	model := lynxmodelerDtos.ModelDto{
		Name:    "loja",
		Dialect: lynxmodelerDtos.DialectMysql,
		Types:   []lynxmodelerDtos.UserTypeDto{{ID: "db1", Kind: lynxmodelerDtos.TypeKindEnum, Name: "order_status", Values: []string{"open", "paid", "late"}}},
		Tables: []lynxmodelerDtos.TableDto{
			{
				ID: "dbc", Name: "customer", Comment: "Clientes da loja",
				Columns: []lynxmodelerDtos.ColumnDto{
					{ID: "x1", Name: "id", DataType: "bigint", NotNull: true, Identity: true},
					{ID: "x2", Name: "name", DataType: "varchar", Length: intValue(120), NotNull: true, Comment: `Nome do cliente\`},
					{ID: "x3", Name: "active", DataType: "boolean", DefaultValue: "1"},
				},
				PrimaryKey: &lynxmodelerDtos.PrimaryKeyDto{Name: "customer_pk", Columns: []string{"id"}},
				Uniques:    []lynxmodelerDtos.UniqueConstraintDto{{Name: "customer_name_uq", Columns: []string{"name"}}},
				Indexes:    []lynxmodelerDtos.IndexDto{{Name: "customer_name_ft", Method: "FULLTEXT", Columns: []string{"name"}}},
			},
			{
				ID: "dbo", Name: "order",
				Columns: []lynxmodelerDtos.ColumnDto{
					{ID: "y1", Name: "id", DataType: "bigint", NotNull: true, Identity: true},
					{ID: "y2", Name: "customer_id", DataType: "bigint", NotNull: true},
					{ID: "y3", Name: "status", DataType: "order_status", DefaultValue: statusDefault},
					{ID: "y4", Name: "created_at", DataType: "datetime", Length: intValue(6), DefaultValue: createdDefault},
					{ID: "y5", Name: "total", DataType: "decimal", Length: intValue(10), Scale: intValue(2)},
				},
				PrimaryKey:  &lynxmodelerDtos.PrimaryKeyDto{Name: "order_pk", Columns: []string{"id"}},
				Checks:      []lynxmodelerDtos.CheckConstraintDto{{Name: "order_total_ck", Expression: "`total` >= 0"}},
				Indexes:     []lynxmodelerDtos.IndexDto{{Name: "order_customer_idx", Columns: []string{"customer_id"}}},
				ForeignKeys: []lynxmodelerDtos.ForeignKeyDto{{Name: "order_customer_fk", Columns: []string{"customer_id"}, ReferencedTableID: "dbc", ReferencedColumns: []string{"id"}, OnDelete: "CASCADE", OnUpdate: "RESTRICT"}},
			},
		},
	}
	NormalizeModel(&model)
	return model
}

func designedMysqlModel() lynxmodelerDtos.ModelDto {
	model := mysqlModel()
	model.Types[0].Values = []string{"open", "paid", "late"}
	customer := &model.Tables[0]
	customer.Columns = append(customer.Columns, lynxmodelerDtos.ColumnDto{ID: "c3", Name: "active", DataType: "bool", DefaultValue: "TRUE"})
	customer.Indexes = append(customer.Indexes, lynxmodelerDtos.IndexDto{Name: "customer_name_uq", Unique: true, Columns: []string{"name"}})
	orders := &model.Tables[1]
	orders.Columns[3].DefaultValue = "CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP"
	orders.Columns = append(orders.Columns, lynxmodelerDtos.ColumnDto{ID: "o5", Name: "total", DataType: "numeric", Length: intValue(10), Scale: intValue(2)})
	orders.Indexes[0].Method = ""
	orders.Checks = []lynxmodelerDtos.CheckConstraintDto{{Name: "order_total_ck", Expression: "total >= 0"}}
	orders.ForeignKeys[0].OnUpdate = ""
	NormalizeModel(&model)
	return model
}

func TestAlignMysqlDatabaseWithoutChanges(test *testing.T) {
	for _, mariadb := range []bool{false, true} {
		aligned := AlignDatabaseModel(reversedMysqlModel(mariadb), designedMysqlModel(), lynxmodelerDtos.DatabaseDiffOptionsDto{})
		diff, err := DiffModels(aligned, designedMysqlModel())
		if err != nil {
			test.Fatal(err)
		}
		if len(diff.Changes) > 0 {
			test.Errorf("mariadb=%v: the database matches the model, got %+v\n%s", mariadb, diff.Changes, diff.Sql)
		}
	}
}

func TestAlignMysqlDatabaseDetectsChanges(test *testing.T) {
	model := designedMysqlModel()
	model.Types[0].Values = append(model.Types[0].Values, "shipped")
	model.Tables[1].Columns[4].Length = intValue(12)
	NormalizeModel(&model)
	aligned := AlignDatabaseModel(reversedMysqlModel(false), model, lynxmodelerDtos.DatabaseDiffOptionsDto{})
	diff, err := DiffModels(aligned, model)
	if err != nil {
		test.Fatal(err)
	}
	expectFragments(test, diff.Sql, []string{
		"ALTER TABLE `order` MODIFY COLUMN status ENUM('open', 'paid', 'late', 'shipped') DEFAULT 'open';",
		"ALTER TABLE `order` MODIFY COLUMN total numeric(12,2);",
	})
	if strings.Count(diff.Sql, "MODIFY COLUMN") != 2 {
		test.Errorf("only the two changed columns must be modified\n%s", diff.Sql)
	}
}

const reverseMysqlScript = `
CREATE TABLE customer (
  id bigint NOT NULL AUTO_INCREMENT,
  name varchar(120) NOT NULL COMMENT 'Nome',
  active tinyint(1) DEFAULT 1,
  CONSTRAINT customer_pk PRIMARY KEY (id),
  CONSTRAINT customer_name_uq UNIQUE (name)
) COMMENT = 'Clientes';
CREATE TABLE ` + "`order`" + ` (
  id bigint NOT NULL AUTO_INCREMENT,
  customer_id bigint NOT NULL,
  status ENUM('open', 'paid') DEFAULT 'open',
  created_at datetime(6) DEFAULT CURRENT_TIMESTAMP(6),
  total decimal(10,2),
  CONSTRAINT order_pk PRIMARY KEY (id),
  CONSTRAINT order_total_ck CHECK (total >= 0)
);
CREATE INDEX order_customer_idx ON ` + "`order`" + ` (customer_id);
ALTER TABLE ` + "`order`" + ` ADD CONSTRAINT order_customer_fk FOREIGN KEY (customer_id) REFERENCES customer (id) ON DELETE CASCADE;
CREATE TRIGGER customer_trim BEFORE INSERT ON customer FOR EACH ROW SET NEW.name = TRIM(NEW.name);
`

func TestReverseMysqlRoundTrip(test *testing.T) {
	dataSource := os.Getenv("LYNX_TEST_MYSQL_DSN")
	if dataSource == "" {
		test.Skip("LYNX_TEST_MYSQL_DSN not set (use a dedicated empty database, with multiStatements=true)")
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	db, err := sql.Open("mysql", dataSource)
	if err != nil {
		test.Fatal(err)
	}
	defer db.Close()
	cleanup := "DROP TABLE IF EXISTS `order`, customer"
	_, _ = db.ExecContext(ctx, cleanup)
	if _, err := db.ExecContext(ctx, reverseMysqlScript); err != nil {
		test.Fatal(err)
	}
	defer db.ExecContext(context.Background(), cleanup)

	reversed, issues, err := ReverseEngineer(ctx, db, lynxmodelerDtos.DialectMysql, "roundtrip", nil)
	if err != nil {
		test.Fatal(err)
	}
	if len(issues) > 0 {
		test.Errorf("unexpected issues: %+v", issues)
	}
	if len(reversed.Tables) != 2 || len(reversed.Types) != 1 {
		test.Fatalf("expected 2 tables and 1 enum, got %d and %d", len(reversed.Tables), len(reversed.Types))
	}
	databaseModel, _, err := ReverseEngineer(ctx, db, lynxmodelerDtos.DialectMysql, "roundtrip", nil)
	if err != nil {
		test.Fatal(err)
	}
	aligned := AlignDatabaseModel(databaseModel, reversed, lynxmodelerDtos.DatabaseDiffOptionsDto{})
	diff, err := DiffModels(aligned, reversed)
	if err != nil {
		test.Fatal(err)
	}
	if len(diff.Changes) > 0 {
		test.Fatalf("expected the database to match its own model, got %+v\n%s", diff.Changes, diff.Sql)
	}
	generated, err := GenerateDdl(reversed)
	if err != nil {
		test.Fatal(err)
	}
	expectFragments(test, generated, []string{"AUTO_INCREMENT", "ENUM('open', 'paid')", "ON DELETE CASCADE", "COMMENT = 'Clientes'", "CHECK", "CREATE TRIGGER customer_trim"})
	if triggers := reversed.Tables[0].Triggers; len(triggers) != 1 || triggers[0].Events[0] != "INSERT" || triggers[0].Timing != "BEFORE" {
		test.Errorf("unexpected reversed triggers: %+v", triggers)
	}
}

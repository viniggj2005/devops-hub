package lynxmodelerFunctions

import (
	"strings"
	"testing"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

func intValue(value int) *int {
	return &value
}

func modelWithTypes() lynxmodelerDtos.ModelDto {
	model := lynxmodelerDtos.ModelDto{
		Name:    "loja",
		Dialect: lynxmodelerDtos.DialectPostgres,
		Schemas: []string{"sales"},
		Types: []lynxmodelerDtos.UserTypeDto{
			{ID: "t1", Kind: lynxmodelerDtos.TypeKindEnum, Name: "order_status", Schema: "public", Values: []string{"open", "paid"}},
			{ID: "t2", Kind: lynxmodelerDtos.TypeKindDomain, Name: "email", Schema: "public", BaseType: "varchar", Length: intValue(255), NotNull: true, Check: "VALUE LIKE '%@%'"},
			{ID: "t3", Kind: lynxmodelerDtos.TypeKindComposite, Name: "address", Schema: "public", Attributes: []lynxmodelerDtos.TypeAttributeDto{
				{ID: "a1", Name: "street", DataType: "text"},
				{ID: "a2", Name: "number", DataType: "integer"},
			}},
		},
		Tables: []lynxmodelerDtos.TableDto{
			{
				ID: "customer", Name: "customer", Schema: "public",
				Columns: []lynxmodelerDtos.ColumnDto{
					{ID: "c1", Name: "id", DataType: "bigint", NotNull: true, Identity: true},
					{ID: "c2", Name: "mail", DataType: "email"},
				},
				PrimaryKey: &lynxmodelerDtos.PrimaryKeyDto{Name: "customer_pk", Columns: []string{"id"}},
			},
			{
				ID: "order", Name: "orders", Schema: "public",
				Columns: []lynxmodelerDtos.ColumnDto{
					{ID: "o1", Name: "id", DataType: "bigint", NotNull: true, Identity: true},
					{ID: "o2", Name: "customer_id", DataType: "bigint", NotNull: true},
					{ID: "o3", Name: "status", DataType: "order_status"},
				},
				PrimaryKey:  &lynxmodelerDtos.PrimaryKeyDto{Name: "orders_pk", Columns: []string{"id"}},
				ForeignKeys: []lynxmodelerDtos.ForeignKeyDto{{Name: "orders_customer_fk", Columns: []string{"customer_id"}, ReferencedTableID: "customer", ReferencedColumns: []string{"id"}}},
			},
		},
	}
	NormalizeModel(&model)
	return model
}

func expectFragments(test *testing.T, sql string, fragments []string) {
	test.Helper()
	for _, fragment := range fragments {
		if !strings.Contains(sql, fragment) {
			test.Errorf("expected SQL to contain %q\n%s", fragment, sql)
		}
	}
}

func TestGenerateDdlWithUserTypes(test *testing.T) {
	model := modelWithTypes()
	ddl, err := GenerateDdl(model)
	if err != nil {
		test.Fatalf("unexpected error: %v", err)
	}
	expectFragments(test, ddl, []string{
		`CREATE SCHEMA IF NOT EXISTS sales;`,
		`CREATE TYPE public.order_status AS ENUM ('open', 'paid');`,
		`CREATE DOMAIN public.email AS varchar(255) NOT NULL CHECK (VALUE LIKE '%@%');`,
		"CREATE TYPE public.address AS (\n  street text,\n  number integer\n);",
		`status order_status`,
	})
	if strings.Index(ddl, "CREATE TYPE public.address") < strings.Index(ddl, "CREATE DOMAIN") {
		test.Error("composite types must be created after enums and domains")
	}

	issues, _ := ValidateModel(model)
	if hasIssue(issues, "unknownDataType") {
		test.Errorf("columns using model types must not be reported as unknown, got %+v", issues)
	}
	broken := cloneModel(model)
	broken.Types[0].Values = []string{"open", "open"}
	broken.Types[2].Attributes = nil
	broken.Types[1].BaseType = ""
	issues, _ = ValidateModel(broken)
	for _, code := range []string{"duplicateEnumValue", "compositeWithoutAttributes", "domainBaseTypeRequired"} {
		if !hasIssue(issues, code) {
			test.Errorf("expected issue %q, got %+v", code, issues)
		}
	}
}

func TestConvertInlinesUnsupportedTypes(test *testing.T) {
	converted, issues, err := ConvertModel(modelWithTypes(), lynxmodelerDtos.DialectOracle)
	if err != nil {
		test.Fatalf("unexpected error: %v", err)
	}
	if len(converted.Types) != 1 || converted.Types[0].Kind != lynxmodelerDtos.TypeKindComposite {
		test.Fatalf("only the composite type should survive, got %+v", converted.Types)
	}
	if converted.Types[0].Attributes[1].DataType != "NUMBER" {
		test.Errorf("composite attributes must be converted, got %+v", converted.Types[0].Attributes)
	}
	orders := tableNamed(test, converted, "orders")
	status := findColumn(orders, "status")
	if status.DataType != "VARCHAR2" || status.Length == nil || *status.Length != 4 {
		test.Errorf("enum column should become VARCHAR2(4), got %+v", status)
	}
	if len(orders.Checks) != 1 || orders.Checks[0].Expression != `status IN ('open', 'paid')` {
		test.Errorf("enum column should gain a check constraint, got %+v", orders.Checks)
	}
	customer := tableNamed(test, converted, "customer")
	mail := findColumn(customer, "mail")
	if mail.DataType != "VARCHAR2" || !mail.NotNull || customer.Checks[0].Expression != `mail LIKE '%@%'` {
		test.Errorf("domain column should be inlined, got %+v / %+v", mail, customer.Checks)
	}
	if !hasIssue(issues, "userTypeRemoved") || !hasIssue(issues, "userTypeInlined") {
		test.Errorf("expected type conversion warnings, got %+v", issues)
	}
	ddl, _ := GenerateDdl(converted)
	expectFragments(test, ddl, []string{"CREATE TYPE address AS OBJECT (\n  street CLOB,\n  \"number\" NUMBER(10)\n);\n/"})
}

func TestDiffModelsGeneratesMigration(test *testing.T) {
	base := modelWithTypes()
	current := cloneModel(base)
	current.Types[0].Values = []string{"open", "paid", "shipped"}
	customer := tableNamed(test, current, "customer")
	customer.Name = "client"
	customer.Columns[1].Name = "email"
	customer.Columns = append(customer.Columns, lynxmodelerDtos.ColumnDto{ID: "c3", Name: "nickname", DataType: "varchar", Length: intValue(40)})
	orders := tableNamed(test, current, "orders")
	orders.Columns[2].NotNull = true
	orders.Columns = orders.Columns[:3]
	orders.Indexes = []lynxmodelerDtos.IndexDto{{Name: "orders_customer_idx", Columns: []string{"customer_id"}}}
	current.Tables = append(current.Tables, lynxmodelerDtos.TableDto{
		ID: "item", Name: "item", Schema: "sales",
		Columns:    []lynxmodelerDtos.ColumnDto{{ID: "i1", Name: "id", DataType: "bigint", NotNull: true}},
		PrimaryKey: &lynxmodelerDtos.PrimaryKeyDto{Name: "item_pk", Columns: []string{"id"}},
	})

	result, err := DiffModels(base, current)
	if err != nil {
		test.Fatalf("unexpected error: %v", err)
	}
	expectFragments(test, result.Sql, []string{
		`ALTER TYPE public.order_status ADD VALUE 'shipped' AFTER 'paid';`,
		`ALTER TABLE public.customer RENAME TO client;`,
		`ALTER TABLE public.client RENAME COLUMN mail TO email;`,
		`ALTER TABLE public.client ADD COLUMN nickname varchar(40);`,
		`ALTER TABLE public.orders ALTER COLUMN status SET NOT NULL;`,
		"CREATE TABLE sales.item (",
		`CREATE INDEX orders_customer_idx ON public.orders (customer_id);`,
	})
	if strings.Contains(result.Sql, "DROP CONSTRAINT orders_customer_fk") {
		test.Error("renaming the referenced table must not recreate the foreign key")
	}

	unchanged, _ := DiffModels(base, cloneModel(base))
	if unchanged.Sql != "" || len(unchanged.Changes) != 0 {
		test.Errorf("identical models must produce no migration, got %+v", unchanged)
	}

	reverse, _ := DiffModels(current, base)
	expectFragments(test, reverse.Sql, []string{`DROP TABLE sales.item;`, `ALTER TABLE public.customer DROP COLUMN nickname;`, `DROP INDEX public.orders_customer_idx;`})
	if !hasIssue(reverse.Issues, "dataLoss") {
		test.Errorf("dropping objects must warn about data loss, got %+v", reverse.Issues)
	}

	oracleModel, _, _ := ConvertModel(base, lynxmodelerDtos.DialectOracle)
	if _, err := DiffModels(base, oracleModel); err == nil {
		test.Error("comparing different dialects must fail")
	}
}

func TestDiffOracleColumnChanges(test *testing.T) {
	base, _, _ := ConvertModel(modelWithTypes(), lynxmodelerDtos.DialectOracle)
	current := cloneModel(base)
	customer := tableNamed(test, current, "customer")
	customer.Columns[1].Length = intValue(320)
	customer.Columns[1].DefaultValue = "'n/a'"
	customer.Columns = append(customer.Columns, lynxmodelerDtos.ColumnDto{ID: "c9", Name: "age", DataType: "NUMBER", Length: intValue(3), NotNull: true})

	result, err := DiffModels(base, current)
	if err != nil {
		test.Fatalf("unexpected error: %v", err)
	}
	expectFragments(test, result.Sql, []string{
		`ALTER TABLE customer MODIFY (mail VARCHAR2(320));`,
		`ALTER TABLE customer MODIFY (mail DEFAULT 'n/a');`,
		`ALTER TABLE customer ADD (age NUMBER(3) NOT NULL);`,
	})
	if !hasIssue(result.Issues, "notNullWithoutDefault") {
		test.Errorf("adding a NOT NULL column without default must warn, got %+v", result.Issues)
	}
}

func TestGenerateDdlSerialIdentityUsesBaseType(test *testing.T) {
	model := lynxmodelerDtos.ModelDto{
		Name:    "sap",
		Dialect: lynxmodelerDtos.DialectPostgres,
		Tables: []lynxmodelerDtos.TableDto{{
			ID: "units", Name: "units", Schema: "sap",
			Columns: []lynxmodelerDtos.ColumnDto{
				{ID: "u1", Name: "id", DataType: "serial", NotNull: true, Identity: true},
				{ID: "u2", Name: "code", DataType: "bigserial", DefaultValue: "1"},
			},
		}},
	}
	NormalizeModel(&model)
	sql, err := GenerateDdl(model)
	if err != nil {
		test.Fatal(err)
	}
	expectFragments(test, sql, []string{"id integer GENERATED BY DEFAULT AS IDENTITY NOT NULL", "code bigserial\n"})
	if strings.Contains(sql, "serial GENERATED") || strings.Contains(sql, "DEFAULT 1") {
		test.Errorf("serial must not be combined with identity or default\n%s", sql)
	}
}

func TestGenerateDdlDropsIdentityFromUuidColumn(test *testing.T) {
	model := lynxmodelerDtos.ModelDto{
		Name:    "analises",
		Dialect: lynxmodelerDtos.DialectPostgres,
		Tables: []lynxmodelerDtos.TableDto{{
			ID: "notifications", Name: "notifications", Schema: "analises",
			Columns: []lynxmodelerDtos.ColumnDto{
				{ID: "n1", Name: "id", DataType: "uuid", NotNull: true, Identity: true, DefaultValue: "gen_random_uuid()"},
			},
		}},
	}
	sql, err := GenerateDdl(model)
	if err != nil {
		test.Fatal(err)
	}
	expectFragments(test, sql, []string{"id uuid DEFAULT gen_random_uuid() NOT NULL"})
	if strings.Contains(sql, "IDENTITY") {
		test.Errorf("uuid column must not be generated as identity\n%s", sql)
	}
}

func TestDiffDropsIdentityBeforeChangingTypeToUuid(test *testing.T) {
	table := func(dataType string, identity bool) lynxmodelerDtos.TableDto {
		return lynxmodelerDtos.TableDto{
			ID: "notifications", Name: "notifications", Schema: "analises",
			Columns: []lynxmodelerDtos.ColumnDto{{ID: "n1", Name: "id", DataType: dataType, NotNull: true, Identity: identity}},
		}
	}
	base := lynxmodelerDtos.ModelDto{Name: "analises", Dialect: lynxmodelerDtos.DialectPostgres, Tables: []lynxmodelerDtos.TableDto{table("bigint", true)}}
	current := lynxmodelerDtos.ModelDto{Name: "analises", Dialect: lynxmodelerDtos.DialectPostgres, Tables: []lynxmodelerDtos.TableDto{table("uuid", true)}}
	result, err := DiffModels(base, current)
	if err != nil {
		test.Fatal(err)
	}
	dropPosition := strings.Index(result.Sql, "DROP IDENTITY")
	typePosition := strings.Index(result.Sql, "TYPE uuid")
	if dropPosition < 0 || typePosition < 0 || dropPosition > typePosition {
		test.Errorf("identity must be dropped before the type change\n%s", result.Sql)
	}
	if strings.Contains(result.Sql, "ADD GENERATED") {
		test.Errorf("uuid column must not receive identity\n%s", result.Sql)
	}
}

func TestNormalizeModelDropsInvalidAnchors(test *testing.T) {
	offset := 0.5
	model := lynxmodelerDtos.ModelDto{
		Name:    "sap",
		Dialect: lynxmodelerDtos.DialectPostgres,
		Layout: lynxmodelerDtos.DiagramLayoutDto{Anchors: map[string]lynxmodelerDtos.EdgeAnchorsDto{
			"partial": {Source: &lynxmodelerDtos.EdgeAnchorDto{Side: ""}, Target: &lynxmodelerDtos.EdgeAnchorDto{Side: "left", Offset: &offset}},
			"empty":   {Source: &lynxmodelerDtos.EdgeAnchorDto{Side: ""}, Target: &lynxmodelerDtos.EdgeAnchorDto{Side: ""}},
		}},
	}
	NormalizeModel(&model)
	if _, kept := model.Layout.Anchors["empty"]; kept {
		test.Errorf("anchors without a valid side must be removed: %+v", model.Layout.Anchors)
	}
	partial := model.Layout.Anchors["partial"]
	if partial.Source != nil || partial.Target == nil || partial.Target.Side != "left" {
		test.Errorf("only the valid anchor end must be kept: %+v", partial)
	}
}

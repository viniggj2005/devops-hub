package lynxmodelerFunctions

import (
	"strings"
	"testing"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

const pgModelerSample = `<?xml version="1.0" encoding="UTF-8"?>
<dbmodel pgmodeler-ver="1.1.0" default-schema="public" default-owner="postgres">
<database name="loja" is-template="false" allow-conns="true"></database>
<schema name="public" layers="0" fill-color="#e1e1e1" sql-disabled="true"></schema>
<role name="postgres" superuser="true"></role>
<table name="customer" layers="0" collapse-mode="2">
	<schema name="public"/>
	<role name="postgres"/>
	<comment><![CDATA[Clientes da loja]]></comment>
	<position x="100" y="120"/>
	<column name="id" not-null="true" identity-type="ALWAYS">
		<type name="bigint" length="0"/>
	</column>
	<column name="name" not-null="true">
		<type name="character varying" length="120"/>
		<comment><![CDATA[Nome completo]]></comment>
	</column>
	<column name="credit">
		<type name="numeric" length="10" precision="2"/>
	</column>
	<column name="created_at" default-value="now()">
		<type name="timestamp" length="0" with-timezone="true"/>
	</column>
	<column name="tags">
		<type name="text" length="0" dimension="1"/>
	</column>
	<constraint name="customer_pk" type="pk-constr" table="public.customer">
		<columns names="id" ref-type="src-columns"/>
	</constraint>
	<constraint name="credit_ck" type="ck-constr" table="public.customer">
		<expression><![CDATA[credit >= 0]]></expression>
	</constraint>
</table>
<table name="product" layers="0">
	<schema name="public"/>
	<position x="500" y="120"/>
	<column name="code" not-null="true">
		<type name="serial" length="0"/>
	</column>
	<column name="title" not-null="true">
		<type name="text" length="0"/>
	</column>
	<constraint name="product_pk" type="pk-constr" table="public.product">
		<columns names="code" ref-type="src-columns"/>
	</constraint>
</table>
<table name="order" layers="0">
	<schema name="public"/>
	<position x="300" y="400"/>
	<column name="id" not-null="true">
		<type name="bigserial" length="0"/>
	</column>
	<column name="seller_id">
		<type name="bigint" length="0"/>
	</column>
	<constraint name="order_pk" type="pk-constr" table="public.order">
		<columns names="id" ref-type="src-columns"/>
	</constraint>
</table>
<sequence name="invoice_seq" cycle="false" start="100" increment="1" min-value="1" max-value="999999" cache="1">
	<schema name="public"/>
</sequence>
<index name="customer_name_idx" table="public.customer" concurrent="false" unique="false" index-type="btree">
	<idxelement use-sorting="false"><column name="name"/></idxelement>
	<idxelement><expression><![CDATA[lower(name)]]></expression></idxelement>
</index>
<constraint name="order_seller_fk" type="fk-constr" comparison-type="MATCH SIMPLE" upd-action="NO ACTION" del-action="SET NULL" ref-table="public.customer" table="public.order">
	<columns names="seller_id" ref-type="src-columns"/>
	<columns names="id" ref-type="dst-columns"/>
</constraint>
<relationship name="customer_has_many_order" type="rel1n" src-table="public.customer" dst-table="public.order" src-required="true" dst-required="false" del-action="CASCADE" upd-action="CASCADE"></relationship>
<relationship name="order_product" type="relnn" table-name="order_item" src-table="public.order" dst-table="public.product" src-required="false" dst-required="false">
	<column name="quantity" not-null="true"><type name="integer" length="0"/></column>
</relationship>
<relationship name="rel_order_customer" type="relfk" src-table="public.order" dst-table="public.customer" reference-fk="order_seller_fk"></relationship>
<view name="active_customers">
	<schema name="public"/>
	<definition><![CDATA[SELECT * FROM customer]]></definition>
</view>
</dbmodel>`

func tableNamed(test *testing.T, model lynxmodelerDtos.ModelDto, name string) *lynxmodelerDtos.TableDto {
	test.Helper()
	for tableIndex := range model.Tables {
		if model.Tables[tableIndex].Name == name {
			return &model.Tables[tableIndex]
		}
	}
	test.Fatalf("table %q not found", name)
	return nil
}

func hasIssue(issues []lynxmodelerDtos.IssueDto, code string) bool {
	for _, issue := range issues {
		if issue.Code == code {
			return true
		}
	}
	return false
}

func importSample(test *testing.T) lynxmodelerDtos.ModelDto {
	test.Helper()
	model, issues, err := ImportPgModeler([]byte(pgModelerSample), "")
	if err != nil {
		test.Fatalf("unexpected import error: %v", err)
	}
	if !hasIssue(issues, "objectsPreserved") {
		test.Errorf("expected preserved objects warning, got %+v", issues)
	}
	return model
}

func TestImportPgModelerTablesAndColumns(test *testing.T) {
	model := importSample(test)
	if model.Name != "loja" || model.Dialect != lynxmodelerDtos.DialectPostgres {
		test.Fatalf("unexpected model header: %q %q", model.Name, model.Dialect)
	}
	customer := tableNamed(test, model, "customer")
	if customer.Comment != "Clientes da loja" || customer.PrimaryKey == nil || customer.PrimaryKey.Columns[0] != "id" {
		test.Fatalf("unexpected customer table: %+v", customer)
	}
	identity := findColumn(customer, "id")
	if !identity.Identity || !identity.NotNull || identity.DataType != "bigint" {
		test.Errorf("unexpected id column: %+v", identity)
	}
	name := findColumn(customer, "name")
	if name.DataType != "varchar" || name.Length == nil || *name.Length != 120 || name.Comment != "Nome completo" {
		test.Errorf("unexpected name column: %+v", name)
	}
	credit := findColumn(customer, "credit")
	if credit.Length == nil || *credit.Length != 10 || credit.Scale == nil || *credit.Scale != 2 {
		test.Errorf("unexpected credit column: %+v", credit)
	}
	if createdAt := findColumn(customer, "created_at"); createdAt.DataType != "timestamptz" || createdAt.DefaultValue != "now()" {
		test.Errorf("unexpected created_at column: %+v", createdAt)
	}
	if tags := findColumn(customer, "tags"); tags.Dimensions != 1 {
		test.Errorf("expected array column, got %+v", tags)
	}
	if len(customer.Checks) != 1 || customer.Checks[0].Expression != "credit >= 0" {
		test.Errorf("unexpected checks: %+v", customer.Checks)
	}
	if len(customer.Indexes) != 1 || strings.Join(customer.Indexes[0].Columns, "|") != "name|lower(name)" {
		test.Errorf("unexpected indexes: %+v", customer.Indexes)
	}
	if position, found := model.Layout.Positions[customer.ID]; !found || position.X != 100 || position.Y != 120 {
		test.Errorf("expected imported position, got %+v", model.Layout.Positions)
	}
	if len(model.Sequences) != 1 || model.Sequences[0].Start != 100 {
		test.Errorf("unexpected sequences: %+v", model.Sequences)
	}
	if len(model.Preserved) != 2 {
		test.Errorf("expected role and view preserved, got %+v", model.Preserved)
	}
}

func TestImportPgModelerMaterializesRelationships(test *testing.T) {
	model := importSample(test)
	customer := tableNamed(test, model, "customer")
	order := tableNamed(test, model, "order")

	generated := findColumn(order, "id_customer")
	if generated == nil || generated.DataType != "bigint" || !generated.NotNull || generated.Identity {
		test.Fatalf("expected generated id_customer column, got %+v", order.Columns)
	}
	if len(order.ForeignKeys) != 2 {
		test.Fatalf("expected relationship fk and explicit fk, got %+v", order.ForeignKeys)
	}
	relationshipKey := order.ForeignKeys[0]
	if relationshipKey.Name != "customer_fk" || relationshipKey.ReferencedTableID != customer.ID || relationshipKey.OnDelete != "CASCADE" {
		test.Errorf("unexpected relationship fk: %+v", relationshipKey)
	}
	if explicitKey := order.ForeignKeys[1]; explicitKey.Name != "order_seller_fk" || explicitKey.OnDelete != "SET NULL" {
		test.Errorf("unexpected explicit fk: %+v", explicitKey)
	}

	junction := tableNamed(test, model, "order_item")
	if junction.PrimaryKey == nil || strings.Join(junction.PrimaryKey.Columns, ",") != "id_order,code_product" {
		test.Fatalf("unexpected junction primary key: %+v", junction.PrimaryKey)
	}
	if productCode := findColumn(junction, "code_product"); productCode == nil || productCode.DataType != "integer" {
		test.Errorf("serial must become integer in the junction table: %+v", junction.Columns)
	}
	if findColumn(junction, "quantity") == nil || len(junction.ForeignKeys) != 2 {
		test.Errorf("unexpected junction table: %+v", junction)
	}
}

func TestImportPgModelerRejectsOtherFiles(test *testing.T) {
	if _, _, err := ImportPgModeler([]byte(`<project></project>`), ""); err == nil {
		test.Fatal("expected error for a non pgModeler file")
	}
	if _, _, err := ImportPgModeler([]byte(`not xml`), ""); err == nil {
		test.Fatal("expected error for invalid content")
	}
}

func TestGeneratePostgresDdl(test *testing.T) {
	model := importSample(test)
	ddl, err := GenerateDdl(model)
	if err != nil {
		test.Fatalf("unexpected error: %v", err)
	}
	expectedFragments := []string{
		`CREATE SEQUENCE public.invoice_seq INCREMENT BY 1 MINVALUE 1 MAXVALUE 999999 START WITH 100 NO CYCLE;`,
		"CREATE TABLE public.customer (\n  id bigint GENERATED BY DEFAULT AS IDENTITY NOT NULL,",
		`name varchar(120) NOT NULL`,
		`credit numeric(10,2)`,
		`created_at timestamptz DEFAULT now()`,
		`tags text[]`,
		`CONSTRAINT customer_pk PRIMARY KEY (id)`,
		`CONSTRAINT credit_ck CHECK (credit >= 0)`,
		`CREATE TABLE public."order" (`,
		`COMMENT ON COLUMN public.customer.name IS 'Nome completo';`,
		`ALTER TABLE public."order" ADD CONSTRAINT customer_fk FOREIGN KEY (id_customer) REFERENCES public.customer (id) ON DELETE CASCADE ON UPDATE CASCADE;`,
		`CREATE INDEX customer_name_idx ON public.customer (name, lower(name));`,
	}
	for _, fragment := range expectedFragments {
		if !strings.Contains(ddl, fragment) {
			test.Errorf("expected DDL to contain %q\n%s", fragment, ddl)
		}
	}
	if strings.Index(ddl, "ALTER TABLE") < strings.LastIndex(ddl, "CREATE TABLE") {
		test.Error("foreign keys must be created after every table")
	}
}

func TestConvertToOracleAndGenerateDdl(test *testing.T) {
	model := importSample(test)
	converted, issues, err := ConvertModel(model, lynxmodelerDtos.DialectOracle)
	if err != nil {
		test.Fatalf("unexpected error: %v", err)
	}
	customer := tableNamed(test, converted, "customer")
	if customer.Schema != "" {
		test.Errorf("public schema must be dropped for Oracle, got %q", customer.Schema)
	}
	if name := findColumn(customer, "name"); name.DataType != "VARCHAR2" || *name.Length != 120 {
		test.Errorf("unexpected converted name column: %+v", name)
	}
	if createdAt := findColumn(customer, "created_at"); createdAt.DataType != "TIMESTAMP WITH TIME ZONE" || createdAt.DefaultValue != "CURRENT_TIMESTAMP" {
		test.Errorf("unexpected converted created_at column: %+v", createdAt)
	}
	if tags := findColumn(customer, "tags"); tags.DataType != "CLOB" || tags.Dimensions != 0 {
		test.Errorf("arrays must become CLOB: %+v", tags)
	}
	order := tableNamed(test, converted, "order")
	if id := findColumn(order, "id"); id.DataType != "NUMBER" || *id.Length != 19 || !id.Identity {
		test.Errorf("bigserial must become an identity NUMBER(19): %+v", id)
	}
	if order.ForeignKeys[0].OnUpdate != "" {
		test.Errorf("ON UPDATE must be removed for Oracle: %+v", order.ForeignKeys[0])
	}
	for _, code := range []string{"arrayConverted", "updateActionRemoved"} {
		if !hasIssue(issues, code) {
			test.Errorf("expected issue %q, got %+v", code, issues)
		}
	}
	if model.Tables[0].Columns[1].DataType != "varchar" {
		test.Error("conversion must not change the original model")
	}

	ddl, err := GenerateDdl(converted)
	if err != nil {
		test.Fatalf("unexpected error: %v", err)
	}
	expectedFragments := []string{
		`CREATE SEQUENCE invoice_seq INCREMENT BY 1 MINVALUE 1 MAXVALUE 999999 START WITH 100 NOCYCLE;`,
		`id NUMBER(19) GENERATED BY DEFAULT AS IDENTITY NOT NULL`,
		`created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP`,
		`CREATE TABLE "order" (`,
		`ADD CONSTRAINT customer_fk FOREIGN KEY (id_customer) REFERENCES customer (id) ON DELETE CASCADE;`,
	}
	for _, fragment := range expectedFragments {
		if !strings.Contains(ddl, fragment) {
			test.Errorf("expected DDL to contain %q\n%s", fragment, ddl)
		}
	}
	if strings.Contains(ddl, "CREATE SCHEMA") {
		test.Error("Oracle DDL must not create schemas")
	}
}

func TestConvertBackToPostgres(test *testing.T) {
	oracleModel, _, err := ConvertModel(importSample(test), lynxmodelerDtos.DialectOracle)
	if err != nil {
		test.Fatalf("unexpected error: %v", err)
	}
	postgresModel, _, err := ConvertModel(oracleModel, lynxmodelerDtos.DialectPostgres)
	if err != nil {
		test.Fatalf("unexpected error: %v", err)
	}
	customer := tableNamed(test, postgresModel, "customer")
	if customer.Schema != "public" {
		test.Errorf("expected public schema back, got %q", customer.Schema)
	}
	if id := findColumn(customer, "id"); id.DataType != "bigint" {
		test.Errorf("NUMBER(19) must become bigint, got %+v", id)
	}
	if name := findColumn(customer, "name"); name.DataType != "varchar" || *name.Length != 120 {
		test.Errorf("VARCHAR2 must become varchar, got %+v", name)
	}
}

func TestValidateModel(test *testing.T) {
	model := importSample(test)
	issues, err := ValidateModel(model)
	if err != nil {
		test.Fatalf("unexpected error: %v", err)
	}
	for _, issue := range issues {
		if issue.Severity == lynxmodelerDtos.SeverityError {
			test.Errorf("imported sample must not have errors, got %+v", issue)
		}
	}
	if !hasIssue(issues, "foreignKeyWithoutIndex") || !hasIssue(issues, "reservedWord") {
		test.Errorf("expected missing index and reserved word warnings, got %+v", issues)
	}

	broken := cloneModel(model)
	order := tableNamed(test, broken, "order")
	order.Columns = append(order.Columns, lynxmodelerDtos.ColumnDto{Name: "id", DataType: "integer"})
	order.ForeignKeys[0].ReferencedTableID = "missing"
	customer := tableNamed(test, broken, "customer")
	customer.Columns = append(customer.Columns, lynxmodelerDtos.ColumnDto{Name: strings.Repeat("x", 70), DataType: ""})
	issues, _ = ValidateModel(broken)
	for _, code := range []string{"duplicateColumn", "foreignKeyTargetMissing", "identifierTooLong", "dataTypeRequired"} {
		if !hasIssue(issues, code) {
			test.Errorf("expected issue %q, got %+v", code, issues)
		}
	}

	oracleModel, _, _ := ConvertModel(model, lynxmodelerDtos.DialectOracle)
	oracleCustomer := tableNamed(test, oracleModel, "customer")
	oracleCustomer.Columns = append(oracleCustomer.Columns, lynxmodelerDtos.ColumnDto{Name: "description", DataType: "VARCHAR2"})
	issues, _ = ValidateModel(oracleModel)
	if !hasIssue(issues, "lengthRequired") {
		test.Errorf("VARCHAR2 without length must be an error, got %+v", issues)
	}
}

func TestModelFileRoundTrip(test *testing.T) {
	model := importSample(test)
	content, err := MarshalModelFile(model)
	if err != nil {
		test.Fatalf("unexpected error: %v", err)
	}
	parsed, err := ParseModelFile(content)
	if err != nil {
		test.Fatalf("unexpected error: %v", err)
	}
	if len(parsed.Tables) != len(model.Tables) || parsed.Tables[0].ID != model.Tables[0].ID {
		test.Fatalf("round trip lost data: %+v", parsed.Tables)
	}
	if _, err := ParseModelFile([]byte(`{"format":"other"}`)); err == nil {
		test.Error("expected error for a foreign file")
	}
	if _, err := ParseModelFile([]byte(`{"format":"lynxmodeler","version":99,"dialect":"postgres"}`)); err == nil {
		test.Error("expected error for a newer format version")
	}
}

func TestQuoteIdentifier(test *testing.T) {
	cases := []struct {
		dialect  *Dialect
		name     string
		expected string
	}{
		{postgresDialect, "customer", "customer"},
		{postgresDialect, "Customer", `"Customer"`},
		{postgresDialect, "user", `"user"`},
		{oracleDialect, "customer", "customer"},
		{oracleDialect, "order", `"order"`},
		{oracleDialect, "my table", `"my table"`},
	}
	for _, testCase := range cases {
		if quoted := testCase.dialect.QuoteIdentifier(testCase.name); quoted != testCase.expected {
			test.Errorf("%s: QuoteIdentifier(%q) = %q, want %q", testCase.dialect.name, testCase.name, quoted, testCase.expected)
		}
	}
}

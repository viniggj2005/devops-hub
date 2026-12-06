package lynxmodelerFunctions

import (
	"os"
	"strings"
	"testing"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

func dictionarySampleModel() lynxmodelerDtos.ModelDto {
	length := 120
	return lynxmodelerDtos.ModelDto{
		Name:    "loja",
		Dialect: lynxmodelerDtos.DialectPostgres,
		Types: []lynxmodelerDtos.UserTypeDto{
			{ID: "status", Kind: lynxmodelerDtos.TypeKindEnum, Name: "order_status", Schema: "public", Values: []string{"open", "paid"}},
		},
		Tables: []lynxmodelerDtos.TableDto{
			{
				ID:     "order",
				Name:   "order",
				Schema: "sales",
				Columns: []lynxmodelerDtos.ColumnDto{
					{ID: "order-id", Name: "id", DataType: "bigserial", NotNull: true},
					{ID: "order-customer", Name: "customer_id", DataType: "bigint", NotNull: true},
					{ID: "order-status", Name: "status", DataType: "order_status", DefaultValue: "'open'"},
				},
				PrimaryKey: &lynxmodelerDtos.PrimaryKeyDto{Name: "order_pk", Columns: []string{"id"}},
				ForeignKeys: []lynxmodelerDtos.ForeignKeyDto{
					{Name: "order_customer_fk", Columns: []string{"customer_id"}, OnDelete: "cascade", ReferencedTableID: "customer", ReferencedColumns: []string{"id"}},
				},
			},
			{
				ID:      "customer",
				Name:    "customer",
				Schema:  "public",
				Comment: "Clientes <da> loja",
				Columns: []lynxmodelerDtos.ColumnDto{
					{ID: "customer-id", Name: "id", DataType: "bigint", NotNull: true, Identity: true},
					{ID: "customer-name", Name: "name", DataType: "varchar", Length: &length, Comment: "Nome completo"},
				},
				PrimaryKey: &lynxmodelerDtos.PrimaryKeyDto{Name: "customer_pk", Columns: []string{"id"}},
				Uniques:    []lynxmodelerDtos.UniqueConstraintDto{{Name: "customer_name_uq", Columns: []string{"name"}}},
			},
		},
	}
}

func TestGenerateDataDictionary(t *testing.T) {
	labels := lynxmodelerDtos.DataDictionaryLabelsDto{Title: "Dicionário de dados", Language: "pt-BR", Tables: "Tabelas", ReferencedBy: "Referenciada por"}
	page, err := GenerateDataDictionary(dictionarySampleModel(), labels)
	if err != nil {
		t.Fatalf("GenerateDataDictionary: %v", err)
	}
	expectations := []string{
		`<html lang="pt-BR">`,
		"Dicionário de dados · loja",
		"Clientes &lt;da&gt; loja",
		"varchar(120)",
		`<a href="#type-1">order_status</a>`,
		`<a href="#table-1">customer</a> (id)`,
		`<a href="#table-2">sales.order</a> (customer_id)`,
		"CASCADE",
		`<span class="badge uq"`,
	}
	for _, expected := range expectations {
		if !strings.Contains(page, expected) {
			t.Errorf("data dictionary is missing %q", expected)
		}
	}
	if strings.Index(page, `id="table-1" data-name="customer"`) < 0 {
		t.Errorf("tables should be sorted by name")
	}
	if outputPath := os.Getenv("LYNX_TEST_DICTIONARY_OUTPUT"); outputPath != "" {
		if err := os.WriteFile(outputPath, []byte(page), 0o644); err != nil {
			t.Fatalf("write preview: %v", err)
		}
	}
}

func TestGenerateDataDictionaryRejectsUnknownDialect(t *testing.T) {
	model := dictionarySampleModel()
	model.Dialect = "sqlite"
	if _, err := GenerateDataDictionary(model, lynxmodelerDtos.DataDictionaryLabelsDto{}); err == nil {
		t.Fatal("expected an unsupported dialect error")
	}
}

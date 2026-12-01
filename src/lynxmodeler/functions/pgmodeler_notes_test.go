package lynxmodelerFunctions

import (
	"testing"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

const notesFixture = `<?xml version="1.0" encoding="UTF-8"?>
<dbmodel pgmodeler-ver="1.1.3" default-schema="public">
<database name="loja"/>
<table name="customer">
	<schema name="public"/>
	<column name="id" not-null="true"><type name="integer" length="0"/></column>
	<constraint name="customer_pk" type="pk-constr" table="public.customer"><columns names="id" ref-type="src-columns"/></constraint>
</table>
<table name="orders">
	<schema name="public"/>
	<column name="id" not-null="true"><type name="integer" length="0"/></column>
	<column name="customer_id"><type name="integer" length="0"/></column>
	<constraint name="orders_pk" type="pk-constr" table="public.orders"><columns names="id" ref-type="src-columns"/></constraint>
</table>
<constraint name="orders_customer_fk" type="fk-constr" comparison-type="MATCH SIMPLE" upd-action="NO ACTION" del-action="NO ACTION" ref-table="public.customer" table="public.orders">
	<columns names="customer_id" ref-type="src-columns"/>
	<columns names="id" ref-type="dst-columns"/>
</constraint>
<relationship name="customer_has_many_orders" type="relfk" src-table="public.orders" dst-table="public.customer" reference-fk="orders_customer_fk" src-required="false" dst-required="false">
	<label ref-type="name-label"><position x="12" y="-8"/></label>
</relationship>
<textbox name="readme" layers="0" width="240" font-size="9">
	<position x="100" y="-50"/>
	<comment><![CDATA[Pedidos
são do e-commerce]]></comment>
</textbox>
</dbmodel>`

func TestImportPgModelerNotesAndLabels(test *testing.T) {
	model, issues, err := ImportPgModeler([]byte(notesFixture), "")
	if err != nil {
		test.Fatal(err)
	}
	for _, issue := range issues {
		if issue.Code == "objectsPreserved" {
			test.Errorf("textboxes must become notes, not preserved objects: %+v", issue)
		}
	}
	if len(model.Notes) != 1 {
		test.Fatalf("expected one note, got %+v", model.Notes)
	}
	note := model.Notes[0]
	if note.Text != "Pedidos\nsão do e-commerce" || note.X != 100 || note.Y != -50 || note.Width != 240 || note.Color != "yellow" || note.ID == "" {
		test.Errorf("unexpected note: %+v", note)
	}
	label := model.Tables[1].ForeignKeys[0].Label
	if label == nil || label.X != 12 || label.Y != -8 {
		test.Errorf("relationship name label must become the foreign key label, got %+v", label)
	}

	exported, err := ExportPgModeler(model, nil)
	if err != nil {
		test.Fatal(err)
	}
	expectFragments(test, string(exported), []string{
		`<textbox name="note_1" layers="0" width="240" font-size="9">`,
		"<![CDATA[Pedidos\nsão do e-commerce]]>",
		`<label ref-type="name-label">`,
		`<position x="12" y="-8"/>`,
	})

	reimported, _, err := ImportPgModeler(exported, "")
	if err != nil {
		test.Fatal(err)
	}
	if len(reimported.Notes) != 1 || reimported.Notes[0].Text != note.Text {
		test.Errorf("note lost on the round trip: %+v", reimported.Notes)
	}
	if relabel := reimported.Tables[1].ForeignKeys[0].Label; relabel == nil || *relabel != *label {
		test.Errorf("label lost on the round trip: %+v", relabel)
	}
}

func TestNormalizeNotes(test *testing.T) {
	model := lynxmodelerDtos.ModelDto{Name: "loja", Dialect: lynxmodelerDtos.DialectPostgres, Notes: []lynxmodelerDtos.NoteDto{{Text: "x", Color: "purple"}}}
	NormalizeModel(&model)
	note := model.Notes[0]
	if note.ID == "" || note.Color != lynxmodelerDtos.NoteColorDefault || note.Width < lynxmodelerDtos.NoteMinWidth || note.Height < lynxmodelerDtos.NoteMinHeight {
		test.Errorf("note was not normalized: %+v", note)
	}
}

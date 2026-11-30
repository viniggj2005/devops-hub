package lynxmodelerFunctions

import (
	"strings"
	"testing"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

const pgModelerSchemaSample = `<?xml version="1.0" encoding="UTF-8"?>
<dbmodel pgmodeler-ver="1.1.3" default-schema="app" default-owner="postgres">
<database name="new_database" is-template="false" allow-conns="true"></database>
<schema name="public" layers="0" sql-disabled="true"></schema>
<schema name="app" layers="0"><role name="postgres"/></schema>
<usertype name="origin_types" configuration="enumeration">
	<schema name="app"/>
	<enumeration label="CHAT"/>
	<enumeration label="EMAIL"/>
</usertype>
<usertype name="address" configuration="composite">
	<schema name="app"/>
	<typeattrib name="street"><type name="character varying" length="120"/></typeattrib>
</usertype>
<domain name="email" not-null="true">
	<schema name="app"/>
	<type name="varchar" length="320"/>
	<constraint name="email_ck" type="check"><expression><![CDATA[VALUE LIKE '%@%']]></expression></constraint>
</domain>
<table name="forms">
	<schema name="app"/>
	<position x="1420" y="220"/>
	<column name="id" not-null="true"><type name="serial" length="0"/></column>
	<constraint name="form_pk" type="pk-constr" table="app.forms"><columns names="id" ref-type="src-columns"/></constraint>
</table>
<table name="surveys">
	<schema name="app"/>
	<comment> <![CDATA[Enquetes.]]> </comment>
	<position x="640" y="120"/>
	<column name="id" not-null="true"><type name="serial" length="0"/></column>
	<column name="origin" not-null="true"><type name="app.origin_types" length="0"/></column>
	<column name="deleted_at"><type name="timestamptz" length="0"/></column>
	<constraint name="surveys_pk" type="pk-constr" table="app.surveys"><columns names="id" ref-type="src-columns"/></constraint>
	<customidxs object-type="column"><object name="id_forms" index="2"/></customidxs>
</table>
<table name="questions">
	<schema name="app"/>
	<column name="id" not-null="true"><type name="serial" length="0"/></column>
	<constraint name="questions_pk" type="pk-constr" table="app.questions"><columns names="id" ref-type="src-columns"/></constraint>
</table>
<table name="categories">
	<schema name="app"/>
	<column name="id" not-null="true"><type name="serial" length="0"/></column>
	<column name="id_parent"><type name="integer" length="0"/></column>
	<constraint name="categories_pk" type="pk-constr" table="app.categories"><columns names="id" ref-type="src-columns"/></constraint>
</table>
<relationship name="surveys_has_one_form" type="rel11" src-col-pattern="{sc}_{st}" uq-pattern="{dt}_uq" src-fk-pattern="{st}_fk"
	 src-table="app.forms" dst-table="app.surveys" src-required="false" dst-required="false"/>
<relationship name="form_has_many_questions" type="rel1n" src-col-pattern="{sc}_{st}" src-fk-pattern="{st}_fk"
	 src-table="app.forms" dst-table="app.questions" src-required="true" dst-required="false"/>
<constraint name="parent_fk" type="fk-constr" upd-action="NO ACTION" del-action="NO ACTION" ref-table="app.categories" table="app.categories">
	<columns names="id_parent" ref-type="src-columns"/>
	<columns names="id" ref-type="dst-columns"/>
</constraint>
<relationship name="rel_categories_categories" type="relfk" src-table="app.categories" dst-table="app.categories" reference-fk="parent_fk">
	<line><position x="1048" y="-1022"/><position x="916" y="-1113"/></line>
</relationship>
</dbmodel>`

func TestImportPgModelerTypesAndRelationshipDetails(test *testing.T) {
	model, issues, err := ImportPgModeler([]byte(pgModelerSchemaSample), "")
	if err != nil {
		test.Fatalf("unexpected import error: %v", err)
	}
	if hasIssue(issues, "objectsPreserved") {
		test.Errorf("user types and domains must be imported, got %+v", issues)
	}
	if len(model.Schemas) != 1 || model.Schemas[0] != "app" {
		test.Errorf("expected only the app schema, got %v", model.Schemas)
	}
	kinds := map[string]string{}
	for _, userType := range model.Types {
		kinds[userType.Name] = userType.Kind
	}
	if kinds["origin_types"] != lynxmodelerDtos.TypeKindEnum || kinds["address"] != lynxmodelerDtos.TypeKindComposite || kinds["email"] != lynxmodelerDtos.TypeKindDomain {
		test.Fatalf("unexpected imported types %+v", model.Types)
	}
	for _, userType := range model.Types {
		if userType.Name == "email" && (userType.Check != "VALUE LIKE '%@%'" || !userType.NotNull || *userType.Length != 320) {
			test.Errorf("domain not imported correctly: %+v", userType)
		}
		if userType.Name == "address" && userType.Attributes[0].DataType != "varchar" {
			test.Errorf("composite attribute type not normalized: %+v", userType.Attributes)
		}
	}

	surveys := tableNamed(test, model, "surveys")
	columnNames := make([]string, len(surveys.Columns))
	for columnIndex, column := range surveys.Columns {
		columnNames[columnIndex] = column.Name
	}
	if strings.Join(columnNames, ",") != "id,origin,id_forms,deleted_at" {
		test.Errorf("customidxs column order not applied, got %v", columnNames)
	}
	if surveys.Comment != "Enquetes." {
		test.Errorf("comment must be trimmed, got %q", surveys.Comment)
	}
	surveyForeignKey := surveys.ForeignKeys[0]
	if surveyForeignKey.OnDelete != "SET NULL" || surveyForeignKey.OnUpdate != "CASCADE" || len(surveys.Uniques) != 1 {
		test.Errorf("optional 1:1 relationship should use SET NULL/CASCADE and a unique, got %+v / %+v", surveyForeignKey, surveys.Uniques)
	}
	questions := tableNamed(test, model, "questions")
	if questions.ForeignKeys[0].OnDelete != "RESTRICT" || !findColumn(questions, "id_forms").NotNull {
		test.Errorf("required 1:N relationship should be NOT NULL with RESTRICT, got %+v", questions.ForeignKeys[0])
	}
	if questions.ForeignKeys[0].Name != surveyForeignKey.Name {
		test.Fatalf("sample expects both relationships to generate forms_fk, got %q and %q", questions.ForeignKeys[0].Name, surveyForeignKey.Name)
	}

	categories := tableNamed(test, model, "categories")
	if points := model.Layout.Edges[categories.ID+":parent_fk"]; len(points) != 2 || points[0].X != 1048 {
		test.Errorf("relationship line points must become edge waypoints, got %+v", model.Layout.Edges)
	}

	validation, _ := ValidateModel(model)
	for _, issue := range validation {
		if issue.Severity == lynxmodelerDtos.SeverityError || issue.Code == "unknownDataType" {
			test.Errorf("unexpected validation issue %+v", issue)
		}
	}
	oracleModel, conversionIssues, _ := ConvertModel(model, lynxmodelerDtos.DialectOracle)
	if !hasIssue(conversionIssues, "constraintRenamed") {
		test.Error("Oracle constraint names are unique per schema, so the repeated forms_fk must be renamed and reported")
	}
	oracleModel.Types = nil
	oracleIssues, _ := ValidateModel(oracleModel)
	if hasIssue(oracleIssues, "duplicateObjectName") {
		test.Errorf("the converted model must not keep repeated constraint names: %+v", oracleIssues)
	}
}

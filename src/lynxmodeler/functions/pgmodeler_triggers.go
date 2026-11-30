package lynxmodelerFunctions

import (
	"regexp"
	"strconv"
	"strings"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

const (
	ruleEventPrefix  = "ON "
	ruleInsteadType  = "DO INSTEAD"
	ruleAlsoType     = "DO ALSO"
	functionKind     = "function"
	genericSqlSuffix = "_sql"
)

var signatureArguments = regexp.MustCompile(`\s*\(.*\)\s*$`)

type dbmFunctionReference struct {
	Signature string `xml:"signature,attr"`
}

type dbmTrigger struct {
	Name         string               `xml:"name,attr"`
	Table        string               `xml:"table,attr"`
	PerLine      string               `xml:"per-line,attr"`
	Columns      dbmColumnList        `xml:"columns"`
	Comment      string               `xml:"comment"`
	Function     dbmFunctionReference `xml:"function"`
	InsEvent     string               `xml:"ins-event,attr"`
	DelEvent     string               `xml:"del-event,attr"`
	UpdEvent     string               `xml:"upd-event,attr"`
	Condition    string               `xml:"condition"`
	Arguments    string               `xml:"arguments,attr"`
	Constraint   string               `xml:"constraint,attr"`
	TruncEvent   string               `xml:"trunc-event,attr"`
	FiringType   string               `xml:"firing-type,attr"`
	OldTableName string               `xml:"old-table-name,attr"`
	NewTableName string               `xml:"new-table-name,attr"`
}

type dbmRule struct {
	Name      string `xml:"name,attr"`
	Table     string `xml:"table,attr"`
	Comment   string `xml:"comment"`
	Commands  string `xml:"commands"`
	ExecType  string `xml:"exec-type,attr"`
	EventType string `xml:"event-type,attr"`
	Condition string `xml:"condition"`
}

func (trigger dbmTrigger) supported() bool {
	return !isTrue(trigger.Constraint) && trigger.OldTableName == "" && trigger.NewTableName == ""
}

func (importer *pgModelerImport) ownerTable(reference string, ownerTable string, objectName string) *lynxmodelerDtos.TableDto {
	if reference == "" {
		reference = ownerTable
	}
	table, found := importer.tables[importer.qualified(reference)]
	if !found {
		importer.warn("constraintTableMissing", reference, map[string]string{"constraint": objectName})
		return nil
	}
	return table
}

func (importer *pgModelerImport) addTrigger(trigger dbmTrigger, ownerTable string) {
	table := importer.ownerTable(trigger.Table, ownerTable, trigger.Name)
	if table == nil {
		return
	}
	if !trigger.supported() {
		importer.warn("triggerNotSupported", table.Name, map[string]string{"name": trigger.Name})
		return
	}
	events := []string{}
	flags := []struct {
		event   string
		enabled string
	}{{"INSERT", trigger.InsEvent}, {eventUpdate, trigger.UpdEvent}, {"DELETE", trigger.DelEvent}, {eventTruncate, trigger.TruncEvent}}
	for _, flag := range flags {
		if isTrue(flag.enabled) {
			events = append(events, flag.event)
		}
	}
	forEach := lynxmodelerDtos.TriggerForEachStmt
	if isTrue(trigger.PerLine) {
		forEach = lynxmodelerDtos.TriggerForEachRow
	}
	converted := lynxmodelerDtos.TriggerDto{
		Name:      trigger.Name,
		Events:    events,
		Timing:    trigger.FiringType,
		ForEach:   forEach,
		Columns:   splitNames(trigger.Columns.Names),
		Comment:   strings.TrimSpace(trigger.Comment),
		Function:  signatureArguments.ReplaceAllString(strings.TrimSpace(trigger.Function.Signature), ""),
		Arguments: splitNames(trigger.Arguments),
		Condition: strings.TrimSpace(trigger.Condition),
	}
	normalizeTrigger(&converted)
	table.Triggers = append(table.Triggers, converted)
}

func (importer *pgModelerImport) addRule(rule dbmRule, ownerTable string) {
	table := importer.ownerTable(rule.Table, ownerTable, rule.Name)
	if table == nil {
		return
	}
	table.Rules = append(table.Rules, lynxmodelerDtos.RuleDto{
		Name:      rule.Name,
		Event:     strings.TrimSpace(strings.TrimPrefix(strings.ToUpper(strings.TrimSpace(rule.EventType)), ruleEventPrefix)),
		Instead:   strings.EqualFold(strings.TrimSpace(rule.ExecType), ruleInsteadType),
		Comment:   strings.TrimSpace(rule.Comment),
		Commands:  splitSqlCommands(rule.Commands),
		Condition: strings.TrimSpace(rule.Condition),
	})
}

func (writer *pgModelerWriter) functionSignature(function string) (string, bool) {
	schema, name := "", normalizedFunction(function)
	if dot := strings.LastIndex(name, "."); dot >= 0 {
		schema, name = name[:dot], name[dot+1:]
	}
	for _, preserved := range writer.model.Preserved {
		if preserved.Kind != functionKind || !strings.EqualFold(preserved.Name, name) {
			continue
		}
		preservedSchema := writer.schemaOf(preserved.Schema)
		if schema == "" || strings.EqualFold(preservedSchema, schema) {
			return preservedSchema + "." + preserved.Name + "()", true
		}
	}
	return "", false
}

func (writer *pgModelerWriter) writeGenericSql(name string, definition string) {
	writer.line(0, "<genericsql"+attribute("name", name+genericSqlSuffix)+">")
	writer.line(1, "<definition> "+cdata(definition+";")+" </definition>")
	writer.line(0, "</genericsql>")
	writer.line(0, "")
}

func (writer *pgModelerWriter) writeTriggers() {
	sqlWriter := &ddlWriter{dialect: postgresDialect}
	for tableIndex := range writer.model.Tables {
		table := &writer.model.Tables[tableIndex]
		for _, trigger := range table.Triggers {
			if trigger.Name == "" || len(trigger.Events) == 0 {
				continue
			}
			signature, found := writer.functionSignature(trigger.Function)
			if !found {
				writer.writeGenericSql(trigger.Name, sqlWriter.triggerDefinition(table, trigger))
				continue
			}
			writer.line(0, "<trigger"+attribute("name", trigger.Name)+attribute("firing-type", trigger.Timing)+
				attribute("per-line", strconv.FormatBool(trigger.ForEach == lynxmodelerDtos.TriggerForEachRow))+attribute("constraint", "false"))
			eventFlags := attribute("ins-event", strconv.FormatBool(hasEvent(trigger.Events, "INSERT"))) +
				attribute("del-event", strconv.FormatBool(hasEvent(trigger.Events, "DELETE"))) +
				attribute("upd-event", strconv.FormatBool(hasEvent(trigger.Events, eventUpdate))) +
				attribute("trunc-event", strconv.FormatBool(hasEvent(trigger.Events, eventTruncate)))
			if len(trigger.Arguments) > 0 {
				eventFlags += attribute("arguments", strings.Join(trigger.Arguments, ","))
			}
			writer.line(1, " "+strings.TrimSpace(eventFlags))
			writer.line(1, " "+strings.TrimSpace(attribute("table", writer.qualifiedTable(table)))+">")
			writer.comment(1, trigger.Comment)
			if condition := strings.TrimSpace(trigger.Condition); condition != "" {
				writer.line(1, "<condition> "+cdata(condition)+" </condition>")
			}
			writer.line(1, "<function"+attribute("signature", signature)+"/>")
			if len(trigger.Columns) > 0 {
				writer.line(1, "<columns"+attribute("names", strings.Join(trigger.Columns, ","))+"/>")
			}
			writer.line(0, "</trigger>")
			writer.line(0, "")
		}
	}
}

func (writer *pgModelerWriter) writeRules() {
	for tableIndex := range writer.model.Tables {
		table := &writer.model.Tables[tableIndex]
		for _, rule := range table.Rules {
			if rule.Name == "" || !ruleEvents[strings.ToUpper(rule.Event)] {
				continue
			}
			execution := ruleAlsoType
			if rule.Instead {
				execution = ruleInsteadType
			}
			writer.line(0, "<rule"+attribute("name", rule.Name)+attribute("event-type", ruleEventPrefix+strings.ToUpper(rule.Event))+
				attribute("exec-type", execution)+attribute("table", writer.qualifiedTable(table))+">")
			writer.comment(1, rule.Comment)
			if condition := strings.TrimSpace(rule.Condition); condition != "" {
				writer.line(1, "<condition> "+cdata(condition)+" </condition>")
			}
			if commands := ruleCommands(rule); len(commands) > 0 {
				writer.line(1, "<commands> "+cdata(strings.Join(commands, ";"))+" </commands>")
			}
			writer.line(0, "</rule>")
			writer.line(0, "")
		}
	}
}

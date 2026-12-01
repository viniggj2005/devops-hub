package lynxmodelerFunctions

import (
	"regexp"
	"strings"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

const (
	eventUpdate   = "UPDATE"
	eventTruncate = "TRUNCATE"
)

var triggerEventOrder = []string{"INSERT", eventUpdate, "DELETE", eventTruncate}

var ruleEvents = wordSet([]string{"INSERT", "UPDATE", "DELETE"})

var functionCallSuffix = regexp.MustCompile(`\s*\(\s*\)\s*$`)

var blockBodyPattern = regexp.MustCompile(`(?is)^begin\b(.*)\bend$`)

var triggerTimings = wordSet([]string{
	lynxmodelerDtos.TriggerTimingAfter,
	lynxmodelerDtos.TriggerTimingBefore,
	lynxmodelerDtos.TriggerTimingInstead,
})

func normalizeTrigger(trigger *lynxmodelerDtos.TriggerDto) {
	trigger.Timing = strings.ToUpper(strings.Join(strings.Fields(trigger.Timing), " "))
	if !triggerTimings[trigger.Timing] {
		trigger.Timing = lynxmodelerDtos.TriggerTimingBefore
	}
	trigger.ForEach = strings.ToUpper(strings.TrimSpace(trigger.ForEach))
	if trigger.ForEach != lynxmodelerDtos.TriggerForEachStmt {
		trigger.ForEach = lynxmodelerDtos.TriggerForEachRow
	}
	trigger.Events = orderedEvents(trigger.Events)
	trigger.Function = functionCallSuffix.ReplaceAllString(strings.TrimSpace(trigger.Function), "")
	if trigger.Columns == nil {
		trigger.Columns = []string{}
	}
	if trigger.Arguments == nil {
		trigger.Arguments = []string{}
	}
	trigger.InitiallyDeferred = trigger.InitiallyDeferred && trigger.Deferrable
	trigger.Deferrable = trigger.Deferrable && trigger.Constraint
}

func orderedEvents(events []string) []string {
	selected := map[string]bool{}
	for _, event := range events {
		selected[strings.ToUpper(strings.TrimSpace(event))] = true
	}
	ordered := make([]string, 0, len(selected))
	for _, event := range triggerEventOrder {
		if selected[event] {
			ordered = append(ordered, event)
		}
	}
	return ordered
}

func hasEvent(events []string, wanted string) bool {
	for _, event := range events {
		if strings.EqualFold(event, wanted) {
			return true
		}
	}
	return false
}

func (writer *ddlWriter) triggerEvents(trigger lynxmodelerDtos.TriggerDto) string {
	events := make([]string, 0, len(trigger.Events))
	for _, event := range trigger.Events {
		if event == eventUpdate && len(trigger.Columns) > 0 {
			event += " OF " + writer.quotedList(trigger.Columns)
		}
		events = append(events, event)
	}
	return strings.Join(events, " OR ")
}

func (writer *ddlWriter) triggerArguments(trigger lynxmodelerDtos.TriggerDto) string {
	arguments := make([]string, len(trigger.Arguments))
	for argumentIndex, argument := range trigger.Arguments {
		arguments[argumentIndex] = sqlLiteral(argument)
	}
	return strings.Join(arguments, ", ")
}

func (writer *ddlWriter) triggerDefinition(table *lynxmodelerDtos.TableDto, trigger lynxmodelerDtos.TriggerDto) string {
	keyword := "CREATE TRIGGER "
	if writer.dialect == oracleDialect {
		keyword = "CREATE OR REPLACE TRIGGER "
	}
	if writer.dialect == postgresDialect && trigger.Constraint {
		keyword = "CREATE CONSTRAINT TRIGGER "
	}
	lines := []string{
		keyword + writer.dialect.QuoteIdentifier(trigger.Name),
		"  " + trigger.Timing + " " + writer.triggerEvents(trigger) + " ON " + writer.dialect.QualifiedName(table.Schema, table.Name),
	}
	if writer.dialect == mysqlDialect {
		return strings.Join(append(lines, "  FOR EACH ROW", mysqlTriggerBody(trigger.Body)), "\n")
	}
	if writer.dialect == postgresDialect {
		lines = append(lines, writer.postgresTriggerOptions(trigger)...)
	}
	if writer.dialect == postgresDialect || trigger.ForEach == lynxmodelerDtos.TriggerForEachRow {
		lines = append(lines, "  FOR EACH "+trigger.ForEach)
	}
	if condition := strings.TrimSpace(trigger.Condition); condition != "" {
		lines = append(lines, "  WHEN ("+stripOuterParentheses(condition)+")")
	}
	if writer.dialect == oracleDialect {
		lines = append(lines, strings.TrimRight(strings.TrimSpace(trigger.Body), ";"))
		return strings.Join(lines, "\n")
	}
	lines = append(lines, "  EXECUTE FUNCTION "+trigger.Function+"("+writer.triggerArguments(trigger)+")")
	return strings.Join(lines, "\n")
}

func (writer *ddlWriter) postgresTriggerOptions(trigger lynxmodelerDtos.TriggerDto) []string {
	options := []string{}
	if trigger.Constraint {
		if referenced := writer.tables[trigger.ReferencedTableID]; referenced != nil {
			options = append(options, "  FROM "+writer.dialect.QualifiedName(referenced.Schema, referenced.Name))
		}
		if deferrable := writer.deferrableClause(trigger.Deferrable, trigger.InitiallyDeferred); deferrable != "" {
			options = append(options, " "+deferrable)
		} else {
			options = append(options, "  NOT DEFERRABLE")
		}
	}
	transitions := []string{}
	if oldTable := strings.TrimSpace(trigger.OldTable); oldTable != "" {
		transitions = append(transitions, "OLD TABLE AS "+writer.dialect.QuoteIdentifier(oldTable))
	}
	if newTable := strings.TrimSpace(trigger.NewTable); newTable != "" {
		transitions = append(transitions, "NEW TABLE AS "+writer.dialect.QuoteIdentifier(newTable))
	}
	if len(transitions) > 0 {
		options = append(options, "  REFERENCING "+strings.Join(transitions, " "))
	}
	return options
}

func (writer *ddlWriter) createTrigger(table *lynxmodelerDtos.TableDto, trigger lynxmodelerDtos.TriggerDto) {
	if writer.dialect == oracleDialect {
		writer.addBlock(writer.triggerDefinition(table, trigger))
		return
	}
	if writer.dialect == mysqlDialect {
		writer.add(writer.triggerDefinition(table, trigger))
		return
	}
	writer.add(writer.triggerDefinition(table, trigger))
	if trigger.Comment != "" {
		writer.add("COMMENT ON TRIGGER " + writer.dialect.QuoteIdentifier(trigger.Name) + " ON " +
			writer.dialect.QualifiedName(table.Schema, table.Name) + " IS " + sqlLiteral(trigger.Comment))
	}
}

func (writer *ddlWriter) dropTrigger(table *lynxmodelerDtos.TableDto, name string) {
	if writer.dialect != postgresDialect {
		writer.add("DROP TRIGGER " + writer.dialect.QuoteIdentifier(name))
		return
	}
	writer.add("DROP TRIGGER " + writer.dialect.QuoteIdentifier(name) + " ON " + writer.dialect.QualifiedName(table.Schema, table.Name))
}

func ruleCommands(rule lynxmodelerDtos.RuleDto) []string {
	commands := make([]string, 0, len(rule.Commands))
	for _, command := range rule.Commands {
		if trimmed := strings.TrimRight(strings.TrimSpace(command), ";"); trimmed != "" {
			commands = append(commands, strings.TrimSpace(trimmed))
		}
	}
	return commands
}

func (writer *ddlWriter) ruleDefinition(table *lynxmodelerDtos.TableDto, rule lynxmodelerDtos.RuleDto) string {
	lines := []string{
		"CREATE RULE " + writer.dialect.QuoteIdentifier(rule.Name) + " AS",
		"  ON " + strings.ToUpper(rule.Event) + " TO " + writer.dialect.QualifiedName(table.Schema, table.Name),
	}
	if condition := strings.TrimSpace(rule.Condition); condition != "" {
		lines = append(lines, "  WHERE "+condition)
	}
	execution := "  DO ALSO "
	if rule.Instead {
		execution = "  DO INSTEAD "
	}
	commands := ruleCommands(rule)
	switch len(commands) {
	case 0:
		execution += "NOTHING"
	case 1:
		execution += commands[0]
	default:
		execution += "(\n    " + strings.Join(commands, ";\n    ") + "\n  )"
	}
	return strings.Join(append(lines, execution), "\n")
}

func (writer *ddlWriter) createRule(table *lynxmodelerDtos.TableDto, rule lynxmodelerDtos.RuleDto) {
	writer.add(writer.ruleDefinition(table, rule))
	if rule.Comment != "" {
		writer.add("COMMENT ON RULE " + writer.dialect.QuoteIdentifier(rule.Name) + " ON " +
			writer.dialect.QualifiedName(table.Schema, table.Name) + " IS " + sqlLiteral(rule.Comment))
	}
}

func (writer *ddlWriter) dropRule(table *lynxmodelerDtos.TableDto, name string) {
	writer.add("DROP RULE " + writer.dialect.QuoteIdentifier(name) + " ON " + writer.dialect.QualifiedName(table.Schema, table.Name))
}

func (writer *ddlWriter) tableTriggers(table *lynxmodelerDtos.TableDto) {
	for _, trigger := range table.Triggers {
		if trigger.Name != "" && len(trigger.Events) > 0 {
			writer.createTrigger(table, trigger)
		}
	}
}

func (writer *ddlWriter) tableRules(table *lynxmodelerDtos.TableDto) {
	if writer.dialect != postgresDialect {
		return
	}
	for _, rule := range table.Rules {
		if rule.Name != "" && ruleEvents[strings.ToUpper(rule.Event)] {
			writer.createRule(table, rule)
		}
	}
}

func normalizedStatement(value string) string {
	return strings.ToLower(whitespacePattern.ReplaceAllString(strings.TrimRight(strings.TrimSpace(value), ";"), " "))
}

func normalizedFunction(name string) string {
	return strings.ToLower(strings.ReplaceAll(functionCallSuffix.ReplaceAllString(strings.TrimSpace(name), ""), `"`, ""))
}

func unqualifiedFunction(name string) string {
	return name[strings.LastIndex(name, ".")+1:]
}

func sameFunction(first string, second string) bool {
	first, second = normalizedFunction(first), normalizedFunction(second)
	if !strings.Contains(first, ".") || !strings.Contains(second, ".") {
		return unqualifiedFunction(first) == unqualifiedFunction(second)
	}
	return first == second
}

func sameStrings(first []string, second []string) bool {
	if len(first) != len(second) {
		return false
	}
	for valueIndex := range first {
		if first[valueIndex] != second[valueIndex] {
			return false
		}
	}
	return true
}

func triggerChanged(renames map[string]string, base lynxmodelerDtos.TriggerDto, current lynxmodelerDtos.TriggerDto) bool {
	return base.Timing != current.Timing ||
		base.ForEach != current.ForEach ||
		!sameStrings(base.Events, current.Events) ||
		!sameStrings(base.Arguments, current.Arguments) ||
		!sameFunction(base.Function, current.Function) ||
		!sameColumnSet(translateNames(base.Columns, renames), current.Columns) ||
		normalizedExpression(base.Condition) != normalizedExpression(current.Condition) ||
		normalizedTriggerBody(base.Body) != normalizedTriggerBody(current.Body) ||
		base.Constraint != current.Constraint ||
		base.Deferrable != current.Deferrable ||
		base.InitiallyDeferred != current.InitiallyDeferred ||
		base.ReferencedTableID != current.ReferencedTableID ||
		!strings.EqualFold(strings.TrimSpace(base.OldTable), strings.TrimSpace(current.OldTable)) ||
		!strings.EqualFold(strings.TrimSpace(base.NewTable), strings.TrimSpace(current.NewTable))
}

func normalizedTriggerBody(body string) string {
	trimmed := strings.TrimRight(strings.TrimSpace(body), "; \t\r\n")
	if match := blockBodyPattern.FindStringSubmatch(trimmed); match != nil {
		trimmed = strings.TrimRight(strings.TrimSpace(match[1]), "; \t\r\n")
	}
	return normalizedStatement(trimmed)
}

func mysqlTriggerBody(body string) string {
	trimmed := strings.TrimRight(strings.TrimSpace(body), "; \t\r\n")
	if blockBodyPattern.MatchString(trimmed) {
		return trimmed
	}
	return "BEGIN\n  " + trimmed + ";\nEND"
}

func normalizedRuleText(value string) string {
	return strings.ReplaceAll(normalizedExpression(strings.TrimRight(strings.TrimSpace(value), ";")), lynxmodelerDtos.DefaultPostgresSchema+".", "")
}

func ruleChanged(base lynxmodelerDtos.RuleDto, current lynxmodelerDtos.RuleDto) bool {
	baseCommands, currentCommands := ruleCommands(base), ruleCommands(current)
	if len(baseCommands) != len(currentCommands) {
		return true
	}
	for commandIndex := range baseCommands {
		if normalizedRuleText(baseCommands[commandIndex]) != normalizedRuleText(currentCommands[commandIndex]) {
			return true
		}
	}
	return !strings.EqualFold(base.Event, current.Event) ||
		base.Instead != current.Instead ||
		normalizedRuleText(base.Condition) != normalizedRuleText(current.Condition)
}

func splitSqlCommands(script string) []string {
	commands := []string{}
	var builder strings.Builder
	depth, quote := 0, rune(0)
	flush := func() {
		if command := strings.TrimSpace(builder.String()); command != "" {
			commands = append(commands, command)
		}
		builder.Reset()
	}
	for _, character := range script {
		switch {
		case quote != 0:
			if character == quote {
				quote = 0
			}
		case character == '\'' || character == '"':
			quote = character
		case character == '(':
			depth++
		case character == ')' && depth > 0:
			depth--
		case character == ';' && depth == 0:
			flush()
			continue
		}
		builder.WriteRune(character)
	}
	flush()
	return commands
}

func commentLiteral(comment string) string {
	if comment == "" {
		return "NULL"
	}
	return sqlLiteral(comment)
}

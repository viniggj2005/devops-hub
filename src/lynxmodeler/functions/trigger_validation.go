package lynxmodelerFunctions

import (
	"strings"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

func (validator *validator) reportTrigger(code string, table *lynxmodelerDtos.TableDto, column string, name string) {
	validator.report(lynxmodelerDtos.SeverityError, code, table.Name, column, map[string]string{"name": name})
}

func (validator *validator) checkMysqlTrigger(table *lynxmodelerDtos.TableDto, trigger lynxmodelerDtos.TriggerDto) {
	if len(trigger.Events) > 1 {
		validator.reportTrigger("triggerSingleEvent", table, "", trigger.Name)
	}
	if trigger.ForEach == lynxmodelerDtos.TriggerForEachStmt {
		validator.reportTrigger("triggerStatementUnsupported", table, "", trigger.Name)
	}
	if strings.TrimSpace(trigger.Condition) != "" {
		validator.reportTrigger("triggerConditionUnsupported", table, "", trigger.Name)
	}
	if len(trigger.Columns) > 0 {
		validator.reportTrigger("triggerColumnsUnsupported", table, "", trigger.Name)
	}
}

func (validator *validator) checkTrigger(table *lynxmodelerDtos.TableDto, trigger lynxmodelerDtos.TriggerDto) {
	if strings.TrimSpace(trigger.Name) == "" {
		validator.report(lynxmodelerDtos.SeverityError, "triggerNameRequired", table.Name, "", nil)
		return
	}
	validator.checkIdentifier(trigger.Name, table.Name, "")
	if len(trigger.Events) == 0 {
		validator.reportTrigger("triggerEventsRequired", table, "", trigger.Name)
	}
	if validator.dialect != postgresDialect && strings.TrimSpace(trigger.Body) == "" {
		validator.reportTrigger("triggerBodyRequired", table, "", trigger.Name)
	}
	if validator.dialect == postgresDialect && trigger.Function == "" {
		validator.reportTrigger("triggerFunctionRequired", table, "", trigger.Name)
	}
	if trigger.Timing == lynxmodelerDtos.TriggerTimingInstead {
		validator.reportTrigger("triggerInsteadOfTable", table, "", trigger.Name)
	}
	if hasEvent(trigger.Events, eventTruncate) {
		if validator.dialect != postgresDialect {
			validator.reportTrigger("triggerTruncateUnsupported", table, "", trigger.Name)
		} else if trigger.ForEach == lynxmodelerDtos.TriggerForEachRow {
			validator.reportTrigger("triggerTruncatePerRow", table, "", trigger.Name)
		}
	}
	if validator.dialect == mysqlDialect {
		validator.checkMysqlTrigger(table, trigger)
		return
	}
	if validator.dialect == postgresDialect {
		validator.checkPostgresTriggerOptions(table, trigger)
	}
	if strings.TrimSpace(trigger.Condition) != "" && trigger.ForEach == lynxmodelerDtos.TriggerForEachStmt {
		validator.reportTrigger("triggerConditionPerStatement", table, "", trigger.Name)
	}
	if len(trigger.Columns) > 0 && !hasEvent(trigger.Events, eventUpdate) {
		validator.report(lynxmodelerDtos.SeverityWarning, "triggerColumnsWithoutUpdate", table.Name, "", map[string]string{"name": trigger.Name})
	}
	for _, column := range trigger.Columns {
		if findColumn(table, column) == nil {
			validator.reportTrigger("triggerColumnMissing", table, column, trigger.Name)
		}
	}
}

func (validator *validator) checkRule(table *lynxmodelerDtos.TableDto, rule lynxmodelerDtos.RuleDto) {
	if strings.TrimSpace(rule.Name) == "" {
		validator.report(lynxmodelerDtos.SeverityError, "ruleNameRequired", table.Name, "", nil)
		return
	}
	validator.checkIdentifier(rule.Name, table.Name, "")
	if !ruleEvents[strings.ToUpper(rule.Event)] {
		validator.report(lynxmodelerDtos.SeverityError, "ruleEventRequired", table.Name, "", map[string]string{"name": rule.Name})
	}
}

func (validator *validator) checkTriggersAndRules(table *lynxmodelerDtos.TableDto) {
	for _, trigger := range table.Triggers {
		validator.checkTrigger(table, trigger)
	}
	if len(table.Rules) > 0 && validator.dialect != postgresDialect {
		validator.report(lynxmodelerDtos.SeverityError, "rulesUnsupported", table.Name, "", nil)
		return
	}
	for _, rule := range table.Rules {
		validator.checkRule(table, rule)
	}
}

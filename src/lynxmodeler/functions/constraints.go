package lynxmodelerFunctions

import (
	"strings"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

func normalizeExclude(exclude *lynxmodelerDtos.ExcludeConstraintDto) {
	exclude.Method = strings.ToLower(strings.TrimSpace(exclude.Method))
	if exclude.Method == "" {
		exclude.Method = lynxmodelerDtos.DefaultExcludeMethod
	}
	if exclude.Elements == nil {
		exclude.Elements = []lynxmodelerDtos.ExcludeElementDto{}
	}
	exclude.InitiallyDeferred = exclude.InitiallyDeferred && exclude.Deferrable
}

func (writer *ddlWriter) deferrableClause(deferrable bool, initiallyDeferred bool) string {
	if !deferrable || writer.dialect == mysqlDialect {
		return ""
	}
	if initiallyDeferred {
		return " DEFERRABLE INITIALLY DEFERRED"
	}
	return " DEFERRABLE"
}

func (writer *ddlWriter) excludeElements(table *lynxmodelerDtos.TableDto, exclude lynxmodelerDtos.ExcludeConstraintDto) string {
	elements := make([]string, 0, len(exclude.Elements))
	for _, element := range exclude.Elements {
		expression := strings.TrimSpace(element.Expression)
		if findColumn(table, expression) != nil {
			expression = writer.dialect.QuoteIdentifier(expression)
		}
		elements = append(elements, expression+" WITH "+strings.TrimSpace(element.Operator))
	}
	return strings.Join(elements, ", ")
}

func (writer *ddlWriter) excludeClause(table *lynxmodelerDtos.TableDto, exclude lynxmodelerDtos.ExcludeConstraintDto) string {
	clause := writer.constraintPrefix(exclude.Name) + "EXCLUDE USING " + exclude.Method + " (" + writer.excludeElements(table, exclude) + ")"
	if where := strings.TrimSpace(exclude.Where); where != "" {
		clause += " WHERE (" + stripOuterParentheses(where) + ")"
	}
	return clause + writer.deferrableClause(exclude.Deferrable, exclude.InitiallyDeferred)
}

func (writer *ddlWriter) constraintComment(table *lynxmodelerDtos.TableDto, name string, comment string) {
	if writer.dialect != postgresDialect || name == "" {
		return
	}
	writer.add("COMMENT ON CONSTRAINT " + writer.dialect.QuoteIdentifier(name) + " ON " +
		writer.dialect.QualifiedName(table.Schema, table.Name) + " IS " + commentLiteral(comment))
}

func (writer *ddlWriter) tableConstraintComments(table *lynxmodelerDtos.TableDto) {
	if table.PrimaryKey != nil && table.PrimaryKey.Comment != "" {
		writer.constraintComment(table, table.PrimaryKey.Name, table.PrimaryKey.Comment)
	}
	for _, unique := range table.Uniques {
		if unique.Comment != "" {
			writer.constraintComment(table, unique.Name, unique.Comment)
		}
	}
	for _, check := range table.Checks {
		if check.Comment != "" {
			writer.constraintComment(table, check.Name, check.Comment)
		}
	}
	if writer.dialect != postgresDialect {
		return
	}
	for _, exclude := range table.Excludes {
		if exclude.Comment != "" {
			writer.constraintComment(table, exclude.Name, exclude.Comment)
		}
	}
}

func uniqueChanged(pair tablePair, base lynxmodelerDtos.UniqueConstraintDto, current lynxmodelerDtos.UniqueConstraintDto) bool {
	return !sameNames(translateNames(base.Columns, pair.renames), current.Columns) ||
		base.Deferrable != current.Deferrable ||
		base.InitiallyDeferred != current.InitiallyDeferred
}

func comparableExclude(exclude lynxmodelerDtos.ExcludeConstraintDto) string {
	parts := []string{exclude.Method, normalizedExpression(exclude.Where)}
	for _, element := range exclude.Elements {
		parts = append(parts, normalizedExpression(element.Expression)+" "+strings.TrimSpace(element.Operator))
	}
	if exclude.Deferrable {
		parts = append(parts, "deferrable")
	}
	if exclude.InitiallyDeferred {
		parts = append(parts, "deferred")
	}
	return strings.Join(parts, "|")
}

func excludesByName(excludes []lynxmodelerDtos.ExcludeConstraintDto) map[string]lynxmodelerDtos.ExcludeConstraintDto {
	indexed := make(map[string]lynxmodelerDtos.ExcludeConstraintDto, len(excludes))
	for _, exclude := range excludes {
		indexed[strings.ToLower(exclude.Name)] = exclude
	}
	return indexed
}

func (writer *migrationWriter) diffConstraintComments(pair tablePair) {
	if writer.dialect != postgresDialect {
		return
	}
	table := pair.current
	compare := func(object string, name string, base string, current string) {
		if base != current {
			writer.record(diffChanged, object, tableDisplayName(table)+"."+name, "comment", base, current)
			writer.constraintComment(table, name, current)
		}
	}
	if base, current := pair.base.PrimaryKey, table.PrimaryKey; base != nil && current != nil && !primaryKeyChanged(pair) {
		compare(objectPrimaryKey, current.Name, base.Comment, current.Comment)
	}
	baseUniques := uniquesByName(pair.base.Uniques)
	for _, unique := range table.Uniques {
		if base, existed := baseUniques[strings.ToLower(unique.Name)]; existed && !uniqueChanged(pair, base, unique) {
			compare(objectUnique, unique.Name, base.Comment, unique.Comment)
		}
	}
	baseChecks := checksByName(pair.base.Checks)
	for _, check := range table.Checks {
		if base, existed := baseChecks[strings.ToLower(check.Name)]; existed && strings.TrimSpace(base.Expression) == strings.TrimSpace(check.Expression) {
			compare(objectCheck, check.Name, base.Comment, check.Comment)
		}
	}
	baseExcludes := excludesByName(pair.base.Excludes)
	for _, exclude := range table.Excludes {
		if base, existed := baseExcludes[strings.ToLower(exclude.Name)]; existed && comparableExclude(base) == comparableExclude(exclude) {
			compare(objectExclude, exclude.Name, base.Comment, exclude.Comment)
		}
	}
	baseForeignKeys := foreignKeysByName(pair.base.ForeignKeys)
	for _, foreignKey := range table.ForeignKeys {
		if base, existed := baseForeignKeys[strings.ToLower(foreignKey.Name)]; existed && !writer.foreignKeyChanged(pair, base, foreignKey) {
			compare(objectForeignKey, foreignKey.Name, base.Comment, foreignKey.Comment)
		}
	}
}

func (writer *migrationWriter) dropExcludes(pair tablePair) {
	currentExcludes := excludesByName(pair.current.Excludes)
	for _, base := range pair.base.Excludes {
		current, survives := currentExcludes[strings.ToLower(base.Name)]
		if !survives {
			writer.record(diffRemoved, objectExclude, tableDisplayName(pair.current)+"."+base.Name, "", "", "")
			writer.dropConstraint(pair.base, base.Name)
		} else if comparableExclude(base) != comparableExclude(current) {
			writer.dropConstraint(pair.base, base.Name)
		}
	}
}

func (writer *migrationWriter) addExcludes(pair tablePair) {
	table := pair.current
	baseExcludes := excludesByName(pair.base.Excludes)
	for _, exclude := range table.Excludes {
		base, existed := baseExcludes[strings.ToLower(exclude.Name)]
		if (existed && comparableExclude(base) == comparableExclude(exclude)) || len(exclude.Elements) == 0 {
			continue
		}
		writer.recordConstraint(existed, objectExclude, tableDisplayName(table)+"."+exclude.Name, "definition", "", writer.excludeClause(table, exclude))
		writer.add(writer.alterTable(table) + " ADD " + writer.excludeClause(table, exclude))
		if exclude.Comment != "" {
			writer.constraintComment(table, exclude.Name, exclude.Comment)
		}
	}
}

func (validator *validator) checkConstraintOptions(table *lynxmodelerDtos.TableDto) {
	deferrable := func(name string, isDeferrable bool) {
		if isDeferrable && validator.dialect == mysqlDialect {
			validator.report(lynxmodelerDtos.SeverityError, "deferrableUnsupported", table.Name, "", map[string]string{"constraint": name})
		}
	}
	if table.PrimaryKey != nil {
		deferrable(table.PrimaryKey.Name, table.PrimaryKey.Deferrable)
	}
	for _, unique := range table.Uniques {
		deferrable(unique.Name, unique.Deferrable)
	}
	for _, foreignKey := range table.ForeignKeys {
		deferrable(foreignKey.Name, foreignKey.Deferrable)
		if foreignKey.Match == lynxmodelerDtos.MatchFull && validator.dialect != postgresDialect {
			validator.report(lynxmodelerDtos.SeverityError, "matchUnsupported", table.Name, "", map[string]string{"constraint": foreignKey.Name})
		}
	}
	for _, exclude := range table.Excludes {
		params := map[string]string{"constraint": exclude.Name}
		if validator.dialect != postgresDialect {
			validator.report(lynxmodelerDtos.SeverityError, "excludeUnsupported", table.Name, "", params)
			continue
		}
		complete := len(exclude.Elements) > 0
		for _, element := range exclude.Elements {
			complete = complete && strings.TrimSpace(element.Expression) != "" && strings.TrimSpace(element.Operator) != ""
		}
		if !complete {
			validator.report(lynxmodelerDtos.SeverityError, "excludeElementsRequired", table.Name, "", params)
		}
	}
}

func (validator *validator) checkPostgresTriggerOptions(table *lynxmodelerDtos.TableDto, trigger lynxmodelerDtos.TriggerDto) {
	if trigger.Constraint {
		if trigger.Timing != lynxmodelerDtos.TriggerTimingAfter || trigger.ForEach != lynxmodelerDtos.TriggerForEachRow {
			validator.reportTrigger("constraintTriggerShape", table, "", trigger.Name)
		}
		if trigger.ReferencedTableID != "" && tablesByID(validator.model)[trigger.ReferencedTableID] == nil {
			validator.reportTrigger("triggerReferencedTableMissing", table, "", trigger.Name)
		}
	}
	oldTable, newTable := strings.TrimSpace(trigger.OldTable), strings.TrimSpace(trigger.NewTable)
	if oldTable == "" && newTable == "" {
		return
	}
	if trigger.Timing != lynxmodelerDtos.TriggerTimingAfter || trigger.Constraint {
		validator.reportTrigger("transitionTablesTiming", table, "", trigger.Name)
	}
	oldAllowed := hasEvent(trigger.Events, eventUpdate) || hasEvent(trigger.Events, "DELETE")
	newAllowed := hasEvent(trigger.Events, eventUpdate) || hasEvent(trigger.Events, "INSERT")
	if (oldTable != "" && !oldAllowed) || (newTable != "" && !newAllowed) || len(trigger.Events) > 1 || len(trigger.Columns) > 0 {
		validator.reportTrigger("transitionTablesEvents", table, "", trigger.Name)
	}
}

func adjustConstraintOptions(table *lynxmodelerDtos.TableDto, target *Dialect, report func(code string, table string, column string, params map[string]string)) {
	if target != postgresDialect {
		for _, exclude := range table.Excludes {
			report("excludeRemoved", table.Name, "", map[string]string{"constraint": exclude.Name})
		}
		table.Excludes = []lynxmodelerDtos.ExcludeConstraintDto{}
	}
	clearDeferrable := func(name string, isDeferrable *bool, initiallyDeferred *bool) {
		if target == mysqlDialect && *isDeferrable {
			report("deferrableRemoved", table.Name, "", map[string]string{"constraint": name})
			*isDeferrable, *initiallyDeferred = false, false
		}
	}
	if table.PrimaryKey != nil {
		clearDeferrable(table.PrimaryKey.Name, &table.PrimaryKey.Deferrable, &table.PrimaryKey.InitiallyDeferred)
	}
	for uniqueIndex := range table.Uniques {
		unique := &table.Uniques[uniqueIndex]
		clearDeferrable(unique.Name, &unique.Deferrable, &unique.InitiallyDeferred)
	}
	for foreignKeyIndex := range table.ForeignKeys {
		foreignKey := &table.ForeignKeys[foreignKeyIndex]
		clearDeferrable(foreignKey.Name, &foreignKey.Deferrable, &foreignKey.InitiallyDeferred)
		if foreignKey.Match != "" && target != postgresDialect {
			report("matchRemoved", table.Name, "", map[string]string{"constraint": foreignKey.Name})
			foreignKey.Match = ""
		}
	}
}

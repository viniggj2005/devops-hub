package lynxmodelerFunctions

import (
	"bytes"
	"context"
	"database/sql"
	"regexp"
	"strings"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

const postgresTriggersQuery = `SELECT n.nspname, c.relname, t.tgname, t.tgtype::integer,
       fn.nspname || '.' || p.proname, t.tgargs,
       COALESCE((SELECT string_agg(a.attname, E'\n' ORDER BY k.position)
                   FROM unnest(t.tgattr::int2[]) WITH ORDINALITY AS k(attnum, position)
                   JOIN pg_catalog.pg_attribute a ON a.attrelid = t.tgrelid AND a.attnum = k.attnum), ''),
       pg_catalog.pg_get_triggerdef(t.oid),
       COALESCE(pg_catalog.obj_description(t.oid, 'pg_trigger'), ''),
       t.tgconstraint <> 0, t.tgdeferrable, t.tginitdeferred,
       COALESCE(rn.nspname, ''), COALESCE(rc.relname, ''),
       COALESCE(t.tgoldtable::text, ''), COALESCE(t.tgnewtable::text, '')
FROM pg_catalog.pg_trigger t
JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
JOIN pg_catalog.pg_proc p ON p.oid = t.tgfoid
JOIN pg_catalog.pg_namespace fn ON fn.oid = p.pronamespace
LEFT JOIN pg_catalog.pg_class rc ON rc.oid = t.tgconstrrelid
LEFT JOIN pg_catalog.pg_namespace rn ON rn.oid = rc.relnamespace
WHERE NOT t.tgisinternal AND c.relkind IN ('r', 'p') AND n.nspname::text = ANY($1::text[])
ORDER BY n.nspname, c.relname, t.tgname`

const postgresRulesQuery = `SELECT n.nspname, c.relname, r.rulename, r.ev_type::text, r.is_instead,
       pg_catalog.pg_get_ruledef(r.oid),
       COALESCE(pg_catalog.obj_description(r.oid, 'pg_rewrite'), '')
FROM pg_catalog.pg_rewrite r
JOIN pg_catalog.pg_class c ON c.oid = r.ev_class
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE r.ev_type <> '1' AND c.relkind IN ('r', 'p') AND n.nspname::text = ANY($1::text[])
ORDER BY n.nspname, c.relname, r.rulename`

const oracleTriggersQuery = `SELECT t.table_name, t.trigger_name, t.trigger_type, t.triggering_event, t.when_clause,
       (SELECT LISTAGG(tc.column_name, CHR(10)) WITHIN GROUP (ORDER BY tc.column_name)
          FROM all_trigger_cols tc
         WHERE tc.trigger_owner = t.owner AND tc.trigger_name = t.trigger_name AND tc.column_list = 'YES'),
       t.trigger_body
FROM all_triggers t
WHERE t.owner = :1 AND t.table_owner = t.owner AND t.base_object_type = 'TABLE' AND t.trigger_name NOT LIKE 'BIN$%'
ORDER BY t.table_name, t.trigger_name`

const (
	triggerTypeRow      = 1
	triggerTypeBefore   = 2
	triggerTypeInsert   = 4
	triggerTypeDelete   = 8
	triggerTypeUpdate   = 16
	triggerTypeTruncate = 32
	triggerTypeInstead  = 64
)

var postgresRuleEvents = map[string]string{"2": "UPDATE", "3": "INSERT", "4": "DELETE"}

var triggerConditionPattern = regexp.MustCompile(`(?s)\sWHEN\s+\((.*)\)\s+EXECUTE\s+(?:FUNCTION|PROCEDURE)\s`)

var ruleBodyPattern = regexp.MustCompile(`(?is)\bON\s+\w+\s+TO\s+\S+\s*(?:WHERE\s+(.*?)\s+)?DO\s+(?:INSTEAD\s+|ALSO\s+)?(.*?)\s*;?\s*$`)

func postgresTriggerTiming(triggerType int) string {
	switch {
	case triggerType&triggerTypeInstead != 0:
		return lynxmodelerDtos.TriggerTimingInstead
	case triggerType&triggerTypeBefore != 0:
		return lynxmodelerDtos.TriggerTimingBefore
	}
	return lynxmodelerDtos.TriggerTimingAfter
}

func postgresTriggerEvents(triggerType int) []string {
	events := []string{}
	flags := []struct {
		bit   int
		event string
	}{{triggerTypeInsert, "INSERT"}, {triggerTypeUpdate, eventUpdate}, {triggerTypeDelete, "DELETE"}, {triggerTypeTruncate, eventTruncate}}
	for _, flag := range flags {
		if triggerType&flag.bit != 0 {
			events = append(events, flag.event)
		}
	}
	return events
}

func triggerArguments(raw []byte) []string {
	arguments := []string{}
	for _, argument := range bytes.Split(raw, []byte{0}) {
		arguments = append(arguments, string(argument))
	}
	if len(arguments) > 0 && arguments[len(arguments)-1] == "" {
		arguments = arguments[:len(arguments)-1]
	}
	return arguments
}

func reversePostgresTriggers(ctx context.Context, db CatalogQuerier, args []any, result *reverseResult) error {
	return scanEach(ctx, db, postgresTriggersQuery, args, func(rows *sql.Rows) error {
		var schema, tableName, name, function, columns, definition, comment string
		var referencedSchema, referencedTable, oldTable, newTable string
		var isConstraint, deferrable, initiallyDeferred bool
		var triggerType int
		var rawArguments []byte
		if err := rows.Scan(&schema, &tableName, &name, &triggerType, &function, &rawArguments, &columns, &definition, &comment,
			&isConstraint, &deferrable, &initiallyDeferred, &referencedSchema, &referencedTable, &oldTable, &newTable); err != nil {
			return err
		}
		table := result.table(schema, tableName)
		if table == nil {
			return nil
		}
		forEach := lynxmodelerDtos.TriggerForEachStmt
		if triggerType&triggerTypeRow != 0 {
			forEach = lynxmodelerDtos.TriggerForEachRow
		}
		condition := ""
		if match := triggerConditionPattern.FindStringSubmatch(definition); match != nil {
			condition = strings.TrimSpace(match[1])
		}
		trigger := lynxmodelerDtos.TriggerDto{
			Name:      name,
			Events:    postgresTriggerEvents(triggerType),
			Timing:    postgresTriggerTiming(triggerType),
			ForEach:   forEach,
			Columns:   splitLines(columns),
			Comment:   comment,
			Function:  strings.TrimPrefix(function, lynxmodelerDtos.DefaultPostgresSchema+"."),
			Arguments: triggerArguments(rawArguments),
			Condition: condition,
			OldTable:  oldTable,
			NewTable:  newTable,
		}
		if isConstraint {
			trigger.Constraint, trigger.Deferrable, trigger.InitiallyDeferred = true, deferrable, initiallyDeferred
			if referenced := result.table(referencedSchema, referencedTable); referenced != nil {
				trigger.ReferencedTableID = referenced.ID
			}
		}
		normalizeTrigger(&trigger)
		table.Triggers = append(table.Triggers, trigger)
		return nil
	})
}

func parseRuleDefinition(definition string) (string, []string) {
	match := ruleBodyPattern.FindStringSubmatch(strings.TrimSpace(definition))
	if match == nil {
		return "", []string{}
	}
	body := strings.TrimSpace(match[2])
	if strings.EqualFold(body, "NOTHING") {
		return stripOuterParentheses(strings.TrimSpace(match[1])), []string{}
	}
	if strings.HasPrefix(body, "(") && strings.HasSuffix(body, ")") {
		body = strings.TrimSpace(body[1 : len(body)-1])
	}
	return stripOuterParentheses(strings.TrimSpace(match[1])), splitSqlCommands(body)
}

func reversePostgresRules(ctx context.Context, db CatalogQuerier, args []any, result *reverseResult) error {
	return scanEach(ctx, db, postgresRulesQuery, args, func(rows *sql.Rows) error {
		var schema, tableName, name, eventType, definition, comment string
		var instead bool
		if err := rows.Scan(&schema, &tableName, &name, &eventType, &instead, &definition, &comment); err != nil {
			return err
		}
		table := result.table(schema, tableName)
		event, known := postgresRuleEvents[eventType]
		if table == nil || !known {
			return nil
		}
		condition, commands := parseRuleDefinition(definition)
		table.Rules = append(table.Rules, lynxmodelerDtos.RuleDto{
			Name:      name,
			Event:     event,
			Instead:   instead,
			Comment:   comment,
			Commands:  commands,
			Condition: condition,
		})
		return nil
	})
}

func oracleTriggerShape(triggerType string) (string, string, bool) {
	normalized := strings.ToUpper(strings.TrimSpace(triggerType))
	forEach := lynxmodelerDtos.TriggerForEachStmt
	if strings.HasSuffix(normalized, "EACH ROW") {
		forEach = lynxmodelerDtos.TriggerForEachRow
	}
	switch {
	case strings.HasPrefix(normalized, "BEFORE"):
		return lynxmodelerDtos.TriggerTimingBefore, forEach, true
	case strings.HasPrefix(normalized, "AFTER"):
		return lynxmodelerDtos.TriggerTimingAfter, forEach, true
	case strings.HasPrefix(normalized, "INSTEAD OF"):
		return lynxmodelerDtos.TriggerTimingInstead, lynxmodelerDtos.TriggerForEachRow, true
	}
	return "", "", false
}

func reverseOracleTriggers(ctx context.Context, db CatalogQuerier, args []any, result *reverseResult) error {
	return scanEach(ctx, db, oracleTriggersQuery, args, func(rows *sql.Rows) error {
		var tableName, name, triggerType, events string
		var condition, columns, body sql.NullString
		if err := rows.Scan(&tableName, &name, &triggerType, &events, &condition, &columns, &body); err != nil {
			return err
		}
		table := result.table("", tableName)
		if table == nil {
			return nil
		}
		timing, forEach, supported := oracleTriggerShape(triggerType)
		if !supported {
			result.warn("triggerNotSupported", table.Name, map[string]string{"name": name})
			return nil
		}
		trigger := lynxmodelerDtos.TriggerDto{
			Name:      name,
			Body:      strings.TrimSpace(body.String),
			Events:    strings.Split(strings.ToUpper(events), " OR "),
			Timing:    timing,
			ForEach:   forEach,
			Columns:   splitLines(columns.String),
			Condition: strings.TrimSpace(condition.String),
		}
		normalizeTrigger(&trigger)
		table.Triggers = append(table.Triggers, trigger)
		return nil
	})
}

package lynxmodelerFunctions

import (
	"strings"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

func leadsKey(columns []string, column string) bool {
	return len(columns) > 0 && strings.EqualFold(columns[0], column)
}

func isKeyLeader(table *lynxmodelerDtos.TableDto, column string) bool {
	if table.PrimaryKey != nil && leadsKey(table.PrimaryKey.Columns, column) {
		return true
	}
	for _, unique := range table.Uniques {
		if leadsKey(unique.Columns, column) {
			return true
		}
	}
	for _, index := range table.Indexes {
		if leadsKey(index.Columns, column) {
			return true
		}
	}
	return false
}

func (validator *validator) checkMysqlTable(table *lynxmodelerDtos.TableDto) {
	autoIncrements := 0
	for _, column := range table.Columns {
		if column.Dimensions > 0 {
			validator.report(lynxmodelerDtos.SeverityError, "arraysUnsupported", table.Name, column.Name, nil)
		}
		if !column.Identity {
			continue
		}
		autoIncrements++
		if !isKeyLeader(table, column.Name) {
			validator.report(lynxmodelerDtos.SeverityError, "autoIncrementNotKey", table.Name, column.Name, nil)
		}
	}
	if autoIncrements > 1 {
		validator.report(lynxmodelerDtos.SeverityError, "multipleAutoIncrement", table.Name, "", nil)
	}
}

func (validator *validator) checkMysqlModel(model lynxmodelerDtos.ModelDto) {
	if len(model.Sequences) > 0 {
		validator.report(lynxmodelerDtos.SeverityError, "sequencesUnsupported", "", "", nil)
	}
	for tableIndex := range model.Tables {
		validator.checkMysqlTable(&model.Tables[tableIndex])
	}
}

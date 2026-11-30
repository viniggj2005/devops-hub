package lynxmodelerFunctions

import (
	"regexp"
	"strconv"
	"strings"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

var mysqlTypeAliases = map[string]string{
	"dec":               "decimal",
	"bool":              "boolean",
	"real":              "double",
	"integer":           "int",
	"numeric":           "decimal",
	"character":         "char",
	"double precision":  "double",
	"character varying": "varchar",
}

var (
	mysqlCharsetIntroducer = regexp.MustCompile(`(?i)_[a-z0-9]+'`)
	mysqlTimestampCall     = regexp.MustCompile(`(?i)\b(current_timestamp|now|localtimestamp)\s*\(\s*\)`)
	mysqlTrueLiteral       = regexp.MustCompile(`(?i)\btrue\b`)
	mysqlFalseLiteral      = regexp.MustCompile(`(?i)\bfalse\b`)
)

func mysqlComparableDefault(value string) string {
	normalized := strings.ToLower(strings.TrimSpace(value))
	normalized = stripOuterParentheses(normalized)
	normalized = mysqlTimestampCall.ReplaceAllString(normalized, "current_timestamp")
	normalized = mysqlTrueLiteral.ReplaceAllString(normalized, "1")
	normalized = mysqlFalseLiteral.ReplaceAllString(normalized, "0")
	return whitespacePattern.ReplaceAllString(normalized, " ")
}

func mysqlComparableExpression(value string) string {
	withoutIntroducers := mysqlCharsetIntroducer.ReplaceAllString(value, "'")
	return strings.ReplaceAll(normalizedExpression(withoutIntroducers), "`", "")
}

func (aligner *databaseAligner) sameDefault(database string, model string) bool {
	if aligner.dialect == lynxmodelerDtos.DialectMysql {
		return mysqlComparableDefault(database) == mysqlComparableDefault(model)
	}
	return normalizedDefault(database) == normalizedDefault(model)
}

func (aligner *databaseAligner) sameExpression(database string, model string) bool {
	if aligner.dialect == lynxmodelerDtos.DialectMysql {
		return mysqlComparableExpression(database) == mysqlComparableExpression(model)
	}
	return normalizedExpression(database) == normalizedExpression(model)
}

func (aligner *databaseAligner) sameEnum(databaseType string, modelType string) (bool, bool) {
	if aligner.dialect != lynxmodelerDtos.DialectMysql {
		return false, false
	}
	databaseEnum, modelEnum := findUserType(aligner.types, databaseType), findUserType(aligner.types, modelType)
	if databaseEnum == nil && modelEnum == nil {
		return false, false
	}
	return databaseEnum != nil && modelEnum != nil && sameStrings(databaseEnum.Values, modelEnum.Values), true
}

func equivalentMysqlAction(first string, second string) bool {
	normalize := func(action string) string {
		if normalized := normalizedAction(action); normalized != "RESTRICT" {
			return normalized
		}
		return actionNone
	}
	return normalize(first) == normalize(second)
}

func renameCollidingEnums(database *lynxmodelerDtos.ModelDto, modelTypes []lynxmodelerDtos.UserTypeDto) {
	taken := map[string]bool{}
	for _, userType := range modelTypes {
		taken[strings.ToLower(userType.Name)] = true
	}
	renames := map[string]string{}
	for typeIndex := range database.Types {
		userType := &database.Types[typeIndex]
		if !taken[strings.ToLower(userType.Name)] {
			taken[strings.ToLower(userType.Name)] = true
			continue
		}
		renamed := userType.Name + "_db"
		for suffix := 2; taken[strings.ToLower(renamed)]; suffix++ {
			renamed = userType.Name + "_db" + strconv.Itoa(suffix)
		}
		taken[strings.ToLower(renamed)] = true
		renames[userType.Name] = renamed
		userType.Name = renamed
	}
	if len(renames) == 0 {
		return
	}
	for tableIndex := range database.Tables {
		for columnIndex := range database.Tables[tableIndex].Columns {
			column := &database.Tables[tableIndex].Columns[columnIndex]
			if renamed, found := renames[column.DataType]; found {
				column.DataType = renamed
			}
		}
	}
}

func uniqueIndexMatching(model *lynxmodelerDtos.TableDto, unique lynxmodelerDtos.UniqueConstraintDto) bool {
	for _, candidate := range model.Uniques {
		if strings.EqualFold(candidate.Name, unique.Name) || sameColumnSet(candidate.Columns, unique.Columns) {
			return false
		}
	}
	for _, index := range model.Indexes {
		if index.Unique && (strings.EqualFold(index.Name, unique.Name) || sameColumnSet(index.Columns, unique.Columns)) {
			return true
		}
	}
	return false
}

func (aligner *databaseAligner) moveUniqueIndexes(database *lynxmodelerDtos.TableDto, model *lynxmodelerDtos.TableDto) {
	if aligner.dialect != lynxmodelerDtos.DialectMysql {
		return
	}
	uniques := make([]lynxmodelerDtos.UniqueConstraintDto, 0, len(database.Uniques))
	for _, unique := range database.Uniques {
		if uniqueIndexMatching(model, unique) {
			database.Indexes = append(database.Indexes, lynxmodelerDtos.IndexDto{Name: unique.Name, Unique: true, Columns: unique.Columns})
			continue
		}
		uniques = append(uniques, unique)
	}
	database.Uniques = uniques
}

func mysqlAlignedTypes(database []lynxmodelerDtos.UserTypeDto, model []lynxmodelerDtos.UserTypeDto) []lynxmodelerDtos.UserTypeDto {
	return append(append([]lynxmodelerDtos.UserTypeDto{}, model...), database...)
}

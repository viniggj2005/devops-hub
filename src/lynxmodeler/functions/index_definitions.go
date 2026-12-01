package lynxmodelerFunctions

import (
	"regexp"
	"strings"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

var (
	indexOnlyKeyword    = regexp.MustCompile(`(?i)\bon\s+only\b`)
	indexDefaultMethod  = regexp.MustCompile(`(?i)\s+using\s+btree\b`)
	indexIfNotExists    = regexp.MustCompile(`(?i)\bif\s+not\s+exists\b`)
	indexConcurrentWord = regexp.MustCompile(`(?i)\bconcurrently\b`)
)

func comparableIndexDefinition(definition string) string {
	normalized := strings.TrimRight(strings.TrimSpace(definition), ";")
	normalized = indexDefaultMethod.ReplaceAllString(normalized, "")
	normalized = indexIfNotExists.ReplaceAllString(normalized, "")
	normalized = indexConcurrentWord.ReplaceAllString(normalized, "")
	normalized = indexOnlyKeyword.ReplaceAllString(normalized, "on")
	return strings.ReplaceAll(normalizedExpression(normalized), lynxmodelerDtos.DefaultPostgresSchema+".", "")
}

func sameIndexDefinition(catalogDefinition string, modelDefinition string) bool {
	return catalogDefinition != "" && comparableIndexDefinition(catalogDefinition) == comparableIndexDefinition(modelDefinition)
}

func indexSummary(index lynxmodelerDtos.IndexDto) string {
	if definition := indexDefinition(index); definition != "" {
		return definition
	}
	summary := strings.Join(index.Columns, ", ")
	if where := strings.TrimSpace(index.Where); where != "" {
		summary += " WHERE " + where
	}
	return summary
}

func restoreCatalogDefinitions(clone *lynxmodelerDtos.ModelDto, source lynxmodelerDtos.ModelDto) {
	for tableIndex := range clone.Tables {
		if tableIndex >= len(source.Tables) {
			return
		}
		for indexPosition := range clone.Tables[tableIndex].Indexes {
			if indexPosition < len(source.Tables[tableIndex].Indexes) {
				clone.Tables[tableIndex].Indexes[indexPosition].CatalogDefinition = source.Tables[tableIndex].Indexes[indexPosition].CatalogDefinition
			}
		}
	}
}

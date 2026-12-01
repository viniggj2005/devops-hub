package lynxmodelerFunctions

import (
	"regexp"
	"strings"

	lynxmodelerDtos "docker-manager-go/src/lynxmodeler/dtos"
)

var (
	excludeHeaderPattern = regexp.MustCompile(`(?i)^\s*EXCLUDE\s+USING\s+(\w+)\s*`)
	excludeWherePattern  = regexp.MustCompile(`(?i)^\s*WHERE\s*`)
	excludeWithPattern   = regexp.MustCompile(`(?i)\s+WITH\s+`)
)

func balancedSpan(text string) (string, string, bool) {
	if !strings.HasPrefix(text, "(") {
		return "", text, false
	}
	depth, quote := 0, rune(0)
	for position, character := range text {
		switch {
		case quote != 0:
			if character == quote {
				quote = 0
			}
		case character == '\'' || character == '"':
			quote = character
		case character == '(':
			depth++
		case character == ')':
			depth--
			if depth == 0 {
				return text[1:position], text[position+1:], true
			}
		}
	}
	return "", text, false
}

func splitTopLevel(text string, separator rune) []string {
	parts := []string{}
	var builder strings.Builder
	depth, quote := 0, rune(0)
	for _, character := range text {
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
		case character == separator && depth == 0:
			parts = append(parts, strings.TrimSpace(builder.String()))
			builder.Reset()
			continue
		}
		builder.WriteRune(character)
	}
	if remaining := strings.TrimSpace(builder.String()); remaining != "" {
		parts = append(parts, remaining)
	}
	return parts
}

func parseExcludeDefinition(definition string) (lynxmodelerDtos.ExcludeConstraintDto, bool) {
	exclude := lynxmodelerDtos.ExcludeConstraintDto{Elements: []lynxmodelerDtos.ExcludeElementDto{}}
	header := excludeHeaderPattern.FindStringSubmatchIndex(definition)
	if header == nil {
		return exclude, false
	}
	exclude.Method = strings.ToLower(definition[header[2]:header[3]])
	elements, remainder, found := balancedSpan(definition[header[1]:])
	if !found {
		return exclude, false
	}
	for _, element := range splitTopLevel(elements, ',') {
		separators := excludeWithPattern.FindAllStringIndex(element, -1)
		if len(separators) == 0 {
			return exclude, false
		}
		last := separators[len(separators)-1]
		exclude.Elements = append(exclude.Elements, lynxmodelerDtos.ExcludeElementDto{
			Operator:   strings.TrimSpace(element[last[1]:]),
			Expression: unquoteIdentifier(strings.TrimSpace(element[:last[0]])),
		})
	}
	if where := excludeWherePattern.FindStringIndex(remainder); where != nil {
		if condition, _, closed := balancedSpan(strings.TrimSpace(remainder[where[1]:])); closed {
			exclude.Where = strings.TrimSpace(condition)
		}
	}
	return exclude, true
}

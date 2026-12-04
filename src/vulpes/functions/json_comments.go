package vulpesFunctions

import "strings"

type jsonScanner struct {
	text     string
	position int
	output   strings.Builder
}

func (scanner *jsonScanner) startsWith(prefix string) bool {
	return strings.HasPrefix(scanner.text[scanner.position:], prefix)
}

func (scanner *jsonScanner) copyString() {
	start := scanner.position
	scanner.position++
	for scanner.position < len(scanner.text) {
		character := scanner.text[scanner.position]
		scanner.position++
		if character == '\\' && scanner.position < len(scanner.text) {
			scanner.position++
			continue
		}
		if character == '"' {
			break
		}
	}
	scanner.output.WriteString(scanner.text[start:scanner.position])
}

func (scanner *jsonScanner) copyVariable() {
	end := strings.Index(scanner.text[scanner.position:], "}}")
	if end < 0 {
		scanner.output.WriteString(scanner.text[scanner.position:])
		scanner.position = len(scanner.text)
		return
	}
	end += scanner.position + len("}}")
	scanner.output.WriteString(scanner.text[scanner.position:end])
	scanner.position = end
}

func (scanner *jsonScanner) skipLineComment() {
	end := strings.IndexByte(scanner.text[scanner.position:], '\n')
	if end < 0 {
		scanner.position = len(scanner.text)
		return
	}
	scanner.position += end
}

func (scanner *jsonScanner) skipBlockComment() {
	end := strings.Index(scanner.text[scanner.position+len("/*"):], "*/")
	if end < 0 {
		scanner.position = len(scanner.text)
		return
	}
	scanner.position += len("/*") + end + len("*/")
}

func (scanner *jsonScanner) closesAfterComma() bool {
	rest := strings.TrimLeft(scanner.text[scanner.position+1:], " \t\r\n")
	return strings.HasPrefix(rest, "}") || strings.HasPrefix(rest, "]")
}

func scanJson(text string, handle func(scanner *jsonScanner) bool) string {
	scanner := &jsonScanner{text: text}
	scanner.output.Grow(len(text))
	for scanner.position < len(scanner.text) {
		switch {
		case scanner.text[scanner.position] == '"':
			scanner.copyString()
		case scanner.startsWith("{{"):
			scanner.copyVariable()
		case handle(scanner):
		default:
			scanner.output.WriteByte(scanner.text[scanner.position])
			scanner.position++
		}
	}
	return scanner.output.String()
}

func StripJsonComments(text string) string {
	if !strings.Contains(text, "//") && !strings.Contains(text, "/*") {
		return text
	}
	withoutComments := scanJson(text, func(scanner *jsonScanner) bool {
		switch {
		case scanner.startsWith("//"):
			scanner.skipLineComment()
		case scanner.startsWith("/*"):
			scanner.skipBlockComment()
		default:
			return false
		}
		return true
	})
	return scanJson(withoutComments, func(scanner *jsonScanner) bool {
		if scanner.text[scanner.position] != ',' || !scanner.closesAfterComma() {
			return false
		}
		scanner.position++
		return true
	})
}

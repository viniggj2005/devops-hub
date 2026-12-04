package vulpesFunctions

import (
	"encoding/json"
	"testing"
)

func TestStripJsonComments(test *testing.T) {
	cases := []struct {
		name     string
		input    string
		expected string
	}{
		{
			name:     "line comment on last item removes trailing comma",
			input:    "{\n  \"name\": \"vulpes\",\n  // \"age\": 3\n}",
			expected: "{\n  \"name\": \"vulpes\"\n  \n}",
		},
		{
			name:     "block comment",
			input:    "{\"name\": /* inline */ \"vulpes\"}",
			expected: "{\"name\":  \"vulpes\"}",
		},
		{
			name:     "slashes inside strings are kept",
			input:    "{\"url\": \"http://host/*path*/\"}",
			expected: "{\"url\": \"http://host/*path*/\"}",
		},
		{
			name:     "escaped quote inside string",
			input:    "{\"text\": \"say \\\"//hi\\\"\"}",
			expected: "{\"text\": \"say \\\"//hi\\\"\"}",
		},
		{
			name:     "variables are kept untouched",
			input:    "{\"id\": {{$response('login', body, '//id')}}, // note\n\"ok\": true}",
			expected: "{\"id\": {{$response('login', body, '//id')}}, \n\"ok\": true}",
		},
		{
			name:     "commented array item",
			input:    "[1,\n 2,\n // 3\n]",
			expected: "[1,\n 2\n \n]",
		},
		{
			name:     "text without comments is unchanged",
			input:    "{\"list\": [1, 2,]}",
			expected: "{\"list\": [1, 2,]}",
		},
	}
	for _, testCase := range cases {
		test.Run(testCase.name, func(test *testing.T) {
			if stripped := StripJsonComments(testCase.input); stripped != testCase.expected {
				test.Errorf("expected %q, got %q", testCase.expected, stripped)
			}
		})
	}
}

func TestStripJsonCommentsProducesValidJson(test *testing.T) {
	input := "{\n    /*\"duration_months\":10,*/\n    //\"name\":\"Ultra\",\n    \"price\":199.99\n}"
	var parsed map[string]any
	if err := json.Unmarshal([]byte(StripJsonComments(input)), &parsed); err != nil {
		test.Fatalf("stripped body must be valid JSON: %v\n%s", err, StripJsonComments(input))
	}
	if len(parsed) != 1 || parsed["price"] != 199.99 {
		test.Errorf("only price must remain, got %v", parsed)
	}
}

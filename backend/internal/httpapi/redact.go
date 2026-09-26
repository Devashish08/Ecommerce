package httpapi

import (
	"regexp"
	"strings"
)

var sensitiveValues = []struct {
	pattern     *regexp.Regexp
	replacement string
}{
	{regexp.MustCompile(`(?i)(authorization["']?\s*[:=]\s*["']?bearer\s+)[^\s,"']+`), `${1}[redacted-token]`},
	{regexp.MustCompile(`(?i)((?:x-guest-order-token|guest_token|id_token|access_token|password)["']?\s*[:=]\s*["']?)[^&\s,"']+`), `${1}[redacted-token]`},
	{regexp.MustCompile(`eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+`), `[redacted-token]`},
	{regexp.MustCompile(`(?i)((?:guest_)?phone|phone_number)["']?\s*[:=]\s*["']?\+?[0-9][0-9\s().-]{7,}[0-9]`), `${1}=[redacted-phone]`},
	{regexp.MustCompile(`(?i)(address|address_line1|address_line2|shipping_address)["']?\s*[:=]\s*["'][^"']+["']`), `${1}=[redacted-address]`},
	{regexp.MustCompile(`(?:\+?91[\s-]?)?\b[6-9](?:[\s-]?[0-9]){9}\b`), `[redacted-phone]`},
	{regexp.MustCompile(`(?i)[a-z0-9.!#$%&'*+/=?^_` + "`" + `{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}`), `[redacted-email]`},
}

// RedactSensitive removes common credentials and customer data before logging.
func RedactSensitive(value string) string {
	for _, rule := range sensitiveValues {
		value = rule.pattern.ReplaceAllString(value, rule.replacement)
	}
	return value
}

var quotedErrorValue = regexp.MustCompile(`"(?:\\.|[^"\\])*"|'(?:''|[^'])*'`)
var errorURL = regexp.MustCompile(`\b[a-zA-Z][a-zA-Z0-9+.-]*://[^\s]+`)

// SafeErrorCause keeps diagnostic context while removing quoted SQL values,
// URLs (which can embed credentials), and known token/PII formats. Do not pass
// request bodies or customer records as error causes.
func SafeErrorCause(value string) string {
	value = errorURL.ReplaceAllString(value, "[redacted-url]")
	value = quotedErrorValue.ReplaceAllString(value, "[redacted-value]")
	value = RedactSensitive(value)
	value = strings.Map(func(r rune) rune {
		if r < 32 || r == 127 {
			return ' '
		}
		return r
	}, value)
	runes := []rune(value)
	if len(runes) > 2000 {
		return string(runes[:2000])
	}
	return value
}

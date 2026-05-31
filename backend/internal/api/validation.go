package api

import "strings"

func digitsOnly(s string) string {
	var b strings.Builder
	b.Grow(len(s))
	for _, r := range s {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func normalizeIndianMobile10(s string) (string, bool) {
	d := digitsOnly(s)
	d = strings.TrimLeft(d, "0")
	if len(d) == 10 {
		return d, true
	}
	if len(d) == 12 && strings.HasPrefix(d, "91") {
		return d[2:], true
	}
	return "", false
}

func normalizeIndianPincode6(s string) (string, bool) {
	d := digitsOnly(s)
	if len(d) != 6 {
		return "", false
	}
	return d, true
}

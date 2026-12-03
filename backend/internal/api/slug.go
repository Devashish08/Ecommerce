package api

import (
	"regexp"
	"strings"
)

var slugRe = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)

func isValidSlug(slug string) bool {
	return slugRe.MatchString(slug)
}

var reservedShopSlugs = map[string]struct{}{
	"admin":    {},
	"auth":     {},
	"account":  {},
	"api":      {},
	"cart":     {},
	"checkout": {},
	// Pages and endpoints of the site itself.
	"privacy":     {},
	"terms":       {},
	"super-admin": {},
	"health":      {},
	// Language codes are URL prefixes on the storefront (/hi/<shop>).
	"en": {},
	"hi": {},
	"kn": {},
}

func isReservedShopSlug(slug string) bool {
	_, ok := reservedShopSlugs[strings.ToLower(strings.TrimSpace(slug))]
	return ok
}

var slugCleanupRe = regexp.MustCompile(`[^a-z0-9]+`)

func slugify(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	s = slugCleanupRe.ReplaceAllString(s, "-")
	s = strings.Trim(s, "-")
	return s
}

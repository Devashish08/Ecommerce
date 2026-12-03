package api

import "testing"

func TestLanguageCodesAreReservedShopSlugs(t *testing.T) {
	for _, slug := range []string{"en", "hi", "kn", " HI "} {
		if !isReservedShopSlug(slug) {
			t.Errorf("slug %q must be reserved: it is a storefront URL prefix", slug)
		}
	}
	if isReservedShopSlug("green-grocery") {
		t.Error("an ordinary shop slug must not be reserved")
	}
}

func TestSitePagePathsAreReservedShopSlugs(t *testing.T) {
	// Each of these is a page or endpoint of the site itself at /<name>, so a
	// shop with that slug could never be opened.
	for _, slug := range []string{"privacy", "terms", "super-admin", "health"} {
		if !isReservedShopSlug(slug) {
			t.Errorf("slug %q must be reserved: the site has its own page at that path", slug)
		}
	}
}

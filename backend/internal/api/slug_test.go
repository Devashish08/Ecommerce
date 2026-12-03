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

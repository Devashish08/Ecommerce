package api

import "testing"

func TestNormalizeIndianMobile10(t *testing.T) {
	tests := []struct {
		input string
		want  string
		ok    bool
	}{
		{"9876543210", "9876543210", true},
		{"+91 98765 43210", "9876543210", true},
		{"09876543210", "9876543210", true},
		{"12345", "", false},
	}

	for _, tt := range tests {
		got, ok := normalizeIndianMobile10(tt.input)
		if ok != tt.ok || got != tt.want {
			t.Fatalf("normalizeIndianMobile10(%q) = %q, %v; want %q, %v", tt.input, got, ok, tt.want, tt.ok)
		}
	}
}

func TestNormalizeIndianPincode6(t *testing.T) {
	tests := []struct {
		input string
		want  string
		ok    bool
	}{
		{"560001", "560001", true},
		{"560 001", "560001", true},
		{"56001", "", false},
		{"5600012", "", false},
	}

	for _, tt := range tests {
		got, ok := normalizeIndianPincode6(tt.input)
		if ok != tt.ok || got != tt.want {
			t.Fatalf("normalizeIndianPincode6(%q) = %q, %v; want %q, %v", tt.input, got, ok, tt.want, tt.ok)
		}
	}
}

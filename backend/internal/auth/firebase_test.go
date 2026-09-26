package auth

import (
	"errors"
	"path/filepath"
	"testing"
)

func TestFirebaseVerifierWithoutCredentials(t *testing.T) {
	t.Setenv("GOOGLE_APPLICATION_CREDENTIALS", filepath.Join(t.TempDir(), "missing.json"))
	t.Setenv("FIREBASE_AUTH_EMULATOR_HOST", "")
	verifier, err := NewFirebaseVerifier(t.Context(), "test-project")
	if err != nil {
		t.Fatalf("ID-token verifier should not need ADC: %v", err)
	}
	if _, err := verifier.VerifyIDToken(t.Context(), "malformed-token"); !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("malformed token error = %v, want ErrInvalidToken", err)
	}
	if _, err := NewFirebaseVerifier(t.Context(), ""); err == nil {
		t.Fatal("missing project accepted")
	}
}

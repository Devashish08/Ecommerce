package auth

import (
	"context"
	"testing"
)

func TestDevVerifierParsesDevelopmentToken(t *testing.T) {
	token, err := NewDevVerifier().VerifyIDToken(
		context.Background(),
		"dev:dev-customer?email=customer%40example.test&name=Dev+Customer&phone=%2B919876543210",
	)
	if err != nil {
		t.Fatalf("VerifyIDToken() error = %v", err)
	}
	if token.UID != "dev-customer" {
		t.Fatalf("UID = %q", token.UID)
	}
	if token.Claims["email"] != "customer@example.test" {
		t.Fatalf("email claim = %q", token.Claims["email"])
	}
	if token.Claims["name"] != "Dev Customer" {
		t.Fatalf("name claim = %q", token.Claims["name"])
	}
	if token.Claims["phone_number"] != "+919876543210" {
		t.Fatalf("phone claim = %q", token.Claims["phone_number"])
	}
}

func TestDevVerifierRejectsNonDevelopmentToken(t *testing.T) {
	if _, err := NewDevVerifier().VerifyIDToken(context.Background(), "firebase-token"); err == nil {
		t.Fatal("expected invalid development token error")
	}
}

package auth

import (
	"context"
	"errors"
	"testing"

	firebaseAuth "firebase.google.com/go/v4/auth"
	"github.com/DATA-DOG/go-sqlmock"
)

type fakeVerifier struct {
	token *firebaseAuth.Token
	err   error
}

func (v fakeVerifier) VerifyIDToken(context.Context, string) (*firebaseAuth.Token, error) {
	return v.token, v.err
}

func TestVerifyTokenAndUpsertUserWithMockedVerifier(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock.New: %v", err)
	}
	defer db.Close()

	const userID = "00000000-0000-0000-0000-000000000001"
	mock.ExpectQuery("WITH upsert").
		WithArgs("firebase-1", "+15551234567", "user@example.com", "Test User").
		WillReturnRows(sqlmock.NewRows([]string{
			"id", "firebase_uid", "phone", "email", "name", "role", "preferred_language", "created_at", "updated_at",
		}).AddRow(userID, "firebase-1", "+15551234567", "user@example.com", "Test User", "shop_admin", "en", "2026-05-31", "2026-05-31"))
	mock.ExpectQuery("SELECT s.id::text, s.slug, s.name").
		WithArgs(userID).
		WillReturnRows(sqlmock.NewRows([]string{"id", "slug", "name"}).
			AddRow("10000000-0000-0000-0000-000000000001", "main-shop", "Main Shop"))

	service := NewService(db, fakeVerifier{token: &firebaseAuth.Token{
		UID: "firebase-1",
		Claims: map[string]interface{}{
			"phone_number": "+15551234567",
			"email":        "user@example.com",
			"name":         "Test User",
		},
	}})

	result, err := service.VerifyTokenAndUpsertUser(context.Background(), "id-token")
	if err != nil {
		t.Fatalf("VerifyTokenAndUpsertUser: %v", err)
	}
	if result.User.ID != userID || result.User.Role != "shop_admin" {
		t.Fatalf("user = %+v", result.User)
	}
	if len(result.AdminShops) != 1 || result.AdminShops[0].Slug != "main-shop" {
		t.Fatalf("admin shops = %+v", result.AdminShops)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestVerifyTokenAndUpsertUserRequiresVerifier(t *testing.T) {
	service := NewService(nil, nil)

	_, err := service.VerifyTokenAndUpsertUser(context.Background(), "id-token")
	if !errors.Is(err, ErrVerifierNotConfigured) {
		t.Fatalf("error = %v, want ErrVerifierNotConfigured", err)
	}
}

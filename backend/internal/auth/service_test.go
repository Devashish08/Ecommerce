package auth

import (
	"context"
	"errors"
	"regexp"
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

func TestVerifyTokenPreservesProfileContactEmail(t *testing.T) {
	for _, email := range []string{"contact@example.com", ""} {
		t.Run(email, func(t *testing.T) {
			db, mock, err := sqlmock.New()
			if err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = db.Close() })
			// Both assignment and change detection must prefer the saved contact value.
			query := regexp.QuoteMeta("email = COALESCE(users.email, EXCLUDED.email)") + ".*" +
				regexp.QuoteMeta("users.email IS DISTINCT FROM COALESCE(users.email, EXCLUDED.email)")
			mock.ExpectQuery(query).WithArgs("firebase-1", "", "provider@example.com", "").
				WillReturnRows(sqlmock.NewRows([]string{"id", "firebase_uid", "phone", "email", "name", "role", "preferred_language", "created_at", "updated_at"}).
					AddRow("user-1", "firebase-1", "", email, "Customer", "customer", "en", "", ""))
			service := NewService(db, fakeVerifier{token: &firebaseAuth.Token{UID: "firebase-1", Claims: map[string]any{"email": "provider@example.com"}}})
			result, err := service.VerifyTokenAndUpsertUser(t.Context(), "test-token")
			if err != nil {
				t.Fatal(err)
			}
			if result.User.Email != email {
				t.Fatalf("email=%q want %q", result.User.Email, email)
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatal(err)
			}
		})
	}
}

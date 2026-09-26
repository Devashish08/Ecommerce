package auth

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"

	firebaseAuth "firebase.google.com/go/v4/auth"
)

type Service struct {
	db       *sql.DB
	verifier IDTokenVerifier
}

var ErrVerifierNotConfigured = errors.New("firebase verifier not configured")

// ErrInvalidToken distinguishes rejected credentials from verifier or database outages.
var ErrInvalidToken = errors.New("invalid ID token")

type IDTokenVerifier interface {
	VerifyIDToken(ctx context.Context, idToken string) (*firebaseAuth.Token, error)
}

func NewService(db *sql.DB, verifier IDTokenVerifier) *Service {
	return &Service{
		db:       db,
		verifier: verifier,
	}
}

type User struct {
	ID                string `json:"id"`
	FirebaseUID       string `json:"firebase_uid"`
	Phone             string `json:"phone,omitempty"`
	Email             string `json:"email,omitempty"`
	Name              string `json:"name,omitempty"`
	Role              string `json:"role"`
	PreferredLanguage string `json:"preferred_language"`
	CreatedAt         string `json:"created_at"`
	UpdatedAt         string `json:"updated_at"`
}

type AdminShop struct {
	ID   string `json:"id"`
	Slug string `json:"slug"`
	Name string `json:"name"`
}

type VerifyTokenResult struct {
	User       User        `json:"user"`
	AdminShops []AdminShop `json:"admin_shops"`
}

func (s *Service) VerifyTokenAndUpsertUser(ctx context.Context, idToken string) (VerifyTokenResult, error) {
	if s.verifier == nil {
		return VerifyTokenResult{}, ErrVerifierNotConfigured
	}

	token, err := s.verifier.VerifyIDToken(ctx, idToken)
	if err != nil {
		return VerifyTokenResult{}, err
	}

	phone, email, name := extractClaims(token)

	// A saved contact email (including an explicitly cleared value) takes precedence
	// over provider claims. Firebase UID remains the authentication identity.
	var user User
	row := s.db.QueryRowContext(ctx, `
WITH upsert AS (
  INSERT INTO users (firebase_uid, phone, email, name)
  VALUES ($1, NULLIF($2, ''), NULLIF($3, ''), NULLIF($4, ''))
  ON CONFLICT (firebase_uid) DO UPDATE SET
    phone = COALESCE(EXCLUDED.phone, users.phone),
    email = COALESCE(users.email, EXCLUDED.email),
    name = COALESCE(EXCLUDED.name, users.name),
    updated_at = NOW()
  WHERE users.phone IS DISTINCT FROM COALESCE(EXCLUDED.phone, users.phone)
     OR users.email IS DISTINCT FROM COALESCE(users.email, EXCLUDED.email)
     OR users.name IS DISTINCT FROM COALESCE(EXCLUDED.name, users.name)
  RETURNING id::text, firebase_uid, COALESCE(phone, '') AS phone, COALESCE(email, '') AS email, COALESCE(name, '') AS name,
            role, preferred_language, created_at::text, updated_at::text
)
SELECT id::text, firebase_uid, phone, email, name, role, preferred_language,
       created_at::text, updated_at::text
FROM upsert
UNION ALL
SELECT id::text, firebase_uid, COALESCE(phone, ''), COALESCE(email, ''), COALESCE(name, ''), role, preferred_language,
       created_at::text, updated_at::text
FROM users
WHERE firebase_uid = $1
LIMIT 1
`, token.UID, phone, email, name)

	if err := row.Scan(
		&user.ID,
		&user.FirebaseUID,
		&user.Phone,
		&user.Email,
		&user.Name,
		&user.Role,
		&user.PreferredLanguage,
		&user.CreatedAt,
		&user.UpdatedAt,
	); err != nil {
		return VerifyTokenResult{}, fmt.Errorf("upsert user: %w", err)
	}

	adminShops, err := s.getAdminShops(ctx, user)
	if err != nil {
		return VerifyTokenResult{}, err
	}

	return VerifyTokenResult{
		User:       user,
		AdminShops: adminShops,
	}, nil
}

func (s *Service) getAdminShops(ctx context.Context, user User) ([]AdminShop, error) {
	switch user.Role {
	case "super_admin":
		rows, err := s.db.QueryContext(ctx, `
SELECT id::text, slug, name
FROM shops
WHERE is_active = TRUE
ORDER BY name ASC
`)
		if err != nil {
			return nil, fmt.Errorf("list shops: %w", err)
		}
		defer rows.Close()

		var out []AdminShop
		for rows.Next() {
			var shop AdminShop
			if err := rows.Scan(&shop.ID, &shop.Slug, &shop.Name); err != nil {
				return nil, fmt.Errorf("scan shop: %w", err)
			}
			out = append(out, shop)
		}
		if err := rows.Err(); err != nil {
			return nil, fmt.Errorf("list shops: %w", err)
		}
		return out, nil

	case "shop_admin":
		rows, err := s.db.QueryContext(ctx, `
SELECT s.id::text, s.slug, s.name
FROM shop_users su
JOIN shops s ON s.id = su.shop_id
WHERE su.user_id = $1
  AND s.is_active = TRUE
ORDER BY s.name ASC
`, user.ID)
		if err != nil {
			return nil, fmt.Errorf("list admin shops: %w", err)
		}
		defer rows.Close()

		var out []AdminShop
		for rows.Next() {
			var shop AdminShop
			if err := rows.Scan(&shop.ID, &shop.Slug, &shop.Name); err != nil {
				return nil, fmt.Errorf("scan admin shop: %w", err)
			}
			out = append(out, shop)
		}
		if err := rows.Err(); err != nil {
			return nil, fmt.Errorf("list admin shops: %w", err)
		}
		return out, nil

	default:
		return []AdminShop{}, nil
	}
}

func extractClaims(token *firebaseAuth.Token) (phone, email, name string) {
	if token == nil {
		return "", "", ""
	}

	phone = readStringClaim(token.Claims, "phone_number")
	email = readStringClaim(token.Claims, "email")
	name = readStringClaim(token.Claims, "name")

	phone = strings.TrimSpace(phone)
	email = strings.TrimSpace(email)
	name = strings.TrimSpace(name)

	return phone, email, name
}

func readStringClaim(claims map[string]interface{}, key string) string {
	if claims == nil {
		return ""
	}
	v, ok := claims[key]
	if !ok || v == nil {
		return ""
	}
	s, ok := v.(string)
	if !ok {
		return ""
	}
	return s
}

package auth

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"strings"

	firebaseAuth "firebase.google.com/go/v4/auth"
)

type DevVerifier struct{}

func NewDevVerifier() DevVerifier {
	return DevVerifier{}
}

func (DevVerifier) VerifyIDToken(_ context.Context, idToken string) (*firebaseAuth.Token, error) {
	uid, claims, err := parseDevToken(idToken)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrInvalidToken, err)
	}
	return &firebaseAuth.Token{
		UID:    uid,
		Claims: claims,
	}, nil
}

func parseDevToken(idToken string) (string, map[string]interface{}, error) {
	const prefix = "dev:"
	if !strings.HasPrefix(idToken, prefix) {
		return "", nil, errors.New("invalid development token")
	}

	raw := strings.TrimPrefix(idToken, prefix)
	uid := raw
	query := ""
	if before, after, found := strings.Cut(raw, "?"); found {
		uid = before
		query = after
	}
	uid = strings.TrimSpace(uid)
	if uid == "" {
		return "", nil, errors.New("development token uid is required")
	}

	values, err := url.ParseQuery(query)
	if err != nil {
		return "", nil, errors.New("invalid development token claims")
	}

	claims := map[string]interface{}{}
	for tokenKey, claimKey := range map[string]string{
		"phone": "phone_number",
		"email": "email",
		"name":  "name",
	} {
		if value := strings.TrimSpace(values.Get(tokenKey)); value != "" {
			claims[claimKey] = value
		}
	}

	return uid, claims, nil
}

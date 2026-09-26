package api

import (
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"testing"

	"ecommerce/backend/internal/config"

	"github.com/DATA-DOG/go-sqlmock"
)

func TestListShopsReturnsOnlyActivePublicDirectoryData(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	mock.ExpectQuery(`(?s)SELECT id::text, name, slug, COALESCE\(city, ''\).*FROM shops.*WHERE is_active = TRUE.*ORDER BY name ASC`).
		WillReturnRows(sqlmock.NewRows([]string{"id", "name", "slug", "city"}).
			AddRow("10000000-0000-0000-0000-000000000001", "Corner Store", "corner-store", "Pune").
			AddRow("10000000-0000-0000-0000-000000000002", "Stationery House", "stationery-house", "Mysuru"))

	router, err := NewRouter(RouterDeps{
		Config: config.Config{CORSAllowOrigins: []string{"*"}},
		DB:     db,
	})
	if err != nil {
		t.Fatal(err)
	}

	res := httptest.NewRecorder()
	router.ServeHTTP(res, httptest.NewRequest(http.MethodGet, "/api/shops", nil))

	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusOK, res.Body.String())
	}
	var body struct {
		Data struct {
			Shops []map[string]any `json:"shops"`
		} `json:"data"`
	}
	if err := json.Unmarshal(res.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if len(body.Data.Shops) != 2 {
		t.Fatalf("shops = %v, want two public shops", body.Data.Shops)
	}
	if body.Data.Shops[0]["slug"] != "corner-store" || body.Data.Shops[1]["slug"] != "stationery-house" {
		t.Fatalf("shops are not ordered by name: %v", body.Data.Shops)
	}
	for _, shop := range body.Data.Shops {
		for _, privateField := range []string{"address", "pincode", "whatsapp_number", "settings", "is_active"} {
			if _, ok := shop[privateField]; ok {
				t.Fatalf("%s leaked in public directory response: %v", privateField, shop)
			}
		}
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatal(err)
	}
}

func TestListShopsReturnsDatabaseErrors(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	mock.ExpectQuery("FROM shops").WillReturnError(sqlmock.ErrCancelled)
	router, err := NewRouter(RouterDeps{Config: config.Config{CORSAllowOrigins: []string{"*"}}, DB: db})
	if err != nil {
		t.Fatal(err)
	}

	res := httptest.NewRecorder()
	router.ServeHTTP(res, httptest.NewRequest(http.MethodGet, "/api/shops", nil))
	if res.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusInternalServerError, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatal(err)
	}
}

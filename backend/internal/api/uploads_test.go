package api

import (
	"bytes"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"ecommerce/backend/internal/auth"
	"ecommerce/backend/internal/config"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/gin-gonic/gin"
)

func TestAdminUploadImageRecordsImageAsset(t *testing.T) {
	gin.SetMode(gin.TestMode)

	originalUpload := uploadImageToProvider
	uploadImageToProvider = func(_, _, _, _, shopID string, file multipart.File, originalName string) (string, string, error) {
		content, err := io.ReadAll(file)
		if err != nil {
			t.Fatalf("ReadAll upload file: %v", err)
		}
		if shopID != "10000000-0000-0000-0000-000000000001" {
			t.Fatalf("shopID = %q", shopID)
		}
		if originalName != "pixel.png" {
			t.Fatalf("originalName = %q", originalName)
		}
		if len(content) == 0 {
			t.Fatal("expected uploaded file content")
		}
		return "https://res.cloudinary.com/demo/image/upload/pixel.png", "test/asset-1", nil
	}
	defer func() { uploadImageToProvider = originalUpload }()

	router, mock, closeDB := newUploadTestRouter(t)
	defer closeDB()
	expectUploadShopAdmin(mock)
	mock.ExpectExec("INSERT INTO image_assets").
		WithArgs(
			"10000000-0000-0000-0000-000000000001",
			"00000000-0000-0000-0000-000000000001",
			"test/asset-1",
			"https://res.cloudinary.com/demo/image/upload/pixel.png",
			"admin_upload",
			"pixel.png",
			"image/png",
			int64(len(tinyPNG)),
		).
		WillReturnResult(sqlmock.NewResult(0, 1))

	body, contentType := multipartUploadBody(t, "image", "pixel.png", tinyPNG)
	req := httptest.NewRequest(http.MethodPost, "/api/admin/upload-image", body)
	req.Header.Set("Authorization", "Bearer test-token")
	req.Header.Set("Content-Type", contentType)
	res := httptest.NewRecorder()

	router.ServeHTTP(res, req)

	if res.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusOK, res.Body.String())
	}
	if !strings.Contains(res.Body.String(), `"public_id":"test/asset-1"`) {
		t.Fatalf("expected public_id in response: %s", res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestAdminUploadImageRejectsInvalidFileType(t *testing.T) {
	gin.SetMode(gin.TestMode)

	router, mock, closeDB := newUploadTestRouter(t)
	defer closeDB()
	expectUploadShopAdmin(mock)

	body, contentType := multipartUploadBody(t, "image", "not-image.txt", []byte("not an image"))
	req := httptest.NewRequest(http.MethodPost, "/api/admin/upload-image", body)
	req.Header.Set("Authorization", "Bearer test-token")
	req.Header.Set("Content-Type", contentType)
	res := httptest.NewRecorder()

	router.ServeHTTP(res, req)

	if res.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusBadRequest, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestAdminUploadImageRejectsInvalidProviderMetadata(t *testing.T) {
	gin.SetMode(gin.TestMode)

	tests := []struct {
		name     string
		url      string
		publicID string
	}{
		{name: "http url", url: "http://res.cloudinary.com/demo/image/upload/pixel.png", publicID: "test/asset-1"},
		{name: "svg url", url: "https://res.cloudinary.com/demo/image/upload/pixel.svg", publicID: "test/asset-1"},
		{name: "empty public id", url: "https://res.cloudinary.com/demo/image/upload/pixel.png", publicID: ""},
		{name: "unsafe public id", url: "https://res.cloudinary.com/demo/image/upload/pixel.png", publicID: "../asset-1"},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			originalUpload := uploadImageToProvider
			uploadImageToProvider = func(_, _, _, _, _ string, _ multipart.File, _ string) (string, string, error) {
				return tt.url, tt.publicID, nil
			}
			defer func() { uploadImageToProvider = originalUpload }()

			router, mock, closeDB := newUploadTestRouter(t)
			defer closeDB()
			expectUploadShopAdmin(mock)

			body, contentType := multipartUploadBody(t, "image", "pixel.png", tinyPNG)
			req := httptest.NewRequest(http.MethodPost, "/api/admin/upload-image", body)
			req.Header.Set("Authorization", "Bearer test-token")
			req.Header.Set("Content-Type", contentType)
			res := httptest.NewRecorder()

			router.ServeHTTP(res, req)

			if res.Code != http.StatusBadGateway {
				t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusBadGateway, res.Body.String())
			}
			if err := mock.ExpectationsWereMet(); err != nil {
				t.Fatalf("unmet expectations: %v", err)
			}
		})
	}
}

var tinyPNG = []byte{
	0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
	0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
	0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
	0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
	0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41,
	0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00,
	0x00, 0x03, 0x01, 0x01, 0x00, 0x18, 0xdd, 0x8d,
	0xb0, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
	0x44, 0xae, 0x42, 0x60, 0x82,
}

func TestAdminUploadImageRejectsOversizedFile(t *testing.T) {
	gin.SetMode(gin.TestMode)

	router, mock, closeDB := newUploadTestRouter(t)
	defer closeDB()
	expectUploadShopAdmin(mock)

	body, contentType := multipartUploadBody(t, "image", "large.png", bytes.Repeat([]byte{0x89}, maxUploadImageBytes+2048))
	req := httptest.NewRequest(http.MethodPost, "/api/admin/upload-image", body)
	req.Header.Set("Authorization", "Bearer test-token")
	req.Header.Set("Content-Type", contentType)
	res := httptest.NewRecorder()

	router.ServeHTTP(res, req)

	if res.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d; body=%s", res.Code, http.StatusBadRequest, res.Body.String())
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func newUploadTestRouter(t *testing.T) (*gin.Engine, sqlmock.Sqlmock, func()) {
	t.Helper()

	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock.New: %v", err)
	}

	router, err := NewRouter(RouterDeps{
		Config: config.Config{
			CORSAllowOrigins:       []string{"*"},
			CloudinaryCloudName:    "cloud",
			CloudinaryAPIKey:       "key",
			CloudinaryAPISecret:    "secret",
			CloudinaryUploadFolder: "test",
		},
		DB: db,
		AuthService: fakeRouterAuthService{result: auth.VerifyTokenResult{
			User: auth.User{ID: "00000000-0000-0000-0000-000000000001", Role: "shop_admin"},
		}},
	})
	if err != nil {
		_ = db.Close()
		t.Fatalf("NewRouter: %v", err)
	}

	return router, mock, func() { _ = db.Close() }
}

func expectUploadShopAdmin(mock sqlmock.Sqlmock) {
	mock.ExpectQuery("SELECT su.shop_id::text").
		WithArgs("00000000-0000-0000-0000-000000000001").
		WillReturnRows(sqlmock.NewRows([]string{"shop_id", "is_active"}).AddRow("10000000-0000-0000-0000-000000000001", true))
}

func multipartUploadBody(t *testing.T, fieldName, fileName string, content []byte) (*bytes.Buffer, string) {
	t.Helper()

	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	part, err := writer.CreateFormFile(fieldName, fileName)
	if err != nil {
		t.Fatalf("CreateFormFile: %v", err)
	}
	if _, err := part.Write(content); err != nil {
		t.Fatalf("Write: %v", err)
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}
	return &body, writer.FormDataContentType()
}

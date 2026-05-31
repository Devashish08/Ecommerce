package api

import (
	"bytes"
	"context"
	"crypto/sha1"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"ecommerce/backend/internal/httpapi"
	"ecommerce/backend/internal/middleware"

	"github.com/gin-gonic/gin"
)

const maxUploadImageBytes = 5 << 20

var uploadImageToProvider = uploadToCloudinary

var allowedImageMIMEs = map[string]struct{}{
	"image/jpeg": {},
	"image/png":  {},
	"image/webp": {},
}

func (s *Server) AdminUploadImage(c *gin.Context) {
	shopID, ok := middleware.ShopID(c)
	if !ok {
		httpapi.Fail(c, http.StatusForbidden, "FORBIDDEN", "shop context missing", nil)
		return
	}

	cfg := s.deps.Config
	if cfg.CloudinaryCloudName == "" || cfg.CloudinaryAPIKey == "" || cfg.CloudinaryAPISecret == "" {
		httpapi.Fail(c, http.StatusServiceUnavailable, "UPLOAD_NOT_CONFIGURED", "image upload provider is not configured", nil)
		return
	}

	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxUploadImageBytes+1024)
	file, header, err := c.Request.FormFile("image")
	if err != nil {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "image file is required", nil)
		return
	}
	defer file.Close()

	if header.Size > maxUploadImageBytes {
		httpapi.Fail(c, http.StatusBadRequest, "FILE_TOO_LARGE", "image must be 5MB or smaller", nil)
		return
	}

	contentType, err := sniffImageContentType(file)
	if err != nil {
		httpapi.Fail(c, http.StatusBadRequest, "VALIDATION_ERROR", "failed to read image", nil)
		return
	}
	if _, ok := allowedImageMIMEs[contentType]; !ok {
		httpapi.Fail(c, http.StatusBadRequest, "INVALID_FILE_TYPE", "only JPEG, PNG, and WebP images are allowed", nil)
		return
	}

	ext := strings.ToLower(filepath.Ext(header.Filename))
	if !isAllowedImageExtension(ext) {
		httpapi.Fail(c, http.StatusBadRequest, "INVALID_FILE_TYPE", "invalid image extension", nil)
		return
	}

	url, publicID, err := uploadImageToProvider(cfg.CloudinaryCloudName, cfg.CloudinaryAPIKey, cfg.CloudinaryAPISecret, cfg.CloudinaryUploadFolder, shopID, file, header.Filename)
	if err != nil {
		httpapi.Fail(c, http.StatusBadGateway, "UPLOAD_FAILED", "failed to upload image", map[string]interface{}{"error": err.Error()})
		return
	}
	url, publicID, err = validateProviderUploadResult(url, publicID)
	if err != nil {
		httpapi.Fail(c, http.StatusBadGateway, "UPLOAD_FAILED", "image provider returned invalid metadata", map[string]interface{}{"error": err.Error()})
		return
	}

	user, _ := middleware.CurrentUser(c)
	if err := s.insertImageAsset(c.Request.Context(), shopID, user.ID, publicID, url, "admin_upload", header.Filename, contentType, header.Size); err != nil {
		httpapi.Fail(c, http.StatusInternalServerError, "DB_ERROR", "failed to record uploaded image", map[string]interface{}{"error": err.Error()})
		return
	}

	httpapi.OK(c, gin.H{
		"url":       url,
		"public_id": publicID,
	})
}

func (s *Server) insertImageAsset(ctx context.Context, shopID, uploadedByUserID, publicID, secureURL, resourceType, originalFilename, contentType string, sizeBytes int64) error {
	_, err := s.deps.DB.ExecContext(ctx, `
INSERT INTO image_assets (
  shop_id, uploaded_by_user_id, provider, provider_public_id, secure_url,
  resource_type, original_filename, content_type, size_bytes
)
VALUES ($1::uuid, NULLIF($2, '')::uuid, 'cloudinary', $3, $4, $5, NULLIF($6, ''), NULLIF($7, ''), $8)
ON CONFLICT (provider, provider_public_id) DO UPDATE SET
  secure_url = EXCLUDED.secure_url,
  resource_type = EXCLUDED.resource_type,
  original_filename = EXCLUDED.original_filename,
  content_type = EXCLUDED.content_type,
  size_bytes = EXCLUDED.size_bytes
`, shopID, uploadedByUserID, publicID, secureURL, resourceType, originalFilename, contentType, sizeBytes)
	return err
}

func sniffImageContentType(file multipart.File) (string, error) {
	head := make([]byte, 512)
	n, err := file.Read(head)
	if err != nil && err != io.EOF {
		return "", err
	}
	if _, err := file.Seek(0, io.SeekStart); err != nil {
		return "", err
	}
	return http.DetectContentType(head[:n]), nil
}

func isAllowedImageExtension(ext string) bool {
	switch ext {
	case ".jpg", ".jpeg", ".png", ".webp":
		return true
	default:
		return false
	}
}

func uploadToCloudinary(cloudName, apiKey, apiSecret, baseFolder, shopID string, file multipart.File, originalName string) (string, string, error) {
	timestamp := fmt.Sprintf("%d", time.Now().Unix())
	folder := strings.Trim(strings.Trim(baseFolder, "/")+"/"+shopID, "/")
	publicID := fmt.Sprintf("img_%d", time.Now().UnixNano())

	params := map[string]string{
		"folder":    folder,
		"public_id": publicID,
		"timestamp": timestamp,
	}
	signature := cloudinarySignature(params, apiSecret)

	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	for k, v := range params {
		if err := writer.WriteField(k, v); err != nil {
			return "", "", err
		}
	}
	if err := writer.WriteField("api_key", apiKey); err != nil {
		return "", "", err
	}
	if err := writer.WriteField("signature", signature); err != nil {
		return "", "", err
	}

	part, err := writer.CreateFormFile("file", filepath.Base(originalName))
	if err != nil {
		return "", "", err
	}
	if _, err := io.Copy(part, file); err != nil {
		return "", "", err
	}
	if err := writer.Close(); err != nil {
		return "", "", err
	}

	req, err := http.NewRequest(http.MethodPost, fmt.Sprintf("https://api.cloudinary.com/v1_1/%s/image/upload", cloudName), &body)
	if err != nil {
		return "", "", err
	}
	req.Header.Set("Content-Type", writer.FormDataContentType())

	client := &http.Client{Timeout: 30 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return "", "", err
	}
	defer resp.Body.Close()

	var out struct {
		SecureURL string `json:"secure_url"`
		PublicID  string `json:"public_id"`
		Error     struct {
			Message string `json:"message"`
		} `json:"error"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return "", "", err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		if out.Error.Message != "" {
			return "", "", fmt.Errorf("cloudinary: %s", out.Error.Message)
		}
		return "", "", fmt.Errorf("cloudinary returned status %d", resp.StatusCode)
	}
	if out.SecureURL == "" || out.PublicID == "" {
		return "", "", fmt.Errorf("cloudinary response missing secure_url or public_id")
	}
	return validateProviderUploadResult(out.SecureURL, out.PublicID)
}

func validateProviderUploadResult(rawURL, rawPublicID string) (string, string, error) {
	secureURL, err := normalizeAdminImageURL(rawURL)
	if err != nil {
		return "", "", fmt.Errorf("provider secure_url: %w", err)
	}

	publicID := strings.TrimSpace(rawPublicID)
	if !isValidProviderPublicID(publicID) {
		return "", "", fmt.Errorf("provider public_id has invalid format")
	}

	return secureURL, publicID, nil
}

func isValidProviderPublicID(publicID string) bool {
	if publicID == "" || len(publicID) > 512 {
		return false
	}
	if strings.HasPrefix(publicID, "/") || strings.HasSuffix(publicID, "/") {
		return false
	}
	if strings.Contains(publicID, "..") || strings.Contains(publicID, "//") || strings.Contains(publicID, "\\") {
		return false
	}
	for _, r := range publicID {
		switch {
		case r >= 'a' && r <= 'z':
		case r >= 'A' && r <= 'Z':
		case r >= '0' && r <= '9':
		case r == '_', r == '-', r == '.', r == '/':
		default:
			return false
		}
	}
	return true
}

func cloudinarySignature(params map[string]string, apiSecret string) string {
	keys := make([]string, 0, len(params))
	for k := range params {
		keys = append(keys, k)
	}
	sort.Strings(keys)

	parts := make([]string, 0, len(keys))
	for _, k := range keys {
		parts = append(parts, k+"="+params[k])
	}
	sum := sha1.Sum([]byte(strings.Join(parts, "&") + apiSecret))
	return hex.EncodeToString(sum[:])
}

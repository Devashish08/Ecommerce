package httpapi

import "github.com/gin-gonic/gin"

// ExposeErrorDetails controls whether error `details` are returned to clients.
// Set this at startup (recommended: true in development, false in production).
var ExposeErrorDetails = true

type ErrorResponse struct {
	Code    string                 `json:"code"`
	Message string                 `json:"message"`
	Details map[string]interface{} `json:"details,omitempty"`
}

type Response struct {
	Success bool           `json:"success"`
	Data    interface{}    `json:"data,omitempty"`
	Error   *ErrorResponse `json:"error,omitempty"`
}

func OK(c *gin.Context, data interface{}) {
	c.JSON(200, Response{
		Success: true,
		Data:    data,
		Error:   nil,
	})
}

func Fail(c *gin.Context, status int, code, message string, details map[string]interface{}) {
	if !ExposeErrorDetails {
		details = nil
	}

	c.JSON(status, Response{
		Success: false,
		Data:    nil,
		Error: &ErrorResponse{
			Code:    code,
			Message: message,
			Details: details,
		},
	})
}

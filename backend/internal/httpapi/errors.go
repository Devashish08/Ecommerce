package httpapi

import (
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"
)

// Error is a failure that carries its own HTTP answer.
type Error struct {
	Status  int
	Code    string
	Message string
	Details map[string]interface{}
}

func (e *Error) Error() string {
	return e.Code + ": " + e.Message
}

func NewError(status int, code, message string, details map[string]interface{}) *Error {
	return &Error{Status: status, Code: code, Message: message, Details: details}
}

// DBError is a 500 DB_ERROR whose details carry the underlying cause.
func DBError(message string, cause error) *Error {
	return NewError(http.StatusInternalServerError, "DB_ERROR", message, map[string]interface{}{"error": cause.Error()})
}

// Respond writes err as the response through Fail, so detail redaction, cause
// logging and the error-code context key apply. An error that is not an *Error
// becomes a generic 500.
func Respond(c *gin.Context, err error) {
	var apiErr *Error
	if errors.As(err, &apiErr) {
		Fail(c, apiErr.Status, apiErr.Code, apiErr.Message, apiErr.Details)
		return
	}
	Fail(c, http.StatusInternalServerError, "SERVER_ERROR", "internal error", map[string]interface{}{"error": err.Error()})
}

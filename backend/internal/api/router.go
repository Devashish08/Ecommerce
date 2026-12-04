package api

import (
	"database/sql"
	"net/http"
	"strings"
	"time"

	"ecommerce/backend/internal/config"
	"ecommerce/backend/internal/middleware"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
)

type RouterDeps struct {
	Config      config.Config
	DB          *sql.DB
	AuthService middleware.AuthService
	Metrics     *middleware.OperationalMetrics
}

func NewRouter(deps RouterDeps) (*gin.Engine, error) {
	if deps.Metrics == nil {
		deps.Metrics = middleware.NewOperationalMetrics()
	}

	router := gin.New()
	if err := router.SetTrustedProxies(deps.Config.TrustedProxies); err != nil {
		return nil, err
	}
	router.RemoteIPHeaders = []string{"X-Forwarded-For"}
	if deps.Config.TrustedPlatform != "" {
		// Unlike Gin's TrustedPlatform, RemoteIPHeaders still checks the peer CIDR.
		router.RemoteIPHeaders = []string{deps.Config.TrustedPlatform}
	}
	router.Use(gin.Recovery())
	router.Use(middleware.RequestID())
	router.Use(middleware.StructuredRequestLogger())
	router.Use(middleware.RecordOperationalMetrics(deps.Metrics))
	bodyLimit := middleware.LimitJSONBody(middleware.DefaultMaxJSONBodyBytes)
	router.Use(func(c *gin.Context) {
		// This handler enforces its own 5 MiB file limit plus multipart overhead.
		if c.Request.Method == http.MethodPost && c.FullPath() == "/api/admin/upload-image" {
			c.Next()
			return
		}
		bodyLimit(c)
	})

	srv := NewServer(deps)

	authLimiter := middleware.NewRateLimiter(10, time.Minute)
	inquiryLimiter := middleware.NewRateLimiter(5, time.Minute)
	cartLimiter := middleware.NewRateLimiter(120, time.Minute)
	orderLimiter := middleware.NewRateLimiter(5, time.Minute)
	orderReadLimiter := middleware.NewRateLimiter(60, time.Minute)
	uploadLimiter := middleware.NewRateLimiter(10, time.Minute)
	telemetryLimiter := middleware.NewRateLimiter(20, time.Minute)

	router.Use(cors.New(cors.Config{
		AllowOrigins:     deps.Config.CORSAllowOrigins,
		AllowMethods:     []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowHeaders:     []string{"Authorization", "Content-Type", "X-Session-Id", "X-Guest-Order-Token", "Idempotency-Key", middleware.AdminShopHeader},
		ExposeHeaders:    []string{"Content-Length", "X-Request-Id"},
		AllowCredentials: false,
	}))

	api := router.Group("/api")
	{
		api.GET("/health", srv.Health)
		api.POST("/telemetry/frontend-error", middleware.RateLimit(telemetryLimiter), srv.ReportFrontendError)
		api.POST("/auth/verify-token", middleware.RateLimit(authLimiter), srv.VerifyToken)

		// Public shopfront APIs
		api.GET("/shops", srv.ListShops)
		api.GET("/shops/:slug", srv.GetShop)
		api.GET("/shops/:slug/categories", srv.ListCategories)
		api.GET("/shops/:slug/categories/:categorySlug", srv.GetCategoryWithProducts)
		api.GET("/shops/:slug/products/search", srv.SearchProducts)
		api.GET("/shops/:slug/products", srv.ListProducts)
		api.GET("/shops/:slug/products/:productSlug", srv.GetProduct)
		api.POST("/shops/:slug/inquiries", middleware.RateLimit(inquiryLimiter), srv.CreateInquiry)

		// Cart (guest via X-Session-Id, or logged-in via Firebase)
		api.GET("/shops/:slug/cart", middleware.RateLimit(cartLimiter), middleware.OptionalAuth(deps.AuthService), srv.GetCart)
		api.POST("/shops/:slug/cart", middleware.RateLimit(cartLimiter), middleware.OptionalAuth(deps.AuthService), srv.AddToCart)
		api.POST("/shops/:slug/cart/merge", middleware.RateLimit(cartLimiter), middleware.RequireAuth(deps.AuthService), srv.MergeCart)
		api.PUT("/shops/:slug/cart/:itemId", middleware.RateLimit(cartLimiter), middleware.OptionalAuth(deps.AuthService), srv.UpdateCartItem)
		api.DELETE("/shops/:slug/cart/:itemId", middleware.RateLimit(cartLimiter), middleware.OptionalAuth(deps.AuthService), srv.RemoveCartItem)
		api.DELETE("/shops/:slug/cart", middleware.RateLimit(cartLimiter), middleware.OptionalAuth(deps.AuthService), srv.ClearCart)

		// Orders
		api.POST("/shops/:slug/orders", middleware.RateLimit(orderLimiter), middleware.OptionalAuth(deps.AuthService), srv.CreateOrder)
		api.GET("/orders", middleware.RequireAuth(deps.AuthService), srv.ListMyOrders)
		api.GET("/orders/:id", middleware.RateLimit(orderReadLimiter), middleware.OptionalAuth(deps.AuthService), srv.GetOrder)
		api.POST("/orders/:id/cancel", middleware.RateLimit(orderReadLimiter), middleware.OptionalAuth(deps.AuthService), srv.CancelOrder)

		// Jobs for an external scheduler. They take a shared token, not a user, and
		// have no rate limiter: the scheduler calls on a timetable.
		api.POST("/internal/jobs/expire-guest-orders", srv.RequireJobsToken, srv.ExpireGuestOrders)

		// User account
		api.GET("/users/me", middleware.RequireAuth(deps.AuthService), srv.GetMe)
		api.PUT("/users/me", middleware.RequireAuth(deps.AuthService), srv.UpdateMe)
		api.GET("/users/me/addresses", middleware.RequireAuth(deps.AuthService), srv.ListMyAddresses)
		api.POST("/users/me/addresses", middleware.RequireAuth(deps.AuthService), srv.CreateMyAddress)
		api.PUT("/users/me/addresses/:id", middleware.RequireAuth(deps.AuthService), srv.UpdateMyAddress)
		api.DELETE("/users/me/addresses/:id", middleware.RequireAuth(deps.AuthService), srv.DeleteMyAddress)
		api.GET("/users/me/wishlist", middleware.RequireAuth(deps.AuthService), srv.ListMyWishlist)
		api.POST("/users/me/wishlist", middleware.RequireAuth(deps.AuthService), srv.AddToWishlist)
		api.DELETE("/users/me/wishlist/:productId", middleware.RequireAuth(deps.AuthService), srv.RemoveFromWishlist)

		// Admin (shop admin)
		admin := api.Group("/admin")
		admin.Use(middleware.RequireAuth(deps.AuthService), middleware.RequireShopAdmin(deps.DB))
		{
			admin.GET("/dashboard", srv.AdminDashboard)

			admin.GET("/products", srv.AdminListProducts)
			admin.GET("/products/:id", srv.AdminGetProduct)
			admin.POST("/products", srv.AdminCreateProduct)
			admin.PUT("/products/:id", srv.AdminUpdateProduct)
			admin.DELETE("/products/:id", srv.AdminDeleteProduct)
			admin.PATCH("/products/:id/stock", srv.AdminChangeProductStock)

			admin.GET("/categories", srv.AdminListCategories)
			admin.POST("/categories", srv.AdminCreateCategory)
			admin.PUT("/categories/:id", srv.AdminUpdateCategory)
			admin.DELETE("/categories/:id", srv.AdminDeleteCategory)

			admin.GET("/orders", srv.AdminListOrders)
			admin.GET("/orders/:id", srv.AdminGetOrder)
			admin.PUT("/orders/:id/status", srv.AdminUpdateOrderStatus)
			admin.PUT("/orders/:id/payment", srv.AdminMarkOrderPaid)

			admin.GET("/customers", srv.AdminListCustomers)
			admin.GET("/customers/:id/orders", srv.AdminGetCustomerOrders)

			admin.GET("/inquiries", srv.AdminListInquiries)
			admin.PUT("/inquiries/:id/status", srv.AdminUpdateInquiryStatus)

			admin.GET("/settings", srv.AdminGetSettings)
			admin.PUT("/settings", srv.AdminUpdateSettings)

			admin.POST("/upload-image", middleware.RateLimit(uploadLimiter), srv.AdminUploadImage)
		}

		// Super admin
		super := api.Group("/super-admin")
		super.Use(middleware.RequireAuth(deps.AuthService), middleware.RequireRole("super_admin"))
		{
			super.GET("/shops", srv.SuperListShops)
			super.POST("/shops", srv.SuperCreateShop)
			super.PUT("/shops/:id", srv.SuperUpdateShop)

			super.GET("/users", srv.SuperListUsers)
			super.PUT("/shop-users", srv.SuperUpsertShopUser)
		}
	}

	return router, nil
}

func bearerToken(authorizationHeader string) string {
	authorizationHeader = strings.TrimSpace(authorizationHeader)
	if authorizationHeader == "" {
		return ""
	}

	parts := strings.SplitN(authorizationHeader, " ", 2)
	if len(parts) != 2 {
		return ""
	}
	if strings.ToLower(strings.TrimSpace(parts[0])) != "bearer" {
		return ""
	}
	return strings.TrimSpace(parts[1])
}

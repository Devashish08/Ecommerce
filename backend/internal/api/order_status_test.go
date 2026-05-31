package api

import "testing"

func TestAllowedStatusTransitionForDeliveryMethod(t *testing.T) {
	tests := []struct {
		name           string
		from           string
		to             string
		deliveryMethod string
		want           bool
	}{
		{"pickup next ready", "processing", "ready", "pickup", true},
		{"pickup delivered from ready", "ready", "delivered", "pickup", true},
		{"pickup cannot ship", "processing", "shipped", "pickup", false},
		{"delivery ships after processing", "processing", "shipped", "delivery", true},
		{"delivery out for delivery after shipped", "shipped", "out_for_delivery", "delivery", true},
		{"delivery cannot bypass out for delivery", "shipped", "delivered", "delivery", false},
		{"delivery cannot be ready for pickup", "processing", "ready", "delivery", false},
		{"can cancel before terminal step", "confirmed", "cancelled", "delivery", true},
		{"cannot cancel ready pickup", "ready", "cancelled", "pickup", false},
		{"cannot move after delivered", "delivered", "cancelled", "delivery", false},
		{"no-op allowed", "confirmed", "confirmed", "pickup", true},
		{"unknown delivery method blocked", "processing", "ready", "courier", false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := isAllowedStatusTransitionForDeliveryMethod(tt.from, tt.to, tt.deliveryMethod)
			if got != tt.want {
				t.Fatalf("isAllowedStatusTransitionForDeliveryMethod(%q, %q, %q) = %v, want %v", tt.from, tt.to, tt.deliveryMethod, got, tt.want)
			}
		})
	}
}

func TestKnownOrderStatus(t *testing.T) {
	if !isKnownOrderStatus("out_for_delivery") {
		t.Fatal("expected out_for_delivery to be known")
	}
	if isKnownOrderStatus("refunded") {
		t.Fatal("expected refunded to be unknown in MVP status workflow")
	}
}

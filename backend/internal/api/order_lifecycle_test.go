package api

import (
	"context"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
)

// Order placement locks product rows in ID order. A cancel that locked them in
// order-item order could deadlock against it.
func TestRestoreOrderStockTxUpdatesProductsInIDOrder(t *testing.T) {
	db, mock, err := sqlmock.New()
	if err != nil {
		t.Fatalf("sqlmock.New: %v", err)
	}
	defer db.Close()

	const first = "10000000-0000-0000-0000-000000000001"
	const second = "10000000-0000-0000-0000-000000000002"

	mock.ExpectBegin()
	mock.ExpectQuery("FROM order_items").
		WithArgs("order-1").
		WillReturnRows(sqlmock.NewRows([]string{"product_id", "quantity"}).
			AddRow(second, 1).
			AddRow(first, 2))
	mock.ExpectExec("UPDATE products").WithArgs(2, first, "shop-1").WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectExec("UPDATE products").WithArgs(1, second, "shop-1").WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectRollback()

	tx, err := db.Begin()
	if err != nil {
		t.Fatalf("Begin: %v", err)
	}
	if err := restoreOrderStockTx(context.Background(), tx, "order-1", "shop-1"); err != nil {
		t.Fatalf("restoreOrderStockTx: %v", err)
	}
	_ = tx.Rollback()
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Fatalf("unmet expectations: %v", err)
	}
}

func TestOrderStatusRules(t *testing.T) {
	for _, status := range orderStatuses {
		if !isKnownOrderStatus(status) {
			t.Errorf("status %q is listed but not known", status)
		}
		wantCancellable := status == orderStatusPending || status == orderStatusConfirmed || status == orderStatusProcessing
		if got := isCancellableOrderStatus(status); got != wantCancellable {
			t.Errorf("isCancellableOrderStatus(%q) = %v, want %v", status, got, wantCancellable)
		}
		if got := orderStatusRestoresStock(status); got != (status == orderStatusCancelled || status == orderStatusNotCollected) {
			t.Errorf("orderStatusRestoresStock(%q) = %v", status, got)
		}
	}
	// Every step of both fulfilment paths must name a known status.
	for method, steps := range orderStatusFlow {
		for from, to := range steps {
			if !isKnownOrderStatus(from) || !isKnownOrderStatus(to) {
				t.Errorf("%s flow has an unknown status in %q -> %q", method, from, to)
			}
		}
	}
}

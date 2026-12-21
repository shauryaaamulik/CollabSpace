package platform

import "testing"

func TestNormalizeURL(t *testing.T) {
	got := normalizeURL("postgresql://u:p@host/db?channel_binding=require&sslmode=require")
	if want := "postgresql://u:p@host/db?sslmode=require"; got != want {
		t.Fatalf("got %s, want %s", got, want)
	}
}

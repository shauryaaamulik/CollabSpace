package auth

import "testing"

func TestPasswordRoundTrip(t *testing.T) {
	h, err := HashPassword("correct horse battery")
	if err != nil {
		t.Fatal(err)
	}
	if !CheckPassword(h, "correct horse battery") {
		t.Fatal("expected password to match")
	}
	if CheckPassword(h, "wrong") || CheckPassword("garbage", "wrong") {
		t.Fatal("expected mismatch")
	}
}

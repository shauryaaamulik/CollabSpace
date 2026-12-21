package api

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestStaticHandler(t *testing.T) {
	dir := t.TempDir()
	must := func(err error) {
		if err != nil {
			t.Fatal(err)
		}
	}
	must(os.WriteFile(filepath.Join(dir, "chat.html"), []byte("chat page"), 0o600))
	must(os.Mkdir(filepath.Join(dir, "chat"), 0o700))

	for url, want := range map[string]int{"/chat": 200, "/missing": 404, "/../../etc/passwd": 404} {
		rec := httptest.NewRecorder()
		staticHandler(dir).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, url, nil))
		if rec.Code != want {
			t.Errorf("%s: got %d, want %d", url, rec.Code, want)
		}
	}
}

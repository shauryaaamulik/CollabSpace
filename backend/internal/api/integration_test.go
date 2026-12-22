package api

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"

	"github.com/collabspace/backend/internal/document"
	"github.com/collabspace/backend/internal/platform"
	csync "github.com/collabspace/backend/internal/sync"
	"github.com/collabspace/backend/migrations"
)

// Needs a PostgreSQL database: TEST_DATABASE_URL=postgres://... go test ./...
func TestAccessRules(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}
	db, err := platform.OpenDB(url)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := platform.Migrate(context.Background(), db, migrations.Files); err != nil {
		t.Fatal(err)
	}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	cfg := platform.Config{FrontendURL: "http://localhost", AuthRateLimit: 1000}
	srv := httptest.NewServer(New(db, csync.NewGateway(document.NewStore(db), nil, logger), cfg, logger).Handler())
	defer srv.Close()

	call := func(token, method, path string, body any) (int, map[string]any, []any) {
		t.Helper()
		var rd io.Reader
		if body != nil {
			b, _ := json.Marshal(body)
			rd = bytes.NewReader(b)
		}
		req, _ := http.NewRequest(method, srv.URL+path, rd)
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		raw, _ := io.ReadAll(res.Body)
		var obj map[string]any
		var arr []any
		if json.Unmarshal(raw, &obj) != nil {
			_ = json.Unmarshal(raw, &arr)
		}
		return res.StatusCode, obj, arr
	}
	register := func(email string) string {
		code, out, _ := call("", "POST", "/api/auth/register", map[string]string{"email": email, "name": "T " + email, "password": "password123"})
		if code != 200 {
			t.Fatalf("register %s: %d %v", email, code, out)
		}
		return out["token"].(string)
	}
	id := t.Name() + "-" + http.StatusText(0)
	owner, viewer, stranger := register("o+"+id+"@x.com"), register("v+"+id+"@x.com"), register("s+"+id+"@x.com")

	_, _, list := call(owner, "GET", "/api/workspaces", nil)
	ws := list[0].(map[string]any)["id"].(string)

	if code, _, _ := call("", "GET", "/api/workspaces", nil); code != 401 {
		t.Errorf("anonymous: %d", code)
	}
	if code, _, _ := call("", "POST", "/api/auth/register", map[string]string{"email": "o+" + id + "@x.com", "name": "x", "password": "password123"}); code != 409 {
		t.Errorf("duplicate email: %d", code)
	}
	if code, _, _ := call(owner, "POST", "/api/workspaces/"+ws+"/members", map[string]string{"email": "v+" + id + "@x.com", "role": "viewer"}); code != 204 {
		t.Fatalf("add viewer: %d", code)
	}
	code, file, _ := call(owner, "POST", "/api/workspaces/"+ws+"/files", map[string]string{"title": "Sketch", "type": "whiteboard"})
	if code != 201 {
		t.Fatalf("create whiteboard: %d", code)
	}
	fid := file["id"].(string)

	checks := []struct {
		who, method, path string
		body              any
		want              int
	}{
		{viewer, "GET", "/api/files/" + fid, nil, 200},
		{viewer, "PATCH", "/api/files/" + fid, map[string]string{"title": "x"}, 403},
		{viewer, "POST", "/api/workspaces/" + ws + "/files", map[string]string{"title": "n", "type": "doc"}, 403},
		{viewer, "POST", "/api/files/" + fid + "/comments", map[string]string{"body": "hi"}, 403},
		{viewer, "POST", "/api/workspaces/" + ws + "/members", map[string]string{"email": "s+" + id + "@x.com", "role": "editor"}, 403},
		{stranger, "GET", "/api/files/" + fid, nil, 404},
		{stranger, "GET", "/api/workspaces/" + ws + "/files", nil, 404},
		{stranger, "GET", "/api/files/not-a-uuid", nil, 404},
		{owner, "POST", "/api/workspaces/" + ws + "/files", map[string]string{"title": "n", "type": "bogus"}, 400},
		{owner, "DELETE", "/api/files/" + fid, nil, 204},
		{owner, "GET", "/api/files/" + fid, nil, 404},
	}
	for _, c := range checks {
		if code, _, _ := call(c.who, c.method, c.path, c.body); code != c.want {
			t.Errorf("%s %s: got %d, want %d", c.method, c.path, code, c.want)
		}
	}

	if code, _, _ := call(owner, "POST", "/api/auth/logout", nil); code != 204 {
		t.Errorf("logout: %d", code)
	}
	if code, _, _ := call(owner, "GET", "/api/me", nil); code != 401 {
		t.Errorf("token still valid after logout: %d", code)
	}
}

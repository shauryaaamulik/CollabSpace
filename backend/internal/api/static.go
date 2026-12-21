package api

import (
	"net/http"
	"os"
	"path"
	"path/filepath"
)

// staticHandler serves the exported frontend. Next.js writes /chat as
// chat.html, so clean URLs are mapped to it. Directories are never listed.
func staticHandler(dir string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		clean := path.Clean("/" + r.URL.Path) // cannot escape the root
		if clean == "/" {
			clean = "/index"
		}
		base := filepath.Join(dir, filepath.FromSlash(clean))
		for _, name := range []string{base, base + ".html"} {
			if info, err := os.Stat(name); err == nil && !info.IsDir() {
				http.ServeFile(w, r, name)
				return
			}
		}
		http.NotFound(w, r)
	})
}

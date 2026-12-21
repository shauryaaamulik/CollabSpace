#!/bin/sh
set -eu
printf 'window.__CONFIG__={apiUrl:"%s"};\n' "$API_URL" > /usr/share/nginx/html/config.js

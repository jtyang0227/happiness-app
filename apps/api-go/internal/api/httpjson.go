package api

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"time"
)

var extClient = &http.Client{Timeout: 20 * time.Second}

// postJSON — 외부 API POST, 실패하면 false(호출 측이 대체 동작)
func postJSON(ctx context.Context, url string, headers map[string]string, body any, out any) bool {
	buf, err := json.Marshal(body)
	if err != nil {
		return false
	}
	req, err := http.NewRequestWithContext(ctx, "POST", url, bytes.NewReader(buf))
	if err != nil {
		return false
	}
	req.Header.Set("Content-Type", "application/json")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	res, err := extClient.Do(req)
	if err != nil {
		return false
	}
	defer res.Body.Close()
	if res.StatusCode/100 != 2 {
		return false
	}
	return json.NewDecoder(res.Body).Decode(out) == nil
}

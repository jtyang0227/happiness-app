// happiness-api-go — 운영 API(apps/api, NestJS)를 같은 계약으로 Go로 옮긴 서버
package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"happiness/api/internal/api"
)

func main() {
	os.Setenv("TZ", "UTC")
	loadDotEnv(".env")
	ctx := context.Background()
	s, err := api.New(ctx)
	if err != nil {
		log.Fatalf("시작 실패: %v", err)
	}
	defer s.Close()
	// happiness-api-go batch <이름|all> — 배치 하나를 지금 실행하고 끝낸다
	if len(os.Args) > 2 && os.Args[1] == "batch" {
		if err := s.RunBatch(os.Args[2]); err != nil {
			log.Fatal(err)
		}
		return
	}
	s.StartBatch()
	port := os.Getenv("PORT")
	if port == "" {
		port = "8095"
	}
	srv := &http.Server{Addr: ":" + port, Handler: s.Handler(), ReadHeaderTimeout: 10 * time.Second}
	go func() {
		log.Printf("happiness-api-go listening on %s", port)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatal(err)
		}
	}()
	sig := make(chan os.Signal, 1)
	signal.Notify(sig, syscall.SIGINT, syscall.SIGTERM)
	<-sig
	c, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	srv.Shutdown(c)
}

// loadDotEnv — 있으면 KEY=VALUE 줄을 환경 변수로(이미 있는 값은 그대로)
func loadDotEnv(path string) {
	b, err := os.ReadFile(path)
	if err != nil {
		return
	}
	for _, line := range splitLines(string(b)) {
		if line == "" || line[0] == '#' {
			continue
		}
		i := indexByte(line, '=')
		if i <= 0 {
			continue
		}
		k := trim(line[:i])
		v := trim(line[i+1:])
		if j := indexByte(v, '#'); j >= 0 && (len(v) == 0 || v[0] != '"') {
			v = trim(v[:j])
		}
		if len(v) >= 2 && (v[0] == '"' && v[len(v)-1] == '"' || v[0] == '\'' && v[len(v)-1] == '\'') {
			v = v[1 : len(v)-1]
		}
		if _, has := os.LookupEnv(k); !has {
			os.Setenv(k, v)
		}
	}
}

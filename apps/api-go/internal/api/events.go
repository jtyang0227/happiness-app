package api

import (
	"encoding/json"
	"net/http"
	"sync"
	"time"
)

// 실시간 신호(SSE) — TS events/. 프로세스 안 버스, 회원당 5연결, 25초 ping, 토큰 만료 시 닫음

type streamEvent struct {
	Event string
	Data  any
}

type sub struct {
	ch    chan streamEvent
	close chan struct{}
	once  sync.Once
}

type eventBus struct {
	mu   sync.Mutex
	subs map[int64][]*sub
}

func newEventBus() *eventBus { return &eventBus{subs: map[int64][]*sub{}} }

func (b *eventBus) subscribe(id int64) (*sub, func()) {
	sb := &sub{ch: make(chan streamEvent, 32), close: make(chan struct{})}
	b.mu.Lock()
	list := append(b.subs[id], sb)
	for len(list) > 5 {
		old := list[0]
		list = list[1:]
		old.once.Do(func() { close(old.close) })
	}
	b.subs[id] = list
	b.mu.Unlock()
	return sb, func() {
		b.mu.Lock()
		defer b.mu.Unlock()
		cur := b.subs[id]
		next := cur[:0:0]
		for _, x := range cur {
			if x != sb {
				next = append(next, x)
			}
		}
		if len(next) > 0 {
			b.subs[id] = next
		} else {
			delete(b.subs, id)
		}
	}
}

// emit — 받는 사람이 없으면 아무 일 없음. 느린 구독자는 건너뜀
func (b *eventBus) emit(ids []int64, e streamEvent) {
	b.mu.Lock()
	defer b.mu.Unlock()
	for _, id := range ids {
		for _, s := range b.subs[id] {
			select {
			case s.ch <- e:
			default:
			}
		}
	}
}

func (s *Server) badge(kind string, ids ...int64) {
	s.events.emit(ids, streamEvent{"badge", obj("kind", kind)})
}

func init() {
	register(func(s *Server) {
		s.handle("GET /api/events/stream", authed, func(c *Ctx) any {
			claims, err := s.jwt.verify(c.R.Header.Get("Authorization")[7:])
			if err != nil {
				panic(errOf(ErrUnauthorized))
			}
			ttl := s.jwt.remaining(claims)
			w := c.W
			fl, _ := w.(http.Flusher)
			h := w.Header()
			h.Set("Content-Type", "text/event-stream; charset=utf-8")
			h.Set("Cache-Control", "no-cache, no-transform")
			h.Set("Connection", "keep-alive")
			h.Set("X-Accel-Buffering", "no")
			w.WriteHeader(200)
			send := func(e streamEvent) {
				d, _ := json.Marshal(e.Data)
				w.Write([]byte("event: " + e.Event + "\ndata: " + string(d) + "\n\n"))
				if fl != nil {
					fl.Flush()
				}
			}
			sb, unsub := s.events.subscribe(c.User.ID)
			defer unsub()
			w.Write([]byte("retry: 3000\n\n"))
			send(streamEvent{"ready", obj()})
			ping := time.NewTicker(25 * time.Second)
			defer ping.Stop()
			expire := time.NewTimer(ttl)
			defer expire.Stop()
			for {
				select {
				case e := <-sb.ch:
					send(e)
				case <-ping.C:
					w.Write([]byte(": ping\n\n"))
					if fl != nil {
						fl.Flush()
					}
				case <-expire.C:
					return streamed{}
				case <-sb.close:
					return streamed{}
				case <-c.R.Context().Done():
					return streamed{}
				}
			}
		})
	})
}

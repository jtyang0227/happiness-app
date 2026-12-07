package api

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// dbtx — 풀과 트랜잭션 공통
type dbtx interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// DB — 지금 요청이 쓰는 연결(트랜잭션 안이면 그 트랜잭션)
func (c *Ctx) DB() dbtx { return c.db }

// Tx — 함수 안의 c.DB()를 트랜잭션으로. panic이면 롤백
func (c *Ctx) Tx(fn func()) {
	if _, inTx := c.db.(pgx.Tx); inTx {
		fn()
		return
	}
	tx, err := c.S.db.Begin(c.ctx)
	if err != nil {
		panic(err)
	}
	prev := c.db
	c.db = tx
	done := false
	defer func() {
		c.db = prev
		if !done {
			tx.Rollback(context.Background())
		}
	}()
	fn()
	if err := tx.Commit(c.ctx); err != nil {
		panic(err)
	}
	done = true
}

// all — 여러 행을 구조체로(열 이름 = db 태그, 구조체에 남는 필드는 허용)
func all[T any](c *Ctx, sql string, args ...any) []T {
	rows, err := c.db.Query(c.ctx, sql, args...)
	if err != nil {
		panic(err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByNameLax[T])
	if err != nil {
		panic(err)
	}
	if out == nil {
		out = []T{}
	}
	return out
}

// one — 한 행(없으면 nil)
func one[T any](c *Ctx, sql string, args ...any) *T {
	rows, err := c.db.Query(c.ctx, sql, args...)
	if err != nil {
		panic(err)
	}
	v, err := pgx.CollectOneRow(rows, pgx.RowToAddrOfStructByNameLax[T])
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		panic(err)
	}
	return v
}

// val — 값 하나(없으면 0값, ok=false)
func val[T any](c *Ctx, sql string, args ...any) (T, bool) {
	var v T
	err := c.db.QueryRow(c.ctx, sql, args...).Scan(&v)
	if errors.Is(err, pgx.ErrNoRows) {
		return v, false
	}
	if err != nil {
		panic(err)
	}
	return v, true
}

// count — SELECT count(*) …
func count(c *Ctx, sql string, args ...any) int64 {
	v, _ := val[int64](c, sql, args...)
	return v
}

// col — 한 열의 값들
func col[T any](c *Ctx, sql string, args ...any) []T {
	rows, err := c.db.Query(c.ctx, sql, args...)
	if err != nil {
		panic(err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowTo[T])
	if err != nil {
		panic(err)
	}
	if out == nil {
		out = []T{}
	}
	return out
}

// exec — 바뀐 행 수
func exec(c *Ctx, sql string, args ...any) int64 {
	tag, err := c.db.Exec(c.ctx, sql, args...)
	if err != nil {
		panic(err)
	}
	return tag.RowsAffected()
}

// isUniqueViolation — 23505
func isUniqueViolation(err any) bool {
	e, isErr := err.(error)
	if !isErr {
		return false
	}
	var pe *pgconn.PgError
	return errors.As(e, &pe) && pe.Code == "23505"
}

// tryExec — 오류를 돌려준다(유니크 위반 처리 등)
func tryExec(c *Ctx, sql string, args ...any) (int64, error) {
	tag, err := c.db.Exec(c.ctx, sql, args...)
	if err != nil {
		return 0, err
	}
	return tag.RowsAffected(), nil
}

// insertID — INSERT … RETURNING id
func insertID(c *Ctx, sql string, args ...any) int64 {
	var id int64
	if err := c.db.QueryRow(c.ctx, sql, args...).Scan(&id); err != nil {
		panic(err)
	}
	return id
}

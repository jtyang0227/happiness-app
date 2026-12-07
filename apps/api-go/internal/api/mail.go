package api

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/smtp"
	"os"
	"strconv"
	"strings"
	"time"
)

// 메일 — TS MailService. MAIL_HOST 없거나 실패하면 false(요청은 막지 않음), smtp.resend.com이면 Resend HTTPS API.
// 하루 MAIL_DAILY_LIMIT(100)·한 달 MAIL_MONTHLY_LIMIT(3000) 상한.

func mailFrom() string {
	if v := os.Getenv("MAIL_FROM"); v != "" {
		return v
	}
	return "noreply@happiness.app"
}

func positiveEnv(k string, def int64) int64 {
	n, err := strconv.ParseInt(os.Getenv(k), 10, 64)
	if err != nil || n <= 0 {
		return def
	}
	return n
}

func (s *Server) sendMail(ctx context.Context, to, subject, html, tag string) bool {
	host := os.Getenv("MAIL_HOST")
	if strings.ToLower(host) == "smtp.resend.com" {
		key := os.Getenv("MAIL_PASSWORD")
		if key == "" {
			log.Printf("[%s] MAIL_PASSWORD(Resend API 키)가 없어 메일을 보내지 못했습니다.", tag)
			return false
		}
		if !s.mailQuota(ctx, tag) {
			return false
		}
		body, _ := json.Marshal(map[string]any{"from": mailFrom(), "to": []string{to}, "subject": subject, "html": html})
		c, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		req, _ := http.NewRequestWithContext(c, "POST", "https://api.resend.com/emails", bytes.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+key)
		req.Header.Set("Content-Type", "application/json")
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			log.Printf("[%s] 메일 발송 실패(Resend): %v", tag, err)
			return false
		}
		defer res.Body.Close()
		if res.StatusCode >= 300 {
			b, _ := io.ReadAll(io.LimitReader(res.Body, 300))
			log.Printf("[%s] 메일 발송 실패(Resend %d): %s", tag, res.StatusCode, b)
			return false
		}
		return true
	}
	if host == "" {
		log.Printf("[%s] 메일 서버 미설정(MAIL_HOST) — 메일을 보내지 못했습니다.", tag)
		return false
	}
	if !s.mailQuota(ctx, tag) {
		return false
	}
	if err := smtpSend(host, to, subject, html); err != nil {
		log.Printf("[%s] 메일 발송 실패: %v", tag, err)
		return false
	}
	return true
}

func (s *Server) mailQuota(ctx context.Context, tag string) bool {
	now := time.Now().UTC().Format("2006-01-02")
	day, month := positiveEnv("MAIL_DAILY_LIMIT", 100), positiveEnv("MAIL_MONTHLY_LIMIT", 3000)
	if !s.shared.allow(ctx, "mail:day:"+now, day, 25*3600) || !s.shared.allow(ctx, "mail:month:"+now[:7], month, 32*24*3600) {
		log.Printf("[%s] 메일 발송 상한(하루 %d통·한 달 %d통)에 닿아 보내지 않았습니다.", tag, day, month)
		return false
	}
	return true
}

func smtpSend(host, to, subject, html string) error {
	port := os.Getenv("MAIL_PORT")
	if port == "" {
		port = "587"
	}
	addr := net.JoinHostPort(host, port)
	msg := fmt.Sprintf("From: %s\r\nTo: %s\r\nSubject: =?UTF-8?B?%s?=\r\nMIME-Version: 1.0\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n%s",
		mailFrom(), to, b64(subject), html)
	var conn net.Conn
	var err error
	d := &net.Dialer{Timeout: 10 * time.Second}
	if port == "465" {
		conn, err = tls.DialWithDialer(d, "tcp", addr, &tls.Config{ServerName: host})
	} else {
		conn, err = d.Dial("tcp", addr)
	}
	if err != nil {
		return err
	}
	conn.SetDeadline(time.Now().Add(20 * time.Second))
	c, err := smtp.NewClient(conn, host)
	if err != nil {
		return err
	}
	defer c.Close()
	if port != "465" {
		if err := c.StartTLS(&tls.Config{ServerName: host}); err != nil {
			return err
		}
	}
	if u := os.Getenv("MAIL_USERNAME"); u != "" {
		if err := c.Auth(smtp.PlainAuth("", u, os.Getenv("MAIL_PASSWORD"), host)); err != nil {
			return err
		}
	}
	if err := c.Mail(mailFrom()); err != nil {
		return err
	}
	if err := c.Rcpt(to); err != nil {
		return err
	}
	w, err := c.Data()
	if err != nil {
		return err
	}
	if _, err := w.Write([]byte(msg)); err != nil {
		return err
	}
	if err := w.Close(); err != nil {
		return err
	}
	return c.Quit()
}

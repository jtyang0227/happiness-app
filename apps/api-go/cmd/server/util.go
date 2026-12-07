package main

import "strings"

func splitLines(s string) []string { return strings.Split(strings.ReplaceAll(s, "\r", ""), "\n") }
func indexByte(s string, b byte) int { return strings.IndexByte(s, b) }
func trim(s string) string          { return strings.TrimSpace(s) }

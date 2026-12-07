package api

// 이미지 처리(TS sharp 대신 Go 표준 + x/image) — 매직 바이트, EXIF 방향, 상자 안 맞춤, 색 분석

import (
	"bytes"
	"encoding/binary"
	"fmt"
	"image"
	"image/color"
	"image/color/palette"
	stddraw "image/draw"
	"image/gif"
	"image/jpeg"
	"image/png"
	"math"
	"strings"

	"golang.org/x/image/draw"
	_ "golang.org/x/image/webp"
)

// detectImageType — Spring ImageSignature: JPEG·PNG·GIF·WebP, 그 밖은 ""
func detectImageType(b []byte) string {
	switch {
	case len(b) >= 3 && b[0] == 0xff && b[1] == 0xd8 && b[2] == 0xff:
		return "image/jpeg"
	case len(b) >= 8 && bytes.Equal(b[:8], []byte{0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a}):
		return "image/png"
	case len(b) >= 6 && (string(b[:6]) == "GIF87a" || string(b[:6]) == "GIF89a"):
		return "image/gif"
	case len(b) >= 12 && string(b[:4]) == "RIFF" && string(b[8:12]) == "WEBP":
		return "image/webp"
	}
	return ""
}

func imageExtension(ct string) string {
	switch ct {
	case "image/png":
		return "png"
	case "image/gif":
		return "gif"
	case "image/webp":
		return "webp"
	}
	return "jpg"
}

// jpegOrientation — EXIF Orientation(1~8), 없으면 1
func jpegOrientation(b []byte) int {
	if len(b) < 4 || b[0] != 0xff || b[1] != 0xd8 {
		return 1
	}
	i := 2
	for i+4 <= len(b) {
		if b[i] != 0xff {
			return 1
		}
		marker := b[i+1]
		if marker == 0xda || marker == 0xd9 {
			return 1
		}
		size := int(binary.BigEndian.Uint16(b[i+2:]))
		if size < 2 || i+2+size > len(b) {
			return 1
		}
		seg := b[i+4 : i+2+size]
		if marker == 0xe1 && len(seg) >= 14 && string(seg[:6]) == "Exif\x00\x00" {
			t := seg[6:]
			var bo binary.ByteOrder
			switch string(t[:2]) {
			case "II":
				bo = binary.LittleEndian
			case "MM":
				bo = binary.BigEndian
			default:
				return 1
			}
			off := int(bo.Uint32(t[4:8]))
			if off+2 > len(t) {
				return 1
			}
			n := int(bo.Uint16(t[off:]))
			for k := 0; k < n; k++ {
				e := off + 2 + k*12
				if e+12 > len(t) {
					return 1
				}
				if bo.Uint16(t[e:]) == 0x0112 {
					v := int(bo.Uint16(t[e+8:]))
					if v >= 1 && v <= 8 {
						return v
					}
					return 1
				}
			}
			return 1
		}
		i += 2 + size
	}
	return 1
}

// orient — EXIF 방향대로 돌린다(sharp .rotate())
func orient(src image.Image, o int) image.Image {
	if o <= 1 || o > 8 {
		return src
	}
	b := src.Bounds()
	w, h := b.Dx(), b.Dy()
	swap := o >= 5
	dw, dh := w, h
	if swap {
		dw, dh = h, w
	}
	dst := image.NewRGBA(image.Rect(0, 0, dw, dh))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			var nx, ny int
			switch o {
			case 2:
				nx, ny = w-1-x, y
			case 3:
				nx, ny = w-1-x, h-1-y
			case 4:
				nx, ny = x, h-1-y
			case 5:
				nx, ny = y, x
			case 6:
				nx, ny = h-1-y, x
			case 7:
				nx, ny = h-1-y, w-1-x
			case 8:
				nx, ny = y, w-1-x
			}
			dst.Set(nx, ny, src.At(b.Min.X+x, b.Min.Y+y))
		}
	}
	return dst
}

func decodeImage(b []byte) (image.Image, error) {
	img, _, err := image.Decode(bytes.NewReader(b)) // GIF는 첫 프레임
	return img, err
}

// fitInside — 상자(box×box) 안에 비율 유지. enlarge=false면 작은 사진은 그대로
func fitInside(src image.Image, box int, enlarge bool) image.Image {
	b := src.Bounds()
	w, h := b.Dx(), b.Dy()
	if w == 0 || h == 0 {
		return src
	}
	if !enlarge && w <= box && h <= box {
		return src
	}
	scale := math.Min(float64(box)/float64(w), float64(box)/float64(h))
	nw, nh := max(1, int(math.Round(float64(w)*scale))), max(1, int(math.Round(float64(h)*scale)))
	dst := image.NewRGBA(image.Rect(0, 0, nw, nh))
	draw.CatmullRom.Scale(dst, dst.Bounds(), src, b, draw.Src, nil)
	return dst
}

// flatten — 투명한 곳을 배경색으로
func flatten(src image.Image, bg color.Color) image.Image {
	b := src.Bounds()
	dst := image.NewRGBA(image.Rect(0, 0, b.Dx(), b.Dy()))
	stddraw.Draw(dst, dst.Bounds(), &image.Uniform{bg}, image.Point{}, stddraw.Src)
	stddraw.Draw(dst, dst.Bounds(), src, b.Min, stddraw.Over)
	return dst
}

func encodeJPEG(img image.Image, q int) []byte {
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: q}); err != nil {
		panic(err)
	}
	return buf.Bytes()
}

func encodePNG(img image.Image) []byte {
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		panic(err)
	}
	return buf.Bytes()
}

func encodeGIF(img image.Image) []byte {
	var buf bytes.Buffer
	b := img.Bounds()
	pal := image.NewPaletted(image.Rect(0, 0, b.Dx(), b.Dy()), palette.Plan9)
	draw.FloydSteinberg.Draw(pal, pal.Bounds(), img, b.Min)
	if err := gif.Encode(&buf, pal, nil); err != nil {
		panic(err)
	}
	return buf.Bytes()
}

// ── 색 분석(Spring ColorAnalysisUtil + 2026-12-04 결 다듬기) ──

type colorResult struct{ DominantColor, ColorMood, ColorPalette string }

func analyzeColors(img image.Image) colorResult {
	b := img.Bounds()
	width, height := b.Dx(), b.Dy()
	total := width * height
	if total == 0 {
		return colorFallback()
	}
	counts := make([]int, 4096)
	moodWeight := map[string]float64{}
	moodOrder := []string{}
	bucketMood := map[int]string{}
	step := max(1, total/2000)
	cx, cy := float64(width-1)/2, float64(height-1)/2
	for i := 0; i < total; i += step {
		x, y := i%width, i/width
		r16, g16, b16, a16 := img.At(b.Min.X+x, b.Min.Y+y).RGBA()
		// 미리 곱한 알파 → 직선 값(raw RGBA와 같게)
		a := int(a16 >> 8)
		if a < 128 {
			continue
		}
		r, g, bl := unpremul(r16, a16), unpremul(g16, a16), unpremul(b16, a16)
		bucket := ((r >> 4) << 8) | ((g >> 4) << 4) | (bl >> 4)
		counts[bucket]++
		mood, has := bucketMood[bucket]
		if !has {
			mood = classifyMood(((bucket>>8)&0xf)*17, ((bucket>>4)&0xf)*17, (bucket&0xf)*17)
			bucketMood[bucket] = mood
		}
		if _, seen := moodWeight[mood]; !seen {
			moodOrder = append(moodOrder, mood)
		}
		moodWeight[mood] += centerWeight(float64(x), float64(y), cx, cy)
	}
	buckets := []int{}
	for i := 0; i < 4096; i++ {
		if counts[i] > 0 {
			buckets = append(buckets, i)
		}
	}
	// 안정 정렬 — 동점은 버킷 번호순
	for i := 1; i < len(buckets); i++ {
		for j := i; j > 0 && counts[buckets[j]] > counts[buckets[j-1]]; j-- {
			buckets[j], buckets[j-1] = buckets[j-1], buckets[j]
		}
	}
	if len(buckets) == 0 {
		return colorFallback()
	}
	if len(buckets) > 5 {
		buckets = buckets[:5]
	}
	hexes := []string{}
	for _, bk := range buckets {
		hexes = append(hexes, fmt.Sprintf("#%02X%02X%02X", ((bk>>8)&0xf)*17, ((bk>>4)&0xf)*17, (bk&0xf)*17))
	}
	b0 := buckets[0]
	mood := pickMood(moodWeight, moodOrder)
	if mood == "" {
		mood = classifyMood(((b0>>8)&0xf)*17, ((b0>>4)&0xf)*17, (b0&0xf)*17)
	}
	return colorResult{hexes[0], mood, `["` + strings.Join(hexes, `","`) + `"]`}
}

func unpremul(v, a uint32) int {
	if a == 0 {
		return 0
	}
	return int((v*0xffff/a)>>8) & 0xff
}

func colorFallback() colorResult { return colorResult{"#808080", "MUTED", `["#808080"]`} }

func centerWeight(x, y, cx, cy float64) float64 {
	dx, dy := 0.0, 0.0
	if cx > 0 {
		dx = (x - cx) / cx
	}
	if cy > 0 {
		dy = (y - cy) / cy
	}
	return 1 + 4*(1-math.Min(1, dx*dx+dy*dy))
}

func pickMood(w map[string]float64, order []string) string {
	total, colorTotal := 0.0, 0.0
	for _, m := range order {
		total += w[m]
		if m != "DRAMATIC" && m != "CLEAN" {
			colorTotal += w[m]
		}
	}
	if total <= 0 {
		return ""
	}
	skipTone := colorTotal/total >= 0.3
	best, bestW := "", -1.0
	for _, m := range order {
		if skipTone && (m == "DRAMATIC" || m == "CLEAN") {
			continue
		}
		if w[m] > bestW {
			best, bestW = m, w[m]
		}
	}
	return best
}

func classifyMood(r, g, b int) string {
	hue, sat, lit := rgbToHsl(r, g, b)
	switch {
	case lit < 0.15:
		return "DRAMATIC"
	case lit > 0.88:
		return "CLEAN"
	case sat < 0.12:
		return "MONOCHROME"
	case sat < 0.32:
		return "MUTED"
	case sat > 0.75:
		return "VIBRANT"
	case hue < 30 || hue >= 330:
		return "WARM"
	case hue < 70:
		return "ENERGETIC"
	case hue < 160:
		return "NATURAL"
	case hue < 220:
		return "COOL"
	case hue < 270:
		return "SERENE"
	}
	return "ROMANTIC"
}

// rgbToHsl — Java float 연산과 같게 float32
func rgbToHsl(r, g, b int) (float32, float32, float32) {
	rf, gf, bf := float32(r)/255, float32(g)/255, float32(b)/255
	mx := max(rf, gf, bf)
	mn := min(rf, gf, bf)
	delta := mx - mn
	l := (mx + mn) / 2
	var s float32
	if delta >= 0.001 {
		s = delta / (1 - float32(math.Abs(float64(2*l-1))))
	}
	var h float32
	if delta > 0.001 {
		switch mx {
		case rf:
			h = float32(60 * math.Mod(float64((gf-bf)/delta), 6))
		case gf:
			h = 60 * ((bf-rf)/delta + 2)
		default:
			h = 60 * ((rf-gf)/delta + 4)
		}
		if h < 0 {
			h += 360
		}
	}
	return h, s, l
}

// ── 업로드 준비 ──

var photoSizes = []int{1024, 512, 256, 128}

type variantPrep struct {
	Variants    map[int][]byte
	Ext, CT     string
	colorResult
}

type inputErr struct{ msg string }

func (e *inputErr) Error() string { return e.msg }

// prepareVariants — Spring ImageVariantUtil(4단계, 작은 사진은 키움). png→png, gif→gif, 그 외 jpg q75
func prepareVariants(data []byte, mimetype string) variantPrep {
	if len(data) == 0 {
		panic(&inputErr{"파일이 비어있습니다."})
	}
	if len(data) > 20*1024*1024 {
		panic(&inputErr{"파일 크기가 20MB를 초과합니다."})
	}
	switch mimetype {
	case "image/jpeg", "image/png", "image/webp", "image/gif":
	default:
		panic(&inputErr{"지원하지 않는 이미지 형식입니다. (JPEG, PNG, WebP, GIF 허용)"})
	}
	img, err := decodeImage(data)
	if err != nil {
		panic(&inputErr{"이미지를 읽을 수 없습니다."})
	}
	format := "jpg"
	if mimetype == "image/png" {
		format = "png"
	} else if mimetype == "image/gif" {
		format = "gif"
	}
	p := variantPrep{Variants: map[int][]byte{}, Ext: format, CT: "image/jpeg"}
	if format != "jpg" {
		p.CT = "image/" + format
	}
	for _, s := range photoSizes {
		v := fitInside(img, s, true)
		switch format {
		case "png":
			p.Variants[s] = encodePNG(v)
		case "gif":
			p.Variants[s] = encodeGIF(v)
		default:
			p.Variants[s] = encodeJPEG(flatten(v, color.Black), 75)
		}
		if s == 256 {
			p.colorResult = analyzeColors(v)
		}
	}
	return p
}

type quickPrep struct {
	Main, Thumb   []byte
	Ext, CT       string
	Width, Height int
	colorResult
}

// prepareQuick — 쉬운 등록: EXIF 방향 → 본 2048·썸네일 512(키우지 않음), PNG는 PNG, 나머지 흰 배경 JPEG
func prepareQuick(data []byte) quickPrep {
	if len(data) == 0 {
		panic(statusErr(400, "파일이 비어있습니다."))
	}
	if len(data) > 20*1024*1024 {
		panic(statusErr(400, "파일 크기는 20MB를 초과할 수 없습니다."))
	}
	t := detectImageType(data)
	if t == "" {
		panic(statusErr(400, "이미지 파일이 아닙니다. (JPEG, PNG, WebP, GIF만 허용)"))
	}
	img, err := decodeImage(data)
	if err != nil {
		panic(statusErr(400, "이미지를 읽을 수 없습니다."))
	}
	if t == "image/jpeg" {
		img = orient(img, jpegOrientation(data))
	}
	isPNG := t == "image/png"
	main := fitInside(img, 2048, false)
	thumb := fitInside(img, 512, false)
	q := quickPrep{Width: main.Bounds().Dx(), Height: main.Bounds().Dy(), colorResult: analyzeColors(fitInside(img, 256, true))}
	if isPNG {
		q.Main, q.Thumb, q.Ext, q.CT = encodePNG(main), encodePNG(thumb), "png", "image/png"
	} else {
		q.Main, q.Thumb, q.Ext, q.CT = encodeJPEG(flatten(main, color.White), 85), encodeJPEG(flatten(thumb, color.White), 82), "jpg", "image/jpeg"
	}
	return q
}

// shrinkUpload — Spring UploadImageShrinker: JPEG·PNG만 긴 변 2048·JPEG q85, 커지면 원본
func shrinkUpload(orig []byte, ct, ext string) ([]byte, string) {
	if ct != "image/jpeg" && ct != "image/png" {
		return orig, ext
	}
	cfg, _, err := image.DecodeConfig(bytes.NewReader(orig))
	if err != nil || cfg.Width == 0 || cfg.Height == 0 {
		return orig, ext
	}
	tooBig := max(cfg.Width, cfg.Height) > 2048
	isJPEG := ct == "image/jpeg"
	if !tooBig && !isJPEG {
		return orig, ext
	}
	img, err := decodeImage(orig)
	if err != nil {
		return orig, ext
	}
	if isJPEG {
		img = orient(img, jpegOrientation(orig))
	}
	if tooBig {
		img = fitInside(img, 2048, false)
	}
	var out []byte
	if isJPEG {
		out = encodeJPEG(img, 85)
	} else {
		out = encodePNG(img)
	}
	if len(out) >= len(orig) {
		return orig, ext
	}
	if isJPEG {
		return out, "jpg"
	}
	return out, "png"
}

var quickRatios = []string{"16:9", "3:2", "4:3", "1:1", "3:4", "2:3", "9:16"}

func nearestRatio(w, h int) string {
	if w <= 0 || h <= 0 {
		return "1:1"
	}
	target := math.Log(float64(w) / float64(h))
	best, bestDiff := "1:1", math.Inf(1)
	for _, r := range quickRatios {
		var a, b float64
		fmt.Sscanf(r, "%f:%f", &a, &b)
		if d := math.Abs(math.Log(a/b) - target); d < bestDiff-1e-9 {
			best, bestDiff = r, d
		}
	}
	return best
}

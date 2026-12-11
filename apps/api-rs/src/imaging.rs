//! 업로드 사진 처리 — TS(sharp)의 storage.service.ts shrinkUpload, photo/quick-upload.ts prepareQuick,
//! photo/image-variants.ts prepareVariants와 같은 결과(크기·형식·품질·색 분석)를 낸다.
//!
//! 보안: 사진 내용을 해석하는 부분(JPEG·PNG·GIF·WebP 디코더, ICC 프로필)은 unsafe 없는 순수 Rust 라이브러리만 쓴다
//! (jpeg-decoder platform_independent, png, gif, image-webp, moxcms — 모두 forbid(unsafe_code)).
//! 형식은 선언한 MIME이 아니라 매직 바이트로 정하고, 이 네 형식 말고는(TIFF·SVG·AVIF 등 sharp가 읽는 형식 포함) 해석하지 않는다.
//! 압축 폭탄 대비: 픽셀 수(sharp 기본값과 같은 268,402,689)와 해석 메모리(IMAGE_MAX_DECODE_MB, 기본 160MB) 상한.
//! JPEG는 줄일 크기를 알면 DCT 단계에서 1/2·1/4·1/8로 미리 줄여 읽는다(sharp shrink-on-load와 같은 생각 — 메모리·시간 절약).

use std::io::Cursor;
use std::sync::OnceLock;

use fast_image_resize::images::{Image, ImageRef};
use fast_image_resize::{FilterType, PixelType, ResizeAlg, ResizeOptions, Resizer};
use image::{DynamicImage, ImageDecoder, ImageEncoder, ImageFormat};

use crate::color::{self, ColorResult};

pub const MAX_UPLOAD_BYTES: usize = 20 * 1024 * 1024;
/// TS common/image-limits.ts MAX_INPUT_PIXELS — 작은 파일이 수억 화소로 풀리는 디코딩 폭탄을 막는 입력 화소 상한
pub const MAX_INPUT_PIXELS: u64 = 120_000_000;
/// 상한을 넘었을 때의 오류(sharp와 같은 글) — 쉬운 등록은 이 오류만 이유를 알려 준다
pub const PIXEL_LIMIT_ERR: &str = "Input image exceeds pixel limit";

fn max_decode_bytes() -> usize {
    static V: OnceLock<usize> = OnceLock::new();
    *V.get_or_init(|| {
        std::env::var("IMAGE_MAX_DECODE_MB").ok().and_then(|v| v.trim().parse::<usize>().ok()).filter(|n| *n > 0).unwrap_or(160) * 1024 * 1024
    })
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Kind {
    Jpeg,
    Png,
    Gif,
    Webp,
}

impl Kind {
    pub fn mime(self) -> &'static str {
        match self {
            Kind::Jpeg => "image/jpeg",
            Kind::Png => "image/png",
            Kind::Gif => "image/gif",
            Kind::Webp => "image/webp",
        }
    }

    /// TS imageExtension
    pub fn ext(self) -> &'static str {
        match self {
            Kind::Jpeg => "jpg",
            Kind::Png => "png",
            Kind::Gif => "gif",
            Kind::Webp => "webp",
        }
    }
}

/// TS detectImageType (Spring ImageSignature) — 매직 바이트로 JPEG·PNG·GIF·WebP 판별
pub fn detect(b: &[u8]) -> Option<Kind> {
    if b.starts_with(&[0xff, 0xd8, 0xff]) {
        Some(Kind::Jpeg)
    } else if b.starts_with(&[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) {
        Some(Kind::Png)
    } else if b.len() >= 6 && (b.starts_with(b"GIF87a") || b.starts_with(b"GIF89a")) {
        Some(Kind::Gif)
    } else if b.len() >= 12 && &b[0..4] == b"RIFF" && &b[8..12] == b"WEBP" {
        Some(Kind::Webp)
    } else {
        None
    }
}

pub fn allowed_mime(m: &str) -> bool {
    matches!(m, "image/jpeg" | "image/png" | "image/webp" | "image/gif")
}

/// 8비트 RGB 또는 RGBA, 행 우선
#[derive(Clone)]
pub struct Pixels {
    pub w: u32,
    pub h: u32,
    pub alpha: bool,
    pub data: Vec<u8>,
}

impl Pixels {
    fn channels(&self) -> usize {
        if self.alpha { 4 } else { 3 }
    }

    fn rgba(&self) -> Vec<u8> {
        if self.alpha {
            return self.data.clone();
        }
        let mut out = Vec::with_capacity(self.data.len() / 3 * 4);
        for px in self.data.chunks_exact(3) {
            out.extend_from_slice(&[px[0], px[1], px[2], 255]);
        }
        out
    }
}

/// 해석 결과 — 픽셀(JPEG는 미리 줄였을 수 있다)과, 방향을 적용한 원본 크기(목표 크기 계산은 원본 기준 — sharp와 같은 값)
pub struct Decoded {
    pub pix: Pixels,
    pub full_w: u32,
    pub full_h: u32,
    icc: Option<Vec<u8>>,
}

/// sharp fit:'inside' — 긴 변을 상자에 맞추고 짧은 변은 반올림(최소 1). enlarge=false면 상자보다 작은 사진은 그대로
pub fn fit_inside(w: u32, h: u32, size: u32, enlarge: bool) -> (u32, u32) {
    if !enlarge && w <= size && h <= size {
        return (w, h);
    }
    let short = |a: u32, b: u32| ((a as f64 * size as f64 / b as f64).round() as u32).max(1);
    if w >= h { (size, short(h, w)) } else { (short(w, h), size) }
}

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

fn check_pixels(w: u32, h: u32) -> Result<(), String> {
    if w == 0 || h == 0 {
        return Err(format!("이미지 크기 0: {w}x{h}"));
    }
    if w as u64 * h as u64 > MAX_INPUT_PIXELS {
        return Err(PIXEL_LIMIT_ERR.into());
    }
    Ok(())
}

/// 헤더만 읽은 크기(방향 적용 전 — sharp metadata()와 같음). 화소 상한은 보지 않는다(머리만 읽어 싸다)
pub fn header_size(buf: &[u8], kind: Kind) -> Result<(u32, u32), String> {
    let fmt = match kind {
        Kind::Jpeg => {
            let mut d = jpeg_decoder::Decoder::new(Cursor::new(buf));
            d.read_info().map_err(err)?;
            let info = d.info().ok_or("JPEG 정보 없음")?;
            return Ok((info.width as u32, info.height as u32));
        }
        Kind::Png => ImageFormat::Png,
        Kind::Gif => ImageFormat::Gif,
        Kind::Webp => ImageFormat::WebP,
    };
    let mut r = image::ImageReader::with_format(Cursor::new(buf), fmt);
    r.no_limits();
    r.into_dimensions().map_err(err)
}

/// TS StorageService.uploadImage — 머리 크기가 상한을 넘으면 저장하지 않는다(머리를 못 읽으면 검사하지 않음)
pub fn too_many_pixels(buf: &[u8], kind: Kind) -> bool {
    header_size(buf, kind).is_ok_and(|(w, h)| w as u64 * h as u64 > MAX_INPUT_PIXELS)
}

fn other_decoder(buf: &[u8], kind: Kind) -> Result<impl ImageDecoder + '_, String> {
    let fmt = match kind {
        Kind::Png => ImageFormat::Png,
        Kind::Gif => ImageFormat::Gif,
        Kind::Webp => ImageFormat::WebP,
        Kind::Jpeg => return Err("JPEG는 jpeg-decoder로".into()),
    };
    let mut r = image::ImageReader::with_format(Cursor::new(buf), fmt);
    let mut limits = image::Limits::default();
    limits.max_alloc = Some(max_decode_bytes() as u64);
    r.limits(limits);
    r.into_decoder().map_err(err)
}

/// 해석 + EXIF 방향 적용. target = 이 상자로 줄일 예정(JPEG만 미리 줄여 읽는다)
pub fn decode(buf: &[u8], kind: Kind, target: Option<(u32, bool)>) -> Result<Decoded, String> {
    let (pix, raw_w, raw_h, orientation, icc) = match kind {
        Kind::Jpeg => decode_jpeg(buf, target)?,
        _ => {
            let mut dec = other_decoder(buf, kind)?;
            let (w, h) = dec.dimensions();
            check_pixels(w, h)?;
            if dec.total_bytes() > max_decode_bytes() as u64 {
                return Err("해석 메모리 상한 초과".into());
            }
            let orientation = dec.orientation().map(|o| o.to_exif()).unwrap_or(1);
            let icc = dec.icc_profile().ok().flatten();
            let img = DynamicImage::from_decoder(dec).map_err(err)?;
            let alpha = img.color().has_alpha();
            let data = if alpha { img.into_rgba8().into_raw() } else { img.into_rgb8().into_raw() };
            (Pixels { w, h, alpha, data }, w, h, orientation, icc)
        }
    };
    let pix = orient(pix, orientation);
    let (full_w, full_h) = if (5..=8).contains(&orientation) { (raw_h, raw_w) } else { (raw_w, raw_h) };
    Ok(Decoded { pix, full_w, full_h, icc })
}

type Raw = (Pixels, u32, u32, u8, Option<Vec<u8>>);

fn decode_jpeg(buf: &[u8], target: Option<(u32, bool)>) -> Result<Raw, String> {
    let mut d = jpeg_decoder::Decoder::new(Cursor::new(buf));
    d.read_info().map_err(err)?;
    let info = d.info().ok_or("JPEG 정보 없음")?;
    let (w, h) = (info.width as u32, info.height as u32);
    check_pixels(w, h)?;
    let comps = match info.pixel_format {
        jpeg_decoder::PixelFormat::L8 => 1u64,
        jpeg_decoder::PixelFormat::RGB24 => 3,
        jpeg_decoder::PixelFormat::CMYK32 => 4,
        jpeg_decoder::PixelFormat::L16 => return Err("8비트가 아닌 JPEG".into()),
    };
    // 프로그레시브 JPEG는 원본 크기의 DCT 계수(성분당 픽셀마다 2바이트)를 모두 들고 있어야 한다 — 미리 막는다
    if info.coding_process == jpeg_decoder::CodingProcess::DctProgressive && w as u64 * h as u64 * comps * 2 > max_decode_bytes() as u64 {
        return Err("해석 메모리 상한 초과".into());
    }
    if let Some((size, enlarge)) = target {
        let (tw, th) = fit_inside(w, h, size, enlarge);
        if tw < w && th < h {
            d.scale(tw as u16, th as u16).map_err(err)?;
        }
    }
    d.set_max_decoding_buffer_size(max_decode_bytes());
    let raw = d.decode().map_err(err)?;
    let out = d.info().ok_or("JPEG 정보 없음")?;
    let (ow, oh) = (out.width as u32, out.height as u32);
    let n = ow as usize * oh as usize;
    if raw.len() != n * comps as usize {
        return Err("8비트가 아닌 JPEG".into());
    }
    let data = match comps {
        1 => raw.iter().flat_map(|&v| [v, v, v]).collect(),
        3 => raw,
        _ => cmyk_to_rgb(&raw, d.icc_profile().as_deref()),
    };
    let orientation = d.exif_data().and_then(image::metadata::Orientation::from_exif_chunk).map(|o| o.to_exif()).unwrap_or(1);
    // 회색 프로필은 쓰지 않는다(RGB 프로필만 뒤에서 sRGB로 바꾼다, CMYK 프로필은 위에서 이미 썼다)
    let icc = if comps == 3 { d.icc_profile() } else { None };
    Ok((Pixels { w: ow, h: oh, alpha: false, data }, w, h, orientation, icc))
}

/// CMYK → RGB. jpeg-decoder는 잉크 양(0 = 잉크 없음)으로 준다.
/// 파일에 CMYK 프로필이 있으면 그 프로필로 sRGB로 바꾸고(sharp와 같은 방식 — 인쇄용 파일은 대개 프로필이 있다),
/// 없으면 단순 변환한다(sharp는 내장 CMYK 프로필을 쓰므로 색이 조금 다르다).
fn cmyk_to_rgb(raw: &[u8], icc: Option<&[u8]>) -> Vec<u8> {
    let srgb = moxcms::ColorProfile::new_srgb();
    let transform = icc
        .and_then(|b| moxcms::ColorProfile::new_from_slice(b).ok())
        .filter(|p| p.color_space == moxcms::DataColorSpace::Cmyk)
        .and_then(|p| p.create_transform_8bit(moxcms::Layout::Rgba, &srgb, moxcms::Layout::Rgb, moxcms::TransformOptions::default()).ok());
    if let Some(t) = transform {
        let mut out = vec![0u8; raw.len() / 4 * 3];
        if t.transform(raw, &mut out).is_ok() {
            return out;
        }
    }
    raw.chunks_exact(4)
        .flat_map(|p| {
            let k = 255 - p[3] as u32;
            [p[0], p[1], p[2]].map(|c| (((255 - c as u32) * k + 127) / 255) as u8)
        })
        .collect()
}

/// EXIF 방향(1~8)대로 픽셀을 돌린다 — sharp rotate()
fn orient(p: Pixels, o: u8) -> Pixels {
    if !(2..=8).contains(&o) {
        return p;
    }
    let (w, h, c) = (p.w as usize, p.h as usize, p.channels());
    let swap = o >= 5;
    let (dw, dh) = if swap { (h, w) } else { (w, h) };
    let mut out = vec![0u8; p.data.len()];
    for dy in 0..dh {
        for dx in 0..dw {
            let (sx, sy) = match o {
                2 => (w - 1 - dx, dy),
                3 => (w - 1 - dx, h - 1 - dy),
                4 => (dx, h - 1 - dy),
                5 => (dy, dx),
                6 => (dy, h - 1 - dx),
                7 => (w - 1 - dy, h - 1 - dx),
                _ => (w - 1 - dy, dx),
            };
            let s = (sy * w + sx) * c;
            let d = (dy * dw + dx) * c;
            out[d..d + c].copy_from_slice(&p.data[s..s + c]);
        }
    }
    Pixels { w: dw as u32, h: dh as u32, alpha: p.alpha, data: out }
}

/// 임베디드 ICC(RGB) → sRGB. 읽을 수 없는 프로필이면 그대로 둔다(sharp도 실패하면 변환 없이 진행)
fn to_srgb(p: &mut Pixels, icc: Option<&[u8]>) {
    let Some(icc) = icc else { return };
    let Ok(src) = moxcms::ColorProfile::new_from_slice(icc) else { return };
    if src.color_space != moxcms::DataColorSpace::Rgb {
        return;
    }
    let layout = if p.alpha { moxcms::Layout::Rgba } else { moxcms::Layout::Rgb };
    let Ok(t) = src.create_transform_8bit(layout, &moxcms::ColorProfile::new_srgb(), layout, moxcms::TransformOptions::default()) else {
        return;
    };
    let mut out = vec![0u8; p.data.len()];
    if t.transform(&p.data, &mut out).is_ok() {
        p.data = out;
    }
}

/// Lanczos3 (sharp 기본 커널), 알파는 곱한 뒤 줄인다
pub fn resize(p: &Pixels, tw: u32, th: u32) -> Result<Pixels, String> {
    if tw == p.w && th == p.h {
        return Ok(p.clone());
    }
    let pt = if p.alpha { PixelType::U8x4 } else { PixelType::U8x3 };
    let src = ImageRef::new(p.w, p.h, &p.data, pt).map_err(err)?;
    let mut dst = Image::new(tw, th, pt);
    Resizer::new()
        .resize(&src, &mut dst, &ResizeOptions::new().resize_alg(ResizeAlg::Convolution(FilterType::Lanczos3)))
        .map_err(err)?;
    Ok(Pixels { w: tw, h: th, alpha: p.alpha, data: dst.into_vec() })
}

/// sharp flatten({background}) — 투명한 부분을 배경색(회색조 값)과 섞는다
fn flatten(p: &Pixels, bg: u8) -> Vec<u8> {
    if !p.alpha {
        return p.data.clone();
    }
    let bg = bg as u32;
    p.data
        .chunks_exact(4)
        .flat_map(|px| {
            let a = px[3] as u32;
            [px[0], px[1], px[2]].map(|c| ((c as u32 * a + bg * (255 - a) + 127) / 255) as u8)
        })
        .collect()
}

/// JPEG(4:2:0, 허프만 최적화 — sharp 기본값과 같음). 알파가 있으면 bg로 평평하게
pub fn encode_jpeg(p: &Pixels, quality: u8, bg: u8) -> Result<Vec<u8>, String> {
    let (w, h) = (u16::try_from(p.w).map_err(err)?, u16::try_from(p.h).map_err(err)?);
    let rgb = flatten(p, bg);
    let mut out = Vec::new();
    let mut enc = jpeg_encoder::Encoder::new(&mut out, quality);
    enc.set_optimized_huffman_tables(true);
    enc.encode(&rgb, w, h, jpeg_encoder::ColorType::Rgb).map_err(err)?;
    Ok(out)
}

pub fn encode_png(p: &Pixels) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    let ct = if p.alpha { image::ExtendedColorType::Rgba8 } else { image::ExtendedColorType::Rgb8 };
    image::codecs::png::PngEncoder::new(&mut out).write_image(&p.data, p.w, p.h, ct).map_err(err)?;
    Ok(out)
}

/// GIF 첫 프레임(256색으로 줄임)
pub fn encode_gif(p: &Pixels) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    {
        let mut enc = image::codecs::gif::GifEncoder::new_with_speed(&mut out, 10);
        enc.encode(&p.rgba(), p.w, p.h, image::ExtendedColorType::Rgba8).map_err(err)?;
    }
    Ok(out)
}

fn analyze(p: &Pixels) -> ColorResult {
    color::analyze(&p.rgba(), p.w as usize, p.h as usize)
}

/// TS shrinkUpload (Spring UploadImageShrinker) — JPEG·PNG만 긴 변 2048 안으로·JPEG 품질 85로 다시 저장.
/// None = 원본을 그대로 올린다(PNG가 기준 안, 결과가 원본보다 크거나 같음, 읽을 수 없음). GIF·WebP는 손대지 않는다.
pub fn shrink_upload(orig: &[u8], kind: Kind) -> Option<Vec<u8>> {
    const MAX_EDGE: u32 = 2048;
    if kind != Kind::Jpeg && kind != Kind::Png {
        return None;
    }
    let (w, h) = header_size(orig, kind).ok()?;
    let too_big = w.max(h) > MAX_EDGE;
    if !too_big && kind == Kind::Png {
        return None;
    }
    let d = decode(orig, kind, too_big.then_some((MAX_EDGE, false))).ok()?;
    let (tw, th) = if too_big { fit_inside(d.full_w, d.full_h, MAX_EDGE, false) } else { (d.pix.w, d.pix.h) };
    let mut out = resize(&d.pix, tw, th).ok()?;
    to_srgb(&mut out, d.icc.as_deref());
    let bytes = if kind == Kind::Jpeg { encode_jpeg(&out, 85, 0) } else { encode_png(&out) }.ok()?;
    (bytes.len() < orig.len()).then_some(bytes)
}

/// TS 예매 공지 읽기 — `sharp(buf, { animated: false, limitInputPixels }).rotate().resize(2048, 2048, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 85 })`.
/// 모델에 보내기 전 다시 인코딩해 EXIF(위치 등)를 뺀다. GIF는 첫 프레임, 투명한 부분은 검은 배경(sharp jpeg 기본).
pub fn notice_jpeg(buf: &[u8], kind: Kind) -> Result<Vec<u8>, String> {
    let d = decode(buf, kind, Some((2048, false)))?;
    let (w, h) = fit_inside(d.full_w, d.full_h, 2048, false);
    let mut out = resize(&d.pix, w, h)?;
    to_srgb(&mut out, d.icc.as_deref());
    encode_jpeg(&out, 85, 0)
}

pub struct Quick {
    pub main: Vec<u8>,
    pub thumb: Vec<u8>,
    pub png: bool,
    pub width: u32,
    pub height: u32,
    pub color: ColorResult,
}

/// TS QuickUploadError — 상태와 사유
pub struct QuickError(pub u16, pub &'static str);

/// TS prepareQuick — 본 이미지(긴 변 2048, 키우지 않음)·썸네일(512)·색 분석(256, 작은 사진은 키움).
/// PNG는 투명도를 지키려 PNG로, 나머지(JPEG·WebP·GIF 첫 프레임)는 흰 배경 JPEG(85·82). 메타데이터는 남기지 않는다.
pub fn prepare_quick(buf: &[u8]) -> Result<Quick, QuickError> {
    if buf.is_empty() {
        return Err(QuickError(400, "파일이 비어있습니다."));
    }
    if buf.len() > MAX_UPLOAD_BYTES {
        return Err(QuickError(400, "파일 크기는 20MB를 초과할 수 없습니다."));
    }
    let kind = detect(buf).ok_or(QuickError(400, "이미지 파일이 아닙니다. (JPEG, PNG, WebP, GIF만 허용)"))?;
    quick_inner(buf, kind).map_err(|e| {
        if e == PIXEL_LIMIT_ERR {
            return QuickError(400, "사진 해상도가 너무 큽니다. (1억 2천만 화소 이하만 가능)");
        }
        tracing::warn!("사진 해석 실패: {e}");
        QuickError(400, "이미지를 읽을 수 없습니다.")
    })
}

fn quick_inner(buf: &[u8], kind: Kind) -> Result<Quick, String> {
    let png = kind == Kind::Png;
    let d = decode(buf, kind, Some((2048, false)))?;
    let (mw, mh) = fit_inside(d.full_w, d.full_h, 2048, false);
    let mut main = resize(&d.pix, mw, mh)?;
    drop(d.pix);
    to_srgb(&mut main, d.icc.as_deref());
    let (tw, th) = fit_inside(d.full_w, d.full_h, 512, false);
    let thumb = resize(&main, tw, th)?;
    let (cw, ch) = fit_inside(d.full_w, d.full_h, 256, true);
    let color = analyze(&resize(&main, cw, ch)?);
    let (main_bytes, thumb_bytes) = if png {
        (encode_png(&main)?, encode_png(&thumb)?)
    } else {
        (encode_jpeg(&main, 85, 255)?, encode_jpeg(&thumb, 82, 255)?)
    };
    Ok(Quick { main: main_bytes, thumb: thumb_bytes, png, width: main.w, height: main.h, color })
}

pub const VARIANT_SIZES: [u32; 4] = [1024, 512, 256, 128];

pub struct Variants {
    /// VARIANT_SIZES 순서
    pub files: Vec<Vec<u8>>,
    pub ext: &'static str,
    pub content_type: &'static str,
    pub color: ColorResult,
}

/// TS prepareVariants (Spring ImageVariantUtil) — 1024/512/256/128 상자에 비율 유지(작은 사진은 키움).
/// 출력 형식은 선언한 MIME 기준: png→png, gif→gif(첫 프레임), 그 외→검은 배경 JPEG 75. 색 분석은 256 변형으로.
/// TS와 달리 EXIF 방향을 적용한다(TS도 같이 고침 — 세로 사진이 눕던 문제).
pub fn prepare_variants(buf: &[u8], size: usize, mimetype: &str) -> Result<Variants, String> {
    if size == 0 {
        return Err("파일이 비어있습니다.".into());
    }
    if size > MAX_UPLOAD_BYTES {
        return Err("파일 크기가 20MB를 초과합니다.".into());
    }
    if !allowed_mime(mimetype) {
        return Err("지원하지 않는 이미지 형식입니다. (JPEG, PNG, WebP, GIF 허용)".into());
    }
    let unreadable = |e: String| {
        tracing::warn!("사진 해석 실패: {e}");
        "이미지를 읽을 수 없습니다.".to_string()
    };
    let kind = detect(buf).ok_or_else(|| unreadable("형식 아님".into()))?;
    let d = decode(buf, kind, Some((1024, true))).map_err(unreadable)?;
    let (ext, content_type) = match mimetype {
        "image/png" => ("png", "image/png"),
        "image/gif" => ("gif", "image/gif"),
        _ => ("jpg", "image/jpeg"),
    };
    let mut files = Vec::with_capacity(4);
    let mut color = None;
    for s in VARIANT_SIZES {
        let (tw, th) = fit_inside(d.full_w, d.full_h, s, true);
        let mut v = resize(&d.pix, tw, th).map_err(unreadable)?;
        to_srgb(&mut v, d.icc.as_deref());
        if s == 256 {
            color = Some(analyze(&v));
        }
        files.push(match ext {
            "png" => encode_png(&v),
            "gif" => encode_gif(&v),
            _ => encode_jpeg(&v, 75, 0),
        }?);
    }
    Ok(Variants { files, ext, content_type, color: color.expect("256 변형") })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn png_bytes(w: u32, h: u32, f: impl Fn(u32, u32) -> [u8; 4]) -> Vec<u8> {
        let mut data = Vec::new();
        for y in 0..h {
            for x in 0..w {
                data.extend_from_slice(&f(x, y));
            }
        }
        encode_png(&Pixels { w, h, alpha: true, data }).unwrap()
    }

    /// 머리(IHDR)만 정상인 PNG — 자료 덩어리는 비어 있다
    fn png_header_only(w: u32, h: u32) -> Vec<u8> {
        fn crc32(b: &[u8]) -> u32 {
            let mut c = 0xFFFF_FFFFu32;
            for &x in b {
                c ^= x as u32;
                for _ in 0..8 {
                    c = if c & 1 == 1 { 0xEDB8_8320 ^ (c >> 1) } else { c >> 1 };
                }
            }
            !c
        }
        let chunk = |t: &[u8], d: &[u8]| {
            let mut body = t.to_vec();
            body.extend_from_slice(d);
            let mut out = (d.len() as u32).to_be_bytes().to_vec();
            out.extend_from_slice(&body);
            out.extend_from_slice(&crc32(&body).to_be_bytes());
            out
        };
        let mut ihdr = w.to_be_bytes().to_vec();
        ihdr.extend_from_slice(&h.to_be_bytes());
        ihdr.extend_from_slice(&[8, 2, 0, 0, 0]);
        let mut out = vec![0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];
        out.extend(chunk(b"IHDR", &ihdr));
        out.extend(chunk(b"IDAT", &[0x78, 0x9C, 0x03, 0x00, 0x00, 0x00, 0x00, 0x01]));
        out.extend(chunk(b"IEND", &[]));
        out
    }

    #[test]
    fn pixel_limit_like_ts() {
        // 1억 3천만(상한 위) · 4억(sharp 기본 상한도 위) 모두 막는다
        for (w, h) in [(13_000, 10_000), (20_000, 20_000)] {
            let b = png_header_only(w, h);
            assert_eq!(header_size(&b, Kind::Png).unwrap(), (w, h));
            assert!(too_many_pixels(&b, Kind::Png));
            assert_eq!(prepare_quick(&b).err().map(|e| e.1), Some("사진 해상도가 너무 큽니다. (1억 2천만 화소 이하만 가능)"));
            assert_eq!(prepare_variants(&b, b.len(), "image/png").err().as_deref(), Some("이미지를 읽을 수 없습니다."));
            assert!(shrink_upload(&b, Kind::Png).is_none());
        }
        let ok = png_header_only(10_000, 12_000);
        assert!(!too_many_pixels(&ok, Kind::Png));
        // 상한 안인데 자료가 없으면 그냥 읽을 수 없는 사진
        assert_eq!(prepare_quick(&ok).err().map(|e| e.1), Some("이미지를 읽을 수 없습니다."));
    }

    #[test]
    fn detects_magic() {
        assert_eq!(detect(&[0xff, 0xd8, 0xff, 0xe0]), Some(Kind::Jpeg));
        assert_eq!(detect(b"GIF89a.."), Some(Kind::Gif));
        assert_eq!(detect(b"RIFF\0\0\0\0WEBPVP8 "), Some(Kind::Webp));
        assert_eq!(detect(b"<html>"), None);
        assert_eq!(detect(&png_bytes(1, 1, |_, _| [0, 0, 0, 255])), Some(Kind::Png));
    }

    #[test]
    fn cmyk_without_profile_is_simple() {
        // Pillow 단순 변환과 같은 값, 잘못된 프로필도 단순 변환으로
        assert_eq!(cmyk_to_rgb(&[0, 242, 255, 17], None), vec![238, 12, 0]);
        assert_eq!(cmyk_to_rgb(&[0, 0, 0, 0, 0, 0, 0, 255], Some(b"not a profile")), vec![255, 255, 255, 0, 0, 0]);
    }

    #[test]
    fn fit_matches_sharp() {
        // sharp로 잰 값
        assert_eq!(fit_inside(1000, 333, 512, true), (512, 170));
        assert_eq!(fit_inside(333, 1000, 256, true), (85, 256));
        assert_eq!(fit_inside(3000, 2000, 2048, false), (2048, 1365));
        assert_eq!(fit_inside(999, 1000, 128, true), (128, 128));
        assert_eq!(fit_inside(20, 7, 256, true), (256, 90));
        assert_eq!(fit_inside(5, 3, 1024, true), (1024, 614));
        assert_eq!(fit_inside(100, 50, 2048, false), (100, 50));
    }

    #[test]
    fn orientation_moves_pixels() {
        // 2×1: 빨강, 파랑
        let p = Pixels { w: 2, h: 1, alpha: false, data: vec![255, 0, 0, 0, 0, 255] };
        let r = orient(p.clone(), 6); // 시계 방향 90° → 1×2, 위가 빨강
        assert_eq!((r.w, r.h, &r.data[..]), (1, 2, &[255, 0, 0, 0, 0, 255][..]));
        let r = orient(p.clone(), 8); // 반시계 90° → 위가 파랑
        assert_eq!(&r.data[..], &[0, 0, 255, 255, 0, 0][..]);
        let r = orient(p, 2);
        assert_eq!(&r.data[..], &[0, 0, 255, 255, 0, 0][..]);
    }

    #[test]
    fn quick_png_and_variants() {
        let png = png_bytes(40, 20, |_, _| [255, 0, 0, 255]);
        let q = prepare_quick(&png).ok().unwrap();
        assert!(q.png && (q.width, q.height) == (40, 20));
        assert_eq!((q.color.dominant_color.as_str(), q.color.color_mood.as_str()), ("#FF0000", "VIBRANT"));
        let v = prepare_variants(&png, png.len(), "image/png").unwrap();
        assert_eq!((v.ext, v.files.len()), ("png", 4));
        assert_eq!(header_size(&v.files[0], Kind::Png).unwrap(), (1024, 512));
        assert_eq!(header_size(&v.files[3], Kind::Png).unwrap(), (128, 64));
        let v = prepare_variants(&png, png.len(), "image/webp").unwrap();
        assert_eq!(detect(&v.files[0]), Some(Kind::Jpeg));
        assert_eq!(header_size(&v.files[0], Kind::Jpeg).unwrap(), (1024, 512));
        assert_eq!(prepare_variants(b"not a png", 9, "image/png").err().unwrap(), "이미지를 읽을 수 없습니다.");
        assert_eq!(prepare_variants(&png, png.len(), "text/plain").err().unwrap(), "지원하지 않는 이미지 형식입니다. (JPEG, PNG, WebP, GIF 허용)");
        assert!(prepare_quick(b"hello").err().is_some_and(|e| e.1 == "이미지 파일이 아닙니다. (JPEG, PNG, WebP, GIF만 허용)"));
    }

    #[test]
    fn transparent_png_to_jpeg_is_flattened() {
        let png = png_bytes(10, 10, |_, _| [0, 0, 0, 0]);
        let v = prepare_variants(&png, png.len(), "image/jpeg").unwrap();
        let d = decode(&v.files[3], Kind::Jpeg, None).unwrap();
        assert!(d.pix.data.iter().all(|&c| c < 8), "검은 배경");
        // 전부 투명하면 색 분석은 기본값
        assert_eq!(v.color.dominant_color, "#808080");
    }

    #[test]
    fn bombs_are_rejected() {
        // 헤더만 큰 PNG(20000×20000) — 해석 전에 거절
        let mut png = png_bytes(1, 1, |_, _| [0, 0, 0, 255]);
        png[16..20].copy_from_slice(&20000u32.to_be_bytes());
        png[20..24].copy_from_slice(&20000u32.to_be_bytes());
        assert!(decode(&png, Kind::Png, None).is_err());
        assert!(prepare_quick(&png).is_err());
        assert!(shrink_upload(&png, Kind::Png).is_none());
    }
}

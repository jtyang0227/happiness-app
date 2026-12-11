//! TS photo/color-analysis.ts 1:1 — 256px 변형에서 약 2000픽셀 샘플 → 4비트 양자화 버킷 상위 5색 → 대표색·분위기·팔레트.
//! JS의 Math.fround(단정도 반올림)를 같은 자리에서 흉내 내 임계값 판정이 TS와 같다.
//! 분위기는 픽셀마다 매겨 면적 × 가운데 가중치로 더하고, 색이 있는 픽셀이 30% 이상이면 톤(극적임·청결함)은 뺀다.

pub struct ColorResult {
    pub dominant_color: String,
    pub color_mood: String,
    pub color_palette: String,
}

/// Math.fround
fn f(x: f64) -> f64 {
    x as f32 as f64
}

/// data: RGBA 행 우선, width×height
pub fn analyze(data: &[u8], width: usize, height: usize) -> ColorResult {
    let total = width * height;
    if total == 0 || data.len() < total * 4 {
        return fallback();
    }
    let mut counts = vec![0i32; 4096];
    // JS Map — 넣은 순서를 지켜야 동점 판정이 같다
    let mut mood_weight: Vec<(&'static str, f64)> = Vec::new();
    let mut bucket_mood: Vec<Option<&'static str>> = vec![None; 4096];
    let step = ((total as f64 / 2000.0).floor() as usize).max(1);
    let cx = (width as f64 - 1.0) / 2.0;
    let cy = (height as f64 - 1.0) / 2.0;
    let mut i = 0;
    while i < total {
        let o = i * 4;
        if data[o + 3] >= 128 {
            let bucket = (((data[o] >> 4) as usize) << 8) | (((data[o + 1] >> 4) as usize) << 4) | (data[o + 2] >> 4) as usize;
            counts[bucket] += 1;
            let mood = *bucket_mood[bucket].get_or_insert_with(|| classify(bucket_rgb(bucket)));
            let w = center_weight((i % width) as f64, (i / width) as f64, cx, cy);
            match mood_weight.iter_mut().find(|(m, _)| *m == mood) {
                Some((_, acc)) => *acc += w,
                None => mood_weight.push((mood, w)),
            }
        }
        i += step;
    }
    let mut buckets: Vec<usize> = (0..4096).filter(|&b| counts[b] > 0).collect();
    buckets.sort_by(|a, b| counts[*b].cmp(&counts[*a])); // 안정 정렬 — 동점은 버킷 번호순
    let palette: Vec<[u8; 3]> = buckets.iter().take(5).map(|&b| bucket_rgb(b)).collect();
    let Some(first) = palette.first() else { return fallback() };
    ColorResult {
        dominant_color: hex(*first),
        color_mood: pick_mood(&mood_weight).unwrap_or_else(|| classify(*first)).to_string(),
        color_palette: format!("[{}]", palette.iter().map(|p| format!("\"{}\"", hex(*p))).collect::<Vec<_>>().join(",")),
    }
}

fn bucket_rgb(b: usize) -> [u8; 3] {
    [(((b >> 8) & 0xf) * 17) as u8, (((b >> 4) & 0xf) * 17) as u8, ((b & 0xf) * 17) as u8]
}

/// 가운데 5 → 가장자리(가로·세로 끝을 잇는 타원 바깥) 1
fn center_weight(x: f64, y: f64, cx: f64, cy: f64) -> f64 {
    let dx = if cx > 0.0 { (x - cx) / cx } else { 0.0 };
    let dy = if cy > 0.0 { (y - cy) / cy } else { 0.0 };
    1.0 + 4.0 * (1.0 - (dx * dx + dy * dy).min(1.0))
}

fn is_tone(m: &str) -> bool {
    m == "DRAMATIC" || m == "CLEAN"
}

/// 색이 있는 쪽이 30% 이상이면 톤은 빼고 가장 무거운 분위기, 동점은 먼저 나온 순
fn pick_mood(weights: &[(&'static str, f64)]) -> Option<&'static str> {
    let total: f64 = weights.iter().map(|(_, w)| w).sum();
    let color_total: f64 = weights.iter().filter(|(m, _)| !is_tone(m)).map(|(_, w)| w).sum();
    if total <= 0.0 {
        return None;
    }
    let skip_tone = color_total / total >= 0.3;
    let mut best: Option<&'static str> = None;
    let mut best_w = -1.0;
    for (m, w) in weights {
        if skip_tone && is_tone(m) {
            continue;
        }
        if *w > best_w {
            best = Some(m);
            best_w = *w;
        }
    }
    best
}

pub fn classify([r, g, b]: [u8; 3]) -> &'static str {
    let (hue, sat, lit) = rgb_to_hsl(r, g, b);
    if lit < f(0.15) {
        "DRAMATIC"
    } else if lit > f(0.88) {
        "CLEAN"
    } else if sat < f(0.12) {
        "MONOCHROME"
    } else if sat < f(0.32) {
        "MUTED"
    } else if sat > f(0.75) {
        "VIBRANT"
    } else if !(30.0..330.0).contains(&hue) {
        "WARM"
    } else if hue < 70.0 {
        "ENERGETIC"
    } else if hue < 160.0 {
        "NATURAL"
    } else if hue < 220.0 {
        "COOL"
    } else if hue < 270.0 {
        "SERENE"
    } else {
        "ROMANTIC"
    }
}

fn rgb_to_hsl(r: u8, g: u8, b: u8) -> (f64, f64, f64) {
    let (rf, gf, bf) = (f(r as f64 / 255.0), f(g as f64 / 255.0), f(b as f64 / 255.0));
    let max = rf.max(gf).max(bf);
    let min = rf.min(gf).min(bf);
    let delta = f(max - min);
    let l = f(f(max + min) / 2.0);
    let s = if delta < f(0.001) { 0.0 } else { f(delta / f(1.0 - (f(f(2.0 * l) - 1.0)).abs())) };
    let mut h = 0.0;
    if delta > f(0.001) {
        h = if max == rf {
            f(60.0 * (f(f(gf - bf) / delta) % 6.0))
        } else if max == gf {
            f(60.0 * f(f(f(bf - rf) / delta) + 2.0))
        } else {
            f(60.0 * f(f(f(rf - gf) / delta) + 4.0))
        };
        if h < 0.0 {
            h = f(h + 360.0);
        }
    }
    (h, s, l)
}

fn hex(p: [u8; 3]) -> String {
    format!("#{:02X}{:02X}{:02X}", p[0], p[1], p[2])
}

fn fallback() -> ColorResult {
    ColorResult { dominant_color: "#808080".into(), color_mood: "MUTED".into(), color_palette: "[\"#808080\"]".into() }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn solid(w: usize, h: usize, rgba: [u8; 4]) -> Vec<u8> {
        rgba.repeat(w * h)
    }

    #[test]
    fn solid_colors() {
        let r = analyze(&solid(40, 20, [255, 0, 0, 255]), 40, 20);
        assert_eq!((r.dominant_color.as_str(), r.color_mood.as_str(), r.color_palette.as_str()), ("#FF0000", "VIBRANT", "[\"#FF0000\"]"));
        assert_eq!(analyze(&solid(10, 10, [0, 0, 0, 255]), 10, 10).color_mood, "DRAMATIC");
        assert_eq!(analyze(&solid(10, 10, [0, 0, 0, 0]), 10, 10).dominant_color, "#808080");
        assert_eq!(analyze(&[], 0, 0).color_mood, "MUTED");
    }

    fn sha(s: &str) -> String {
        use sha2::{Digest, Sha256};
        hex::encode(Sha256::digest(s.as_bytes()))
    }

    /// TS dist/photo/color-analysis.js로 뽑은 값(같은 입력의 SHA-256) — 4096 버킷 분류 전부가 같아야 한다
    #[test]
    fn classify_matches_ts_for_every_bucket() {
        let all: Vec<&str> = (0..4096).map(|b| classify(bucket_rgb(b))).collect();
        assert_eq!(sha(&all.join(",")), "440acd6f98a447d6a2c3bc52081785f82131e2bd8e26dd0df1b3321757532eeb");
    }

    /// 같은 LCG로 만든 이미지 6장의 결과가 TS와 같다(샘플 간격·가운데 가중·동점 순서까지)
    #[test]
    fn analyze_matches_ts_on_generated_images() {
        let mut seed: u32 = 12345;
        let mut rnd = || {
            seed = seed.wrapping_mul(1103515245).wrapping_add(12345);
            seed >> 16
        };
        let mut out = Vec::new();
        for (w, h, mode) in [(256usize, 170usize, 0), (85, 256, 1), (1, 1, 0), (37, 53, 2), (256, 256, 1), (3, 500, 2)] {
            let mut d = vec![0u8; w * h * 4];
            for i in 0..w * h {
                let (r, g, b, a) = ((rnd() & 255) as u8, (rnd() & 255) as u8, (rnd() & 255) as u8, (rnd() & 255) as u8);
                let px = match mode {
                    0 => [r, g, b, 255],
                    1 => [r & 0x3f, g & 0x7f, b, a],
                    _ if ((i / w) as f64) < h as f64 / 2.0 => [r & 15, g & 15, b & 15, 255],
                    _ => [200 + (r & 31), 100 + (g & 31), 50, 255],
                };
                d[i * 4..i * 4 + 4].copy_from_slice(&px);
            }
            let res = analyze(&d, w, h);
            out.push(format!("{}|{}|{}", res.dominant_color, res.color_mood, res.color_palette));
        }
        assert_eq!(sha(&out.join("\n")), "abbf95d26c75458b9fadadcbaca79d1bc5ebc78e892855f0b93d42d671beed9b", "{}", out.join("\n"));
    }

    #[test]
    fn tone_is_skipped_when_enough_color() {
        // 위 절반 검정(톤), 아래 절반 파랑 — 색이 30% 이상이라 극적임은 빠진다 (기대값은 TS analyzeColors 결과)
        let (w, h) = (20, 20);
        let mut d = Vec::new();
        for y in 0..h {
            for _ in 0..w {
                d.extend_from_slice(if y < 10 { &[0, 0, 0, 255] } else { &[40, 80, 220, 255] });
            }
        }
        let r = analyze(&d, w, h);
        assert_eq!((r.dominant_color.as_str(), r.color_mood.as_str()), ("#000000", "SERENE"));
        assert_eq!(r.color_palette, r##"["#000000","#2255DD"]"##);
    }
}

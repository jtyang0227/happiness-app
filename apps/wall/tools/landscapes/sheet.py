import sys; from PIL import Image
o, n, w = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); I = [Image.open(f).convert('RGB') for f in sys.argv[4:]]; I = [i.resize((w, round(w*i.height/i.width)), Image.LANCZOS) for i in I]; r = [I[k:k+n] for k in range(0, len(I), n)]; H = sum(max(i.height for i in q)+6 for q in r); S = Image.new('RGB', (n*(w+6), H), (40, 40, 40)); y = 0
for q in r:
    for k, i in enumerate(q): S.paste(i, (k*(w+6), y))
    y += max(i.height for i in q)+6
S.save(o, quality=88)

# 우산 든 사람 — 코트·바지·구두·머리·우산을 돌려 깎은 모양으로 만든다(등을 보이고 +y로 걷는다)
def person(k, at, yaw, umb, sc=1., flip=False):
    c, s_ = math.cos(yaw), math.sin(yaw); RT = np.array([[c, -s_, 0], [s_, c, 0], [0, 0, 1.]])*sc; fx_ = -1. if flip else 1.
    def put(mat, V, F): V = np.asarray(V, float)*[fx_, 1, 1]; k.add(mat, V@RT.T+[at[0], at[1], .012], [f[::-1] for f in F] if flip else F)
    def surf(mat, P, close=True):
        h, w = P.shape[:2]; f = [[j*w+i, j*w+(i+1) % w, (j+1)*w+(i+1) % w, (j+1)*w+i] for j in range(h-1) for i in range(w if close else w-1)]; put(mat, P.reshape(-1, 3), f)
    th = np.linspace(0, 2*math.pi, 64, endpoint=False); ct, st = np.cos(th), np.sin(th)
    def loft(mat, C, A, B, fold=None):
        z = np.linspace(0, 1, len(C)*7); u = np.linspace(0, 1, len(C)); sp_ = lambda v: np.stack([np.interp(z, u, np.asarray(v, float)[:, i]) for i in range(np.asarray(v).shape[1])], 1); from scipy.ndimage import gaussian_filter1d as g1; C_ = g1(sp_(C), 2.2, axis=0, mode='nearest'); r = g1(sp_(np.stack([A, B], 1)), 2.2, axis=0, mode='nearest'); P = C_[:, None]+np.stack([r[:, 0:1]*ct, r[:, 1:2]*st, 0*r[:, 0:1]*ct], -1)
        if fold is not None: q = fold(z[:, None], th[None]); P[..., 0] = C_[:, None, 0]+(P[..., 0]-C_[:, None, 0])*(1+q); P[..., 1] = C_[:, None, 1]+(P[..., 1]-C_[:, None, 1])*(1+q)
        surf(mat, P)
    def tube(mat, pts, rad, n=9):
        pts = np.asarray(pts, float); u = np.linspace(0, 1, len(pts)); z = np.linspace(0, 1, n*len(pts)); from scipy.ndimage import gaussian_filter1d as g1; C_ = g1(np.stack([np.interp(z, u, pts[:, i]) for i in range(3)], 1), 2.4, axis=0, mode='nearest'); r = np.interp(z, u, rad); d = np.gradient(C_, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); a = np.cross(d, [1., .01, 0]); a /= np.linalg.norm(a, axis=1, keepdims=True); b = np.cross(d, a); surf(mat, C_[:, None]+(a[:, None]*ct[None, ::4, None]+b[:, None]*st[None, ::4, None])*r[:, None, None])
    def ell(mat, c_, r, pitch=0.):
        ph = np.linspace(-math.pi/2, math.pi/2, 26)[:, None]; P = np.stack([np.cos(ph)*ct*r[0], np.cos(ph)*st*r[1], np.sin(ph)*r[2]*np.ones_like(ct)], -1); a, b = math.cos(pitch), math.sin(pitch); surf(mat, P@np.array([[1, 0, 0], [0, a, b], [0, -b, a]])+np.asarray(c_))
    zc = [.58, .72, .90, 1.02, 1.09, 1.20, 1.32, 1.41, 1.465, 1.50]; cy = [-.03, -.022, -.01, 0, .004, .008, .012, .016, .022, .028]
    loft('coat', [[0, y, z] for y, z in zip(cy, zc)], [.268, .250, .222, .196, .184, .202, .224, .214, .150, .072], [.200, .184, .160, .138, .126, .136, .146, .130, .098, .068], lambda z, t: np.clip(.62-z, 0, 1)**1.2*(.085*np.sin(5*t+1.1)+.060*np.sin(9*t+z*3)+.035*np.sin(14*t+2)-.10*np.exp(-((t-4.71)/.10)**2)))
    loft('coat', [[0, .004, 1.065], [0, .004, 1.10]], [.194, .194], [.137, .137]); loft('coat', [[0, .02, 1.45], [0, .022, 1.50], [0, .012, 1.535]], [.098, .096, .104], [.082, .084, .092])      # 허리띠, 세운 깃
    tube('coat', [(-.165, .005, 1.415), (-.222, -.005, 1.34), (-.262, -.035, 1.13), (-.262, .050, .895)], [.066, .070, .058, .050]); ell('skin', (-.260, .072, .845), (.030, .042, .052))
    tube('coat', [(.165, .005, 1.415), (.222, .01, 1.34), (.272, .060, 1.135), (.185, .235, 1.20)], [.066, .070, .058, .050]); ell('skin', (.158, .268, 1.225), (.038, .042, .045))
    tube('pants', [(-.080, 0, .80), (-.086, .13, .50), (-.086, .215, .085)], [.092, .070, .064]); tube('pants', [(.080, 0, .80), (.088, .03, .49), (.092, -.215, .165)], [.092, .070, .062])
    ell('shoe', (-.088, .285, .050), (.047, .138, .050)); ell('shoe', (-.088, .20, .062), (.040, .055, .062)); ell('shoe', (.094, -.205, .092), (.046, .132, .046), -.62); ell('shoe', (.094, -.265, .150), (.038, .050, .055), -.62)
    ell('skin', (0, .045, 1.655), (.074, .092, .112)); ell('hair', (0, .022, 1.668), (.094, .108, .116)); ell('hair', (0, -.012, 1.600), (.090, .078, .085)); tube('skin', [(0, .02, 1.46), (0, .03, 1.60)], [.052, .050], 5)
    B = np.array([.158, .268, 1.225]); T = np.array([.045, .150, 2.085]); ax = (T-B)/np.linalg.norm(T-B); e1 = np.cross(ax, [0, 1, 0]); e1 /= np.linalg.norm(e1); e2 = np.cross(ax, e1); Q = np.stack([e1, e2, ax]); a_ = np.linspace(0, 2*math.pi, 161)[:-1]; t = np.linspace(.0, 1, 26)[:, None]; w = np.abs(np.sin(4*a_))[None]; RR = .575
    r = RR*t*(1-.062*w*t**2); z = -.255*t**1.75*(1-.10*w)-.018*w*np.sin(math.pi*t); P = np.stack([r*np.cos(a_), r*np.sin(a_), z*np.ones_like(r)], -1)@Q+T; surf(umb, P)
    lg = lambda a, b, r_: put('rib', *(lambda A, B_: (lambda d: (lambda u_: (lambda v_: (np.vstack([A+(np.cos(np.arange(8)*math.pi/4)[:, None]*u_+np.sin(np.arange(8)*math.pi/4)[:, None]*v_)*r_, B_+(np.cos(np.arange(8)*math.pi/4)[:, None]*u_+np.sin(np.arange(8)*math.pi/4)[:, None]*v_)*r_]), [[i, (i+1) % 8, 8+(i+1) % 8, 8+i] for i in range(8)]))(np.cross(d, u_)))((lambda q: q/np.linalg.norm(q))(np.cross(d, [.13, .37, .9]))))((B_-A)/np.linalg.norm(B_-A)))(np.asarray(a, float), np.asarray(b, float)))
    lg(B-ax*.13, T+ax*.075, .0065); [lg(T-ax*.02+(np.cos(q)*e1+np.sin(q)*e2)*.02, (np.array([RR*np.cos(q), RR*np.sin(q), -.262]))@Q+T, .0032) for q in np.arange(8)*math.pi/4]; H_ = B-ax*.13; hk = [H_+e1*.035*(1-math.cos(q))-ax*.045*math.sin(q) for q in np.linspace(0, math.pi, 8)]; [lg(a, b, .011) for a, b in zip(hk[:-1], hk[1:])]

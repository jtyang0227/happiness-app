# 관람객 몸 — 부피식(SDF)으로 매끈한 사람을 만들어 GLB로 저장. 색 = COLOR_0, 팔다리 번호·무게 = TEXCOORD_0
import numpy as np, json, struct, sys
from skimage.measure import marching_cubes
H=0.0115
xs=np.arange(-.36,.36,H,dtype=np.float32); ys=np.arange(-.02,1.78,H,dtype=np.float32); zs=np.arange(-.24,.24,H,dtype=np.float32)
X,Y,Z=np.meshgrid(xs,ys,zs,indexing='ij')
def smin(a,b,k):
    h=np.maximum(k-np.abs(a-b),0)/k; return np.minimum(a,b)-h*h*k*.25
def cap(a,b,ra,rb,sx=1.,sz=1.):
    a=np.array(a);b=np.array(b);d=b-a
    px,py,pz=(X-a[0]),(Y-a[1]),(Z-a[2])
    t=np.clip((px*d[0]+py*d[1]+pz*d[2])/d.dot(d),0,1)
    r=ra+(rb-ra)*t
    return np.sqrt(((px-d[0]*t)/sx)**2+(py-d[1]*t)**2+((pz-d[2]*t)/sz)**2)-r
def ell(c,r):
    k=np.sqrt(((X-c[0])/r[0])**2+((Y-c[1])/r[1])**2+((Z-c[2])/r[2])**2)
    return (k-1)*min(r)
def lathe(prof,zoff):
    p=np.array(prof,dtype=np.float32)
    from numpy import interp
    # 부드럽게: 촘촘히 이은 뒤 평균
    yy=np.linspace(p[0,0],p[-1,0],400); f=[np.interp(yy,p[:,0],p[:,i]) for i in (1,2)]
    ker=np.hanning(41);ker/=ker.sum()
    f=[np.convolve(np.pad(v,20,'edge'),ker,'valid') for v in f]
    zo=np.interp(yy,[q[0] for q in zoff],[q[1] for q in zoff]); zo=np.convolve(np.pad(zo,20,'edge'),ker,'valid')
    a=np.interp(Y,yy,f[0]);b=np.interp(Y,yy,f[1]);z0=np.interp(Y,yy,zo)
    k=(np.abs(X/a)**2.3+np.abs((Z-z0)/b)**2.3)**(1/2.3)
    side=(k-1)*np.minimum(a,b)
    cap_=np.maximum(p[0,0]-Y,Y-p[-1,0])
    return np.maximum(side,cap_)
M=np.abs(X)
def capm(a,b,ra,rb,**k): # 좌우 같이
    global X
    keep=X; X=M; d=cap(a,b,ra,rb,**k); X=keep; return d
SH=(.172,1.385,.006); EL=(.222,1.115,.012); WR=(.226,.875,-.035)
torso=lathe([(.46,.222,.165),(.60,.212,.155),(.80,.200,.146),(.95,.192,.138),(1.08,.170,.118),(1.20,.176,.120),(1.32,.182,.116),(1.39,.150,.098),(1.44,.088,.076),(1.475,.066,.066)],
            [(.46,.012),(.95,.010),(1.2,.0),(1.475,.006)])
yoke=capm((0,1.425,.008),SH,.050,.056,sz=1.1)
arm=smin(capm(SH,EL,.060,.049),capm(EL,WR,.049,.044),.02)
coat=smin(smin(torso,yoke,.07),arm,.028)
collar=np.maximum(np.abs(np.sqrt((X/1.0)**2+((Z-.006)/1.0)**2)-(.064+(Y-1.45)*.10))-.009, np.abs(Y-1.482-(Z)*.22)-.030)
coat=smin(coat,collar,.02)
# 뒷트임과 앞여밈 — 얇은 골
slit=np.maximum(np.maximum(np.abs(X)-.0035,Y-.80),-(Z-.10))
coat=np.maximum(coat,-slit)
coat=np.maximum(coat,-( np.maximum(torso+.012,Y-.52)))   # 밑단 안쪽은 비운다
skin=smin(cap((0,1.40,.010),(0,1.56,.004),.047,.045),ell((0,1.598,-.008),(.071,.104,.086)),.03)
skin=smin(skin,ell((0,1.552,-.040),(.045,.045,.045)),.03)
skin=smin(skin,ell((0,1.588,-.094),(.010,.017,.014)),.012)
hand=smin(capm((.226,.880,-.035),(.224,.812,-.050),.026,.030,sx=.62),capm((.223,.812,-.050),(.216,.755,-.056),.028,.017,sx=.6),.02)
hand=smin(hand,capm((.214,.835,-.062),(.205,.795,-.078),.012,.009),.012)
skin=np.minimum(skin,hand)
hair=smin(ell((0,1.632,.008),(.086,.094,.101)),ell((0,1.568,.036),(.082,.088,.066)),.05)
hair=np.maximum(hair,-smin(ell((0,1.575,-.112),(.070,.092,.082)),ell((0,1.50,-.09),(.075,.06,.09)),.03))
leg=smin(capm((.085,.92,.012),(.088,.50,.004),.088,.068),capm((.088,.50,.004),(.092,.085,.020),.068,.060),.02)
leg=np.maximum(leg,.062-Y)
shoe=smin(capm((.093,.046,.055),(.098,.040,-.095),.044,.040,sx=.95),capm((.093,.075,.040),(.095,.055,-.02),.046,.043),.03)
shoe=np.maximum(shoe,.018-Y)
sole=np.maximum(np.minimum(capm((.093,.02,.055),(.098,.02,-.098),.048,.044),1),np.maximum(-Y,Y-.024))
parts=[('coat',coat,(.115,.130,.165)),('skin',skin,(.80,.60,.48)),('hair',hair,(.060,.045,.038)),('leg',leg,(.075,.075,.082)),('shoe',shoe,(.20,.20,.21)),('sole',sole,(.86,.85,.82))]
def sst(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
P,N,C,U,I=[],[],[],[],[];base=0
for name,f,col in parts:
    f=np.pad(f,1,constant_values=1.)
    v,t,n,_=marching_cubes(f,0,spacing=(H,H,H),gradient_direction='ascent')
    v=v-H+np.array([xs[0],ys[0],zs[0]])
    # 법선은 부피식 기울기로
    g=np.gradient(f,H); q=np.clip(np.rint((v-np.array([xs[0],ys[0],zs[0]]))/H+1).astype(int),0,np.array(f.shape)-1)
    from scipy.ndimage import map_coordinates
    cc=((v-np.array([xs[0],ys[0],zs[0]]))/H+1).T
    n=np.stack([map_coordinates(gi,cc,order=1) for gi in g],1); n/=np.linalg.norm(n,axis=1,keepdims=True)+1e-9
    x,y=v[:,0],v[:,1]; s=(x>0).astype(float)
    limb=np.zeros(len(v)); w=np.zeros(len(v))
    if name in('coat','skin'):
        # 팔: 옆으로 나온 만큼
        edge=np.interp(y,[.7,1.0,1.10,1.25,1.33,1.40],[.165,.176,.172,.176,.165,.165])
        a=sst(0,.030,np.abs(x)-edge)*(y<1.43)*(y>.70)
        if name=='coat': a=a*np.where(y<.83,0,1)
        else: a=(np.abs(x)>.17).astype(float)*(y<1.0)
        limb=np.where(a>0,1+s,0); w=a
    if name in('leg','shoe','sole'): limb=3+s; w=np.ones(len(v))
    P.append(v);N.append(n);C.append(np.tile(np.array([*col,1.]),(len(v),1)));U.append(np.stack([limb/4,w],1));I.append(t[:,::1]+base);base+=len(v)
    print(name,len(v),len(t))
P=np.concatenate(P).astype('<f4');N=np.concatenate(N).astype('<f4');C=np.concatenate(C).astype('<f4');U=np.concatenate(U).astype('<f4');I=np.concatenate(I).astype('<u4')
# 감는 방향 확인
a,b,c=P[I[:,0]],P[I[:,1]],P[I[:,2]]
fl=(np.cross(b-a,c-a)*N[I[:,0]]).sum(1)
if (fl<0).mean()>.5: I=I[:,::-1].copy()
P=P-0
C8=(np.clip(C,0,1)*255+.5).astype('u1')
bufs=[P.tobytes(),N.tobytes(),C8.tobytes(),U.tobytes(),I.reshape(-1).tobytes()]
views=[];off=0
for i,b in enumerate(bufs):
    views.append({"buffer":0,"byteOffset":off,"byteLength":len(b),"target":34963 if i==4 else 34962});off+=len(b)
n=len(P)
acc=[{"bufferView":0,"componentType":5126,"count":n,"type":"VEC3","min":P.min(0).tolist(),"max":P.max(0).tolist()},{"bufferView":1,"componentType":5126,"count":n,"type":"VEC3"},{"bufferView":2,"componentType":5121,"normalized":True,"count":n,"type":"VEC4"},{"bufferView":3,"componentType":5126,"count":n,"type":"VEC2"},{"bufferView":4,"componentType":5125,"count":I.size,"type":"SCALAR"}]
g={"asset":{"version":"2.0","generator":"happiness"},"buffers":[{"byteLength":off}],"bufferViews":views,"accessors":acc,"meshes":[{"primitives":[{"attributes":{"POSITION":0,"NORMAL":1,"COLOR_0":2,"TEXCOORD_0":3},"indices":4}]}],"nodes":[{"mesh":0,"name":"visitor"}],"scenes":[{"nodes":[0]}],"scene":0}
j=json.dumps(g).encode();j+=b' '*(-len(j)%4);b=b''.join(bufs)
open(sys.argv[1],'wb').write(struct.pack('<4sII',b'glTF',2,12+8+len(j)+8+len(b))+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(b),b'BIN\0')+b)
print('verts',n,'tris',len(I),'bytes',off)

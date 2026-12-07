"""
Predimensionamiento de un galpón de pórticos de acero (38 × 19 × 8 m).

Para qué sirve: estimar cuántas toneladas de acero necesita el galpón con
distintas cargas de diseño y compararlas con lo que cotizan los fabricantes.
Así se ve si un proveedor sobredimensionó (por ejemplo, si tomó «55 m/s» como
viento medio de 10 minutos en vez de ráfaga de 3 segundos, que duplica la
presión).

No es un diseño: es una estimación de ±20 %. La diferencia ENTRE escenarios
es más confiable que el valor absoluto. Lo firma un ingeniero calculista.

Supuestos (ver diseno/galpon-puerto-natales.md):
- 7 pórticos cada 6,33 m, bases articuladas, vigas H soldadas de sección
  constante, acero Q355. Los fabricantes usan sección variable (más liviana).
- Viento estilo NCh 432:2010 / ASCE 7-05: q_h (kN/m²) con G·Cp de edificio
  bajo cerrado y presión interna ±0,18. Combinaciones LRFD.
- Deriva H/60 y flecha L/180 (criterio chino de pórticos livianos).
- Costaneras Z ≤ 300 mm, separación limitada por la lámina de 0,5 mm.
- Arriostramiento, tensores y puntales: monto fijo estimado.

Correr:  python3 herramientas/predimensionar_galpon.py
"""
# Predimensionamiento de un galpón de pórticos 38 x 19 x 8 m (rough, LRFD tipo ASCE 7-05 / AISC 360)
import numpy as np, itertools, math
LIM_DERIVA=60
E=200e6; Fy=355e3; RHO=7850
L=19.0; H=8.0; HR=1.0; LARGO=38.0; NPORT=7; S=LARGO/(NPORT-1)
nodes=np.array([[0,0],[0,H],[L/2,H+HR],[L,H],[L,0]])
els=[(0,1,'col'),(1,2,'raf'),(2,3,'raf'),(4,3,'col')]

def seccion(h,b,tw,tf):
    hw=h-2*tf; A=2*b*tf+hw*tw
    I=(b*h**3-(b-tw)*hw**3)/12; Z=b*tf*(h-tf)+tw*hw**2/4
    Iy=2*tf*b**3/12; return dict(A=A,I=I,Z=Z,ry=math.sqrt(Iy/A),rx=math.sqrt(I/A),h=h)

def analiza(props,cargas):
    # cargas: lista por elemento de (wx_global, wy_global) en kN/m por longitud real
    n=len(nodes); K=np.zeros((3*n,3*n)); F=np.zeros(3*n); datos=[]
    for e,(i,j,t) in enumerate(els):
        p=props[t]; d=nodes[j]-nodes[i]; l=np.hypot(*d); c,s=d/l
        A,I=p['A'],p['I']
        k=np.array([[E*A/l,0,0,-E*A/l,0,0],[0,12*E*I/l**3,6*E*I/l**2,0,-12*E*I/l**3,6*E*I/l**2],
           [0,6*E*I/l**2,4*E*I/l,0,-6*E*I/l**2,2*E*I/l],[-E*A/l,0,0,E*A/l,0,0],
           [0,-12*E*I/l**3,-6*E*I/l**2,0,12*E*I/l**3,-6*E*I/l**2],[0,6*E*I/l**2,2*E*I/l,0,-6*E*I/l**2,4*E*I/l]])
        T=np.zeros((6,6)); R=np.array([[c,s,0],[-s,c,0],[0,0,1]]); T[:3,:3]=R; T[3:,3:]=R
        wx,wy=cargas[e]; wa=c*wx+s*wy; wp=-s*wx+c*wy
        fef=np.array([wa*l/2,wp*l/2,wp*l**2/12,wa*l/2,wp*l/2,-wp*l**2/12])
        idx=[3*i,3*i+1,3*i+2,3*j,3*j+1,3*j+2]
        K[np.ix_(idx,idx)]+=T.T@k@T; F[idx]+=T.T@fef
        datos.append((k,T,fef,idx,l,wa,wp))
    fixed=[0,1,12,13]; free=[x for x in range(3*n) if x not in fixed]
    u=np.zeros(3*n); u[free]=np.linalg.solve(K[np.ix_(free,free)],F[free])
    res=[]
    for (k,T,fef,idx,l,wa,wp) in datos:
        f=k@(T@u[idx])-fef  # fuerzas en extremos (convención local)
        N=-f[0]; V0=f[1]; M0=f[2]
        xs=np.linspace(0,l,41); M=-M0+V0*xs + wp*xs**2/2  # momento a lo largo
        Nx=N - wa*xs*0  # axial ~ constante (aprox)
        res.append(dict(M=np.max(np.abs(M)),N=abs(N)+abs(wa)*l/2))
    return res,u

def capacidad_ok(p,Mu,Nu,Lc):
    phiMn=0.9*Fy*p['Z']
    lam=Lc/min(p['rx'],1e9); Fe=math.pi**2*E/lam**2
    Fcr=(0.658**(Fy/Fe))*Fy if Fy/Fe<=2.25 else 0.877*Fe
    # pandeo fuera del plano arriostrado cada ~3 m por puntales/arriostramiento
    lamy=3.0/p['ry']; Fey=math.pi**2*E/lamy**2
    Fcry=(0.658**(Fy/Fey))*Fy if Fy/Fey<=2.25 else 0.877*Fey
    phiPn=0.9*min(Fcr,Fcry)*p['A']
    r=Nu/phiPn
    return (r+8/9*Mu/phiMn if r>=0.2 else r/2+Mu/phiMn)<=1.0

def familia():
    out=[]
    for h in range(300,1401,50):
        for b in (150,180,200,220,250,280,300):
            for tw in (5,6,8,10):
                for tf in (8,10,12,14,16,18,20):
                    if b/(2*tf)>9.2 or (h-2*tf)/tw>160: continue
                    p=seccion(h/1000,b/1000,tw/1000,tf/1000); p['nombre']=f'H{h}x{b}x{tw}x{tf}'
                    out.append(p)
    return sorted(out,key=lambda p:p['A'])
FAM=familia()

def cargas_portico(D,Lr,Sn,qh):
    # por pórtico interior, ancho tributario S. Viento perpendicular a la cumbrera, presión interna +-0.18
    g=lambda w:(0,-w)  # vertical hacia abajo
    combos=[]
    vert=lambda q:[(0,0),g(q*S),g(q*S),(0,0)]
    def viento(gcpi):
        cw=0.8*0.85; cl=-0.5*0.85; rw=-0.9*0.85; rl=-0.5*0.85  # G*Cp (ASCE 7-05, h/L~0.45, 6°)
        pw=(cw-gcpi)*qh*S; pl=(cl-gcpi)*qh*S; prw=(rw-gcpi)*qh*S; prl=(rl-gcpi)*qh*S
        th=math.atan(HR/(L/2)); 
        # presión normal hacia la superficie (+). muros: x; techo: normal
        return [(pw,0),(prw*math.sin(th),-prw*math.cos(th)),(-prl*math.sin(th),-prl*math.cos(th)),(-pl,0)]
    G=max(Lr,Sn)
    for gc in (0.18,-0.18):
        W=viento(gc)
        combos.append([(1.2*a[0]+1.6*b[0], 1.2*a[1]+1.6*b[1]) for a,b in zip(vert(D),vert(G))])
        combos.append([(1.2*a[0]+0.5*b[0]+1.6*w[0]*0+0.8*w[0],1.2*a[1]+0.5*b[1]*0+1.6*b[1]+0.8*w[1]) for a,b,w in zip(vert(D),vert(G),W)])
        combos.append([(1.2*a[0]+1.6*w[0],1.2*a[1]+0.5*b[1]+1.6*w[1]) for a,b,w in zip(vert(D),vert(G),W)])
        combos.append([(0.9*a[0]+1.6*w[0],0.9*a[1]+1.6*w[1]) for a,w in zip(vert(D),W)])
    servicio=dict(vert=vert(G),viento=viento(0.18))
    return combos,servicio

def disena_portico(D,Lr,Sn,qh):
    combos,serv=cargas_portico(D,Lr,Sn,qh)
    props={'col':FAM[60],'raf':FAM[60]}
    for it in range(8):
        nuevo={}
        for t,Lc in (('col',H),('raf',math.hypot(L/2,HR))):
            for p in FAM:
                pr=dict(props); pr[t]=p; ok=True
                for c in combos:
                    r,_=analiza(pr,c)
                    for e,(i,j,tt) in enumerate(els):
                        if tt==t and not capacidad_ok(p,r[e]['M'],r[e]['N'],Lc*(2.0 if t=='col' else 1.0)): ok=False;break
                    if not ok:break
                if not ok: continue
                # servicio: deriva H/100 con 0.7W, flecha L/180 con nieve/sobrecarga
                _,u=analiza(pr,[(0.7*w[0],0.7*w[1]) for w in serv['viento']])
                _,u2=analiza(pr,serv['vert'])
                if abs(u[4])>H/LIM_DERIVA or abs(u2[7])>L/180: continue
                nuevo[t]=p; break
            if t not in nuevo: nuevo[t]=FAM[-1]
        if nuevo==props: break
        props=nuevo
    peso=(2*H*props['col']['A']+2*math.hypot(L/2,HR)*props['raf']['A'])*RHO
    return props,peso

def zeta(h,b,c,t):
    I=t*h**3/12+2*(b*t*(h/2)**2)+2*(c*t*(h/2-c/2)**2+t*c**3/12); return I/(h/2),(h+2*b+2*c)*t

def costaneras(q_abajo,q_arriba,longitud_cubierta,largo,limite_panel=True):
    mejor=None
    for s in (0.6,0.75,0.9,1.0,1.2,1.5):
        if limite_panel and max(q_abajo,q_arriba)*s**2>3.5 and s>0.6: continue
        for h in (160,180,200,220,250,280,300):
            for t in (1.8,2.0,2.2,2.5,3.0):
                Sx,A=zeta(h/1000,0.075,0.020,t/1000)
                phiM=0.9*Fy*0.85*Sx
                if q_abajo*s*S**2/10>phiM or q_arriba*s*S**2/10>0.6*phiM: continue
                if 5*(q_abajo/1.4)*s*S**4/(384*E*Sx*h/2000)>S/150: continue
                lineas=math.ceil(longitud_cubierta/s)+1
                peso=lineas*largo*1.1*A*RHO
                if mejor is None or peso<mejor[0]: mejor=(peso,f'Z{h}x{t} @{s}m',lineas)
                break
    return mejor

def galpon(D=0.3,Lr=0.5,Sn=1.5,qh=1.55,ver=False):
    props,pp=disena_portico(D,Lr,Sn,qh)
    G=max(Lr,Sn)
    # techo: 2 faguas, cada una 9.55 m
    qroof_down=1.2*0.15+1.6*G; qroof_up=1.6*(1.2+0.18)*qh-0.9*0.15
    techo=costaneras(qroof_down,qroof_up,2*math.hypot(L/2,HR),LARGO)
    qwall=1.6*(1.1+0.18)*qh
    muros_largos=costaneras(0.0,qwall*0+qwall,2*H,LARGO,limite_panel=True)
    muros=costaneras(qwall,qwall,2*H,LARGO)
    frontones=costaneras(qwall,qwall,2*(H+0.5),L)
    # columnas de frontón: 2 frontones x 2 columnas intermedias (luz 8.5 m, tributario ~6.3 m), viga simple
    Mu=qwall*6.33*8.5**2/8
    colf=next(p for p in FAM if 0.9*Fy*p['Z']>=Mu and 5*(qwall/1.6*0.7)*6.33*8.5**4/(384*E*p['I'])<8.5/150)
    pcf=4*8.5*colf['A']*RHO
    arriostr=2500*(qh/1.55)**0.5+700  # cruces de techo/muro, puntales, tensores (fijo + viento)
    partes=dict(porticos=NPORT*pp*1.10, techo=techo[0], muros=muros[0], frontones=frontones[0], col_fronton=pcf, arriostramiento=arriostr)
    total=sum(partes.values())/1000
    if ver:
        print(f"  pórticos: columna {props['col']['nombre']}, viga {props['raf']['nombre']} -> {NPORT*pp*1.10/1000:.1f} t")
        print(f"  costaneras techo {techo[1]} ({techo[2]} líneas) {techo[0]/1000:.1f} t | muros {muros[1]} {muros[0]/1000:.1f} t | frontones {frontones[0]/1000:.1f} t")
        print(f"  columnas frontón {colf['nombre']} {pcf/1000:.1f} t | arriostramiento {arriostr/1000:.1f} t")
    return total,partes

if __name__=='__main__':
    esc=[('A  viento 55 m/s ráfaga 3 s (bien interpretado), nieve 1,5',1.5,1.55),
         ('B  viento 55 m/s tomado como promedio 10 min (doble), nieve 1,5',1.5,3.10),
         ('C  viento 55 ráfaga 3 s, nieve 0,5',0.5,1.55),
         ('D  viento 55 tomado como 10 min, nieve 0,5',0.5,3.10),
         ('X1 Xinghe: 50 m/s ráfaga 3 s, nieve 1,5',1.5,1.55*(50/55)**2),
         ('X2 Xinghe: 50 m/s tomado como 10 min, nieve 1,5',1.5,3.10*(50/55)**2)]
    for n,sn,q in esc:
        t,_=galpon(Sn=sn,qh=q); print(f'{n}: {t:.1f} t ({t*1000/722:.0f} kg/m²)'); galpon(Sn=sn,qh=q,ver=True)

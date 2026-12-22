import pickle,math,json,random,re,collections as C
from shapely.geometry import Polygon,LineString,Point,box,MultiPolygon
from shapely.ops import polygonize,unary_union,linemerge
from shapely.strtree import STRtree
from shapely import affinity,prepared
N,NT,W,R=pickle.load(open('osm.pkl','rb'));random.seed(4)
WB={w[0]:w for w in W}
X0,X1,Z0,Z1=-2560,1000,-2378,2043;FELD=box(X0,Z0,X1,Z1)
pts=lambda w:[N[n] for n in w[1] if n in N]
d=lambda v:int(round(v*10))
def enc(p):
    o=[];l=(0,0)
    for x,y in p:
        q=(d(x),d(y));o+=[q[0]-l[0],q[1]-l[1]];l=q
    return o
def poly(p):
    if len(p)<4:return None
    g=Polygon(p)
    if not g.is_valid:g=g.buffer(0)
    if g.is_empty:return None
    return max(g.geoms,key=lambda a:a.area) if g.geom_type=='MultiPolygon' else g
# ---- Gebaeude
def rects(g):
    """zerlegt rechtwinklige Grundrisse in Rechtecke"""
    c=list(g.exterior.coords);best=max(range(len(c)-1),key=lambda i:math.dist(c[i],c[i+1]))
    a=math.degrees(math.atan2(c[best+1][1]-c[best][1],c[best+1][0]-c[best][0]));o=g.centroid
    r=affinity.rotate(g,-a,origin=o);q=list(r.exterior.coords)[:-1]
    def snap(v):
        out=[]
        for x in sorted(v):
            if not out or x-out[-1][-1]>.9:out.append([x])
            else:out[-1].append(x)
        return [sum(k)/len(k) for k in out]
    xs,ys=snap([p[0] for p in q]),snap([p[1] for p in q])
    if len(xs)<2 or len(ys)<2 or len(xs)>9 or len(ys)>9:return None
    pr=prepared.prep(r);cell={(i,j) for i in range(len(xs)-1) for j in range(len(ys)-1) if pr.contains(Point((xs[i]+xs[i+1])/2,(ys[j]+ys[j+1])/2))}
    res=[];rest=set(cell)
    while rest and len(res)<5:
        b=None
        for i in range(len(xs)-1):
            for k in range(i,len(xs)-1):
                for j in range(len(ys)-1):
                    for l in range(j,len(ys)-1):
                        z={(u,v) for u in range(i,k+1) for v in range(j,l+1)}
                        if z<=cell:
                            w,h=xs[k+1]-xs[i],ys[l+1]-ys[j];neu=sum((xs[u+1]-xs[u])*(ys[v+1]-ys[v]) for u,v in z&rest)
                            s=neu-(0 if min(w,h)>3 else 20)
                            if neu>0 and (b is None or s>b[0]+.01):b=(s,z,xs[i],ys[j],w,h)
        if not b:break
        rest-=b[1];res.append(b[2:])
    u=unary_union([box(x,y,x+w,y+h) for x,y,w,h in res]) if res else None
    if not u or r.symmetric_difference(u).area>.13*r.area:return None
    out=[]
    for x,y,w,h in res:
        if w*h<4:continue
        m=affinity.rotate(Point(x+w/2,y+h/2),a,origin=o);g2=a
        if h>w:w,h,g2=h,w,g2+90
        out.append([d(m.x),d(m.y),d(w),d(h),round(g2%180*10)])
    return out
HAND={'34700707','34710338','653784'}
streets={};B=[];hin=[];cnt=C.Counter()
turmteile=[w for w in W if w[2].get('building')=='tower' ]
skip={w[0] for w in turmteile}|{w[0] for w in W if w[2].get('man_made')=='silo'}
adr={}
for i,t in NT.items():
    if 'addr:housenumber' in t and 'addr:street' in t:adr[i]=(N[i],t)
apts=[(Point(p),t) for p,t in adr.values()]
raw=[]
for w in W:
    t=w[2]
    if 'building' not in t or w[0] in skip:continue
    g=poly(pts(w))
    if g is None or g.area<9 or not FELD.contains(g.centroid):continue
    raw.append((w[0],t,g.simplify(.25)))
for r in R:
    if 'building' in r[2]:
        g=[poly(pts(WB[m[1]])) for m in r[1] if m[1] in WB and m[2]=='outer']
        for x in g:
            if x is not None and x.area>9:raw.append((r[0],r[2],x.simplify(.25)))
tree=STRtree([g for _,_,g in raw]);extra={}
for p,t in apts:
    for k in tree.query(p):
        if raw[k][2].contains(p):extra.setdefault(k,t)
for k,(id,t,g) in enumerate(raw):
    b=t['building'];A=g.area;lev=t.get('building:levels','');lev=float(lev) if re.fullmatch(r'[\d.]+',lev) else 0
    kind=('k' if b in('church','chapel') else 'b' if b=='train_station' else 'g' if b in('garage','garages','shed','carport','hut') else 'o' if b=='roof' else 'w' if b in('apartments','terrace') else 'i' if b in('industrial','warehouse','retail','commercial','supermarket','school','sports_centre','greenhouse','digester') or A>650 or t.get('amenity')=='school' else 'g' if A<42 else 'h')
    flat=t.get('roof:shape')=='flat' or kind=='o' or (kind=='i' and A>420) or b=='garages'
    if t.get('height') and re.fullmatch(r'[\d.]+',t['height']):h=float(t['height'])-(3 if not flat else 0)
    elif lev:h=lev*2.9+.3
    else:h={'g':2.6,'w':9.2,'i':7 if A<2500 else 9,'k':9,'o':4.5,'b':8}.get(kind) or (4.2 if A<80 else 5.7+random.choice([0,.8]))
    q=t if 'addr:street' in t else extra.get(k,{})
    s=q.get('addr:street');si=-1
    if s and q.get('addr:housenumber'):si=streets.setdefault(s,len(streets))
    rr=None if flat else rects(g)
    if rr is None and not flat and A<420:cnt['nicht zerlegt']+=1
    p=list(g.exterior.coords)[:-1]
    c=g.representative_point()
    B.append([kind,d(h),si,q.get('addr:housenumber','') if si>=0 else '',d(c.x),d(c.y),rr or 0,0 if rr else enc(p),id]);hin.append(g);cnt[kind]+=1
print(len(B),cnt,len(streets),sum(b[2]>=0 for b in B))
# ---- amtliche Gebaeudemodelle (LoD2) ersetzen die OSM-Umrisse, wo es sie gibt
L2=[x for x in pickle.load(open('lod2.pkl','rb')) if FELD.contains(x['g'].centroid) and x['g'].area>6 and x['h']>1]
lt=STRtree([x['g'] for x in L2]);alt=[]
for k,g in enumerate(hin):
    ov=[(L2[i]['g'].intersection(g).area,i) for i in lt.query(g,predicate='intersects')]
    if sum(a for a,_ in ov)>.25*g.area:
        si,nr=B[k][2],B[k][3]
        if si>=0:
            for a,i in ov:
                if a>.5*L2[i]['g'].area or a>.5*g.area:L2[i].setdefault('osm',(si,nr))
    else:alt.append(k)
for p,t in apts:
    for i in lt.query(p,predicate='intersects'):
        L2[i].setdefault('osm',(streets.setdefault(t['addr:street'],len(streets)),t['addr:housenumber']))
H=[];amt=0
for x in L2:
    if x['nr']:x['osm']=(streets.setdefault(x['str'],len(streets)),x['nr']);amt+=1
    si,nr=x.get('osm',(-1,''));A=x['g'].area;fn=x['fn'];c=x['g'].representative_point();cx,cy=d(c.x),d(c.y)
    kind='o' if fn=='51009_1610' else 'k' if fn in('31001_3041','31001_3043') and A>25 else 't' if x['id'].endswith('136959') else 'b' if x['id'].endswith(('_42978','165928')) else 'g' if fn=='31001_2463' or (A<55 and x['h']<5) else 'h' if fn=='31001_1000' or (A<420 and x['rt'] not in('1000','2100')) else 'i'
    V=[];ix={};FF=[]
    for t,p,_ in x['F']:
        if t=='G':continue
        f=[]
        for u,v,z in p:
            q=(d(u)-cx,d(v)-cy,max(0,d(z)))
            if q not in ix:ix[q]=len(ix);V+=q
            if not f or f[-1]!=ix[q]:f.append(ix[q])
        if len(f)>1 and f[0]==f[-1]:f.pop()
        if len(set(f))>2:FF.append([1 if t=='R' else 0]+f)
    if kind=='g' :si,nr=(-1,'') if fn=='31001_2463' or A<30 else (si,nr)
    H.append([kind,d(x['h']),si,nr,cx,cy,V,FF])
B=[B[k] for k in alt];print('LoD2',len(H),'OSM-Rest',len(B),'mit Adresse',sum(h[2]>=0 for h in H),'davon amtlich',amt,C.Counter(h[0] for h in H))
hin=[hin[k] for k in alt]+[x['g'] for x in L2]
# ---- Flaechen
def farbe(t):
    l,n,e=t.get('landuse'),t.get('natural'),t.get('leisure')
    if e=='swimming_pool':return 'pool'
    if n=='water':return 'wasser'
    if e=='pitch':
        s=t.get('sport','');return 'tennis' if s in('tennis','beachvolleyball','boules','equestrian') or t.get('surface') in('clay','sand','tartan') else 'rasen' if s=='soccer' or t.get('surface')=='grass' else 'platz'
    if n in('wood',) or l=='forest':return 'wald'
    if n=='scrub':return 'busch'
    if l=='farmland':return 'acker'
    if l in('meadow',) or n=='grassland':return 'wiese'
    if l in('grass','village_green','recreation_ground','flowerbed','allotments','orchard','cemetery') or e in('park','garden','common'):return 'gruen'
    if e=='playground':return 'sand'
    if l in('industrial','commercial','retail','railway','garages','brownfield','construction','quarry','farmyard'):return 'grau'
    if t.get('amenity')=='parking' :return 'park'
    return None
F=[]
def add(g,k):
    g=g.intersection(FELD)
    for q in getattr(g,'geoms',[g]):
        if q.geom_type!='Polygon' or q.area<12:continue
        q=q.simplify(.6)
        if q.geom_type=='Polygon' and not q.is_empty:F.append((k,q))
for w in W:
    if 'building' in w[2] or w[2].get('tunnel') or w[2].get('parking')=='underground' or w[1][0]!=w[1][-1]:continue
    k=farbe(w[2])
    if k:
        g=poly(pts(w))
        if g is not None:add(g,k)
for r in R:
    if r[2].get('type')!='multipolygon':continue
    k=farbe(r[2])
    if not k:continue
    def ring(role):
        l=[LineString(pts(WB[m[1]])) for m in r[1] if m[1] in WB and (m[2] or 'outer')==role and len(pts(WB[m[1]]))>1]
        if not l:return None
        u=unary_union(l+[FELD.exterior]) # am Kartenrand abgeschnittene Ringe schliessen
        full=[Polygon(x) for x in getattr(linemerge(l),'geoms',[linemerge(l)]) if x.is_ring]
        return unary_union([f.buffer(0) for f in full]) if full else None
    o=ring('outer')
    if o is None or o.is_empty:print('offen',r[2].get('landuse') or r[2].get('natural'),r[2].get('name'));continue
    i=ring('inner');add(o.difference(i) if i is not None else o,k)
rang=['acker','wiese','grau','gruen','park','wald','busch','sand','platz','rasen','tennis','wasser','pool']
F.sort(key=lambda f:(rang.index(f[0]),-f[1].area));print(C.Counter(k for k,_ in F))
# ---- Wege
BR={'secondary':10,'tertiary':9,'residential':6,'unclassified':6,'living_street':6,'pedestrian':5,'service':3.6,'track':3,'footway':1.7,'path':1.7,'cycleway':2.2,'steps':1.7}
L=[];graph=[];nutz=C.Counter(n for w in W if w[2].get('highway') in('secondary','tertiary') for n in w[1])
def clip(l,tol):
    g=LineString(l).intersection(FELD)
    if tol:g=g.simplify(tol)
    return [list(q.coords) for q in getattr(g,'geoms',[g]) if q.geom_type=='LineString' and len(q.coords)>1]
for w in W:
    t=w[2];h=t.get('highway');p=pts(w)
    if len(p)<2 or t.get('tunnel') in('yes','building_passage') or t.get('area')=='yes' or t.get('indoor') or t.get('level') in('-1',):continue
    if h in BR:
        k={'secondary':'S','tertiary':'T'}.get(h) or ('R' if BR[h]>=5 else 'V' if h=='service' else 'A' if h=='track' else 'F')
        if h in('path',) and t.get('informal')=='yes':continue
        for q in clip(p,0 if k in'ST' else .5):L.append([k,enc(q)])
    elif t.get('railway')=='rail':
        for q in clip(p,.3):L.append(['G',enc(q)])
    elif t.get('waterway') in('river','stream','canal','ditch','fish_pass'):
        b={'Wertach':24,'Singold':8.5,'Gennach':7}.get(t.get('name')) or {'river':8,'canal':5,'stream':2.6}.get(t['waterway'],1.6)
        for q in clip(p,.6):L.append(['W',d(b),enc(q)])
print(C.Counter(l[0] for l in L))
plat=[enc(list(g.exterior.coords)[:-1]) for w in W if w[2].get('railway')=='platform' for g in [poly(pts(w))] if g is not None and g.area>30]
# ---- Zugwege: kuerzester Weg Sued-Nord ueber die Gleise
import heapq
G=C.defaultdict(list)
for w in W:
    if w[2].get('railway')=='rail' and w[2].get('service') is None:
        for a,b in zip(w[1],w[1][1:]):
            if a in N and b in N:
                l=math.dist(N[a],N[b]);G[a].append((b,l));G[b].append((a,l))
def weg(a,b):
    D={a:0};V={};q=[(0,a)]
    while q:
        c,u=heapq.heappop(q)
        if u==b:break
        for v,l in G[u]:
            if c+l<D.get(v,1e9):D[v]=c+l;V[v]=u;heapq.heappush(q,(c+l,v))
    if b not in D:return None
    p=[b]
    while p[-1]!=a:p.append(V[p[-1]])
    return p[::-1]
ends=[n for n in G if len(G[n])==1];print('Enden',[tuple(map(round,N[n])) for n in ends])
main=[w for w in W if w[2].get('railway')=='rail'];print([(w[2].get('usage'),w[2].get('service'),w[2].get('railway:track_ref'),tuple(map(round,N[w[1][0]])),tuple(map(round,N[w[1][-1]]))) for w in main])
# ---- Baeume
occ=STRtree(hin+[LineString(pts(w)).buffer(BR[w[2]['highway']]/2+1.2) for w in W if w[2].get('highway') in BR and w[2].get('highway')!='path' and len(pts(w))>1]+[LineString(pts(w)).buffer(5) for w in W if (w[2].get('railway')=='rail') and len(pts(w))>1]+[LineString(pts(w)).buffer(6 if w[2]['waterway']=='river' else 2) for w in W if w[2].get('waterway') and len(pts(w))>1]+[g for k,g in F if k in('wasser','rasen','tennis','platz','pool')])
def frei(x,y,r):return FELD.contains(Point(x,y)) and len(occ.query(Point(x,y).buffer(r),predicate='intersects'))==0
T=[]
def streu(g,dichte,a,b,m,r=1):
    x0,y0,x1,y1=g.bounds;p=prepared.prep(g)
    for _ in range(int((x1-x0)*(y1-y0)/dichte)):
        x,y=random.uniform(x0,x1),random.uniform(y0,y1)
        if p.contains(Point(x,y)) and frei(x,y,r):T.append([d(x),d(y),d(random.uniform(a,b))])
for k,g in F:
    if k=='wald':streu(g,75,3,5.4,0)
    elif k=='busch':streu(g,60,1.8,3.8,0)
nw=len(T)
wohn=unary_union([g.buffer(28) for g in hin if g.area>60]).buffer(-6)
for g in getattr(wohn,'geoms',[wohn]):streu(g,230,1.3,3.3,0,2.4)
for k,g in F:
    if k=='gruen' :streu(g,420,2,3.6,0,2)
for w in W:
    if w[2].get('natural')=='tree_row' and len(pts(w))>1:
        l=LineString(pts(w))
        for s in range(0,int(l.length),8):
            p=l.interpolate(s);T.append([d(p.x),d(p.y),28])
    if w[2].get('name') in('Singold','Gennach','Wertach') and w[2].get('waterway'):
        l=LineString(pts(w))
        for s in range(0,int(l.length),11):
            p=l.interpolate(s);e=random.choice([1,-1])*(random.uniform(8,15)+(12 if w[2]['name']=='Wertach' else 0));q=l.interpolate(s+1);u,v=q.x-p.x,q.y-p.y
            x,y=p.x-v*e,p.y+u*e
            if random.random()<.8 and frei(x,y,2):T.append([d(x),d(y),d(random.uniform(2.6,5))])
for i,t in NT.items():
    if t.get('natural')=='tree' and FELD.contains(Point(N[i])):T.append([d(N[i][0]),d(N[i][1]),32])
print('Baeume',nw,len(T))
lad=[[d(N[i][0]),d(N[i][1])] for i,t in NT.items() if t.get('amenity')=='charging_station']
silo=[[d(g.centroid.x),d(g.centroid.y),d(math.sqrt(g.area/math.pi))] for w in W if w[2].get('man_made')=='silo' for g in [poly(pts(w))]]
kamin=[[d(g.centroid.x),d(g.centroid.y)] for w in W if w[2].get('man_made')=='chimney' for g in [poly(pts(w))]]
def lauf(g):return
pickle.dump((G,N),open('g.pkl','wb'))
def nah(x,y):return min(G,key=lambda n:math.dist(N[n],(x,y)))
def zugweg(l):
    p=[]
    for a,b in zip(l,l[1:]):p+=weg(nah(*a),nah(*b))
    q=[N[p[0]]]
    for n in p[1:]:
        if N[n]!=q[-1]:q.append(N[n])
    return enc(q)
Zug=[zugweg([(-427,2225),(318,188),(632,-403),(1256,-1576)]),zugweg([(1261,-1575),(476,-79),(266,305),(-422,2227)])]
print('Zug',[len(z)//2 for z in Zug])
o=['{"stand":"22.12.2026","quellen":["Karte und Adressen: © OpenStreetMap-Mitwirkende, ODbL 1.0, vereinfacht","Gebäude: Bayerische Vermessungsverwaltung, 3D-Gebäudemodelle (LoD2), CC BY 4.0, umgerechnet"],"feld":[%d,%d,%d,%d],'%(X0,X1,Z0,Z1),'"strassen":'+json.dumps(list(streets),ensure_ascii=False)+',']
zeilen=lambda n,a:'"%s":[\n'%n+',\n'.join(json.dumps(x,ensure_ascii=False,separators=(',',':')) for x in a)+'\n]'
o.append(',\n'.join([zeilen('haeuser',[b[:8] if b[8] not in('34700707','34710338') else b[:7]+[b[7],b[8]] for b in B]),zeilen('modelle',H),zeilen('flaechen',[[k,[enc(list(g.exterior.coords)[:-1])]+[enc(list(i.coords)[:-1]) for i in g.interiors]] for k,g in F]),zeilen('wege',L),zeilen('bahnsteige',plat),zeilen('zuege',Zug),'"baeume":['+',\n'.join(','.join(map(str,sum(T[i:i+20],[]))) for i in range(0,len(T),20))+']',zeilen('laden',lad),zeilen('silos',silo),zeilen('kamine',kamin)])+'}')
s='\n'.join(o);json.loads(s);open('seite/daten.json','w').write(s);print(len(s)/1e6,'MB')

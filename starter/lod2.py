import re,math,pickle,glob,collections as C
from pyproj import Transformer
from shapely.geometry import Polygon
T=Transformer.from_crs(25832,4326,always_xy=True)
LA,LO=48.1785,10.7625;kx=111320*math.cos(math.radians(LA));ky=110574
G=[];seen=set()
for f in sorted(glob.glob('/home/claude/lod2/6*.gml')):
    s=open(f,encoding='utf8').read()
    for b in re.split(r'(?=<bldg:Building )',s)[1:]:
        b=b.split('</bldg:Building>')[0];id=re.search(r'gml:id="([^"]+)"',b)[1]
        if id in seen:continue
        seen.add(id);a=lambda n:(re.search(n+r'"?[^>]*>\s*(?:<gen:value>)?([^<]*)<',b) or [0,''])[1]
        grund=float(a('HoeheGrund'));F=[]
        for t,q in re.findall(r'<bldg:(Roof|Wall|Ground)Surface(.*?)</bldg:\1Surface>',b,re.S):
            for p in re.findall(r'<gml:Polygon.*?</gml:Polygon>',q,re.S):
                r=re.findall(r'<gml:posList[^>]*>([^<]+)<',p)
                v=[float(x) for x in r[0].split()];n=len(v)//3
                lon,lat=T.transform(v[0::3],v[1::3])
                F.append((t[0],[((lo-LO)*kx,(LA-la)*ky,h-grund) for lo,la,h in zip(lon,lat,v[2::3])][:-1],len(r)-1))
        g=[Polygon([(x,y) for x,y,_ in p]) for t,p,_ in F if t=='G' and len(p)>2]
        g=max((x if x.is_valid else x.buffer(0) for x in g),key=lambda x:x.area,default=None)
        if g is None or g.is_empty:continue
        m=re.match(r'(.*?)\s+(\d+\s*[a-zA-Z]?(?:[-/]\d+\s*[a-zA-Z]?)?)$',a('<xAL:ThoroughfareName').strip());ort,nr=(m[1],m[2].replace(' ','')) if m else ('','')
        G.append(dict(id=id,fn=a('<bldg:function'),rt=a('<bldg:roofType'),h=float(a('<bldg:measuredHeight') or 0),F=F,g=g,str=ort,nr=nr,st=a('<bldg:storeysAboveGround')))
pickle.dump(G,open('/home/claude/osm/lod2.pkl','wb'))
print(len(G),C.Counter(x['fn'] for x in G).most_common(30));print(C.Counter(x['rt'] for x in G))
print('Loecher',sum(l>0 for x in G for *_,l in x['F']),'Adressen',sum(bool(x['nr']) for x in G),[(x['str'],x['nr']) for x in G if x['nr']][:4])
for x in sorted(G,key=lambda x:-x['h'])[:14]:print(round(x['h'],1),x['fn'],x['rt'],[round(v) for v in x['g'].centroid.coords[0]],round(x['g'].area),len(x['F']))
for n,(X,Y) in dict(Michael=(-323,-20),Turm=(-326,-13),Wasserturm=(-154,-175),Christus=(28,-299),Bahnhof=(401,4),Silo=(391,-73)).items():
    print(n,[(x['id'][-6:],round(x['h'],1),x['rt'],round(x['g'].area),len(x['F'])) for x in G if math.dist(x['g'].centroid.coords[0],(X,Y))<22])
